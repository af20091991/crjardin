/** Server-only private filesystem provider. Never import from browser code. */
import { createHash, randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { link, lstat, mkdir, open, realpath, readdir, rename, rm, unlink } from "node:fs/promises";
import path from "node:path";

const BUCKETS = new Set([
  "ap-orders",
  "chantier-photos",
  "client-plannings",
  "client-premium",
  "intervention-reports",
  "pp-backups",
]);
const LIMITS: Record<string, number> = {
  "ap-orders": 5 * 1024 * 1024,
  "client-plannings": 15 * 1024 * 1024,
  "client-premium": 25 * 1024 * 1024,
  "pp-backups": 200 * 1024 * 1024,
};
const TYPES: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".heic": "image/heic",
  ".pdf": "application/pdf",
  ".json": "application/json",
  ".zip": "application/zip",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

function rootDir(): string {
  const value = process.env.PP_PRIVATE_STORAGE_ROOT;
  if (!value || !path.isAbsolute(value))
    throw new Error("PP_PRIVATE_STORAGE_ROOT must be an absolute private directory");
  const resolved = path.resolve(value);
  const publicRoot = path.resolve(process.cwd(), "public");
  const relative = path.relative(publicRoot, resolved);
  if (relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative))) {
    throw new Error("Private storage root must be outside the public webroot");
  }
  return resolved;
}
async function assertOutsideWebroot(root: string): Promise<void> {
  const publicPath = path.resolve(process.cwd(), "public");
  let publicReal = publicPath;
  try {
    publicReal = await realpath(publicPath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  if (root === publicReal || root.startsWith(publicReal + path.sep)) {
    throw new Error("Private storage root must be outside the public webroot");
  }
}

async function getPrivateRoot(): Promise<string> {
  const configured = rootDir();
  const info = await lstat(configured);
  if (info.isSymbolicLink() || !info.isDirectory() || (info.mode & 0o777) !== 0o700)
    throw new Error("Private storage root must be a real directory with mode 0700");
  const root = await realpath(configured);
  await assertOutsideWebroot(root);
  return root;
}

function safePath(bucket: string, key: string): string {
  if (!BUCKETS.has(bucket)) throw new Error("Unsupported private storage bucket");
  if (
    !key ||
    key.includes("\0") ||
    key.includes("\\") ||
    key.startsWith("/") ||
    /^[a-zA-Z]:/.test(key)
  )
    throw new Error("Invalid storage path");
  const parts = key.split("/");
  if (parts.some((part) => !part || part === "." || part === ".."))
    throw new Error("Invalid storage path");
  const ext = path.extname(key).toLowerCase();
  if (!TYPES[ext]) throw new Error("Unsupported file extension");
  if ((bucket === "ap-orders" || bucket === "client-plannings") && ext !== ".pdf")
    throw new Error("Only PDF files are allowed");
  return path.join(rootDir(), bucket, ...parts);
}
function hasExpectedSignature(ext: string, bytes: Uint8Array): boolean {
  const starts = (...values: number[]) => values.every((value, index) => bytes[index] === value);
  const ascii = (start: number, value: string) =>
    value.split("").every((char, index) => bytes[start + index] === char.charCodeAt(0));
  switch (ext) {
    case ".pdf":
      return ascii(0, "%PDF-");
    case ".jpg":
    case ".jpeg":
      return starts(0xff, 0xd8, 0xff);
    case ".png":
      return starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    case ".gif":
      return ascii(0, "GIF87a") || ascii(0, "GIF89a");
    case ".webp":
      return ascii(0, "RIFF") && ascii(8, "WEBP");
    case ".zip":
    case ".xlsx":
      return (
        starts(0x50, 0x4b, 0x03, 0x04) ||
        starts(0x50, 0x4b, 0x05, 0x06) ||
        starts(0x50, 0x4b, 0x07, 0x08)
      );
    case ".heic":
      return (
        ascii(4, "ftyp") &&
        (ascii(8, "heic") || ascii(8, "heix") || ascii(8, "mif1") || ascii(8, "hevc"))
      );
    case ".json":
      try {
        JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
        return true;
      } catch {
        return false;
      }
    default:
      return false;
  }
}

async function assertNoSymlink(root: string, target: string): Promise<void> {
  const rel = path.relative(root, target);
  if (rel.startsWith("..") || path.isAbsolute(rel))
    throw new Error("Storage path escapes private root");
  const rootInfo = await lstat(root);
  if (rootInfo.isSymbolicLink() || !rootInfo.isDirectory() || (rootInfo.mode & 0o777) !== 0o700) {
    throw new Error("Private storage directories must not be accessible by group or others");
  }
  let cursor = root;
  for (const part of rel.split(path.sep).slice(0, -1)) {
    cursor = path.join(cursor, part);
    try {
      const info = await lstat(cursor);
      if (info.isSymbolicLink() || !info.isDirectory() || (info.mode & 0o777) !== 0o700)
        throw new Error("Unsafe private storage directory permissions or type");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
}

export async function putPrivateObject(
  bucket: string,
  key: string,
  bytes: Uint8Array,
  contentType?: string,
) {
  const target = safePath(bucket, key);
  const ext = path.extname(key).toLowerCase();
  const detected = TYPES[ext];
  if (contentType && contentType.toLowerCase() !== detected)
    throw new Error("Content type does not match extension");
  if (!bytes.byteLength) throw new Error("Empty files are not accepted");
  if (!hasExpectedSignature(ext, bytes)) throw new Error("File signature does not match extension");
  if (LIMITS[bucket] && bytes.byteLength > LIMITS[bucket])
    throw new Error("File exceeds bucket size limit");
  const configuredRoot = rootDir();
  await mkdir(configuredRoot, { recursive: true, mode: 0o700 });
  const rootInfo = await lstat(configuredRoot);
  if (rootInfo.isSymbolicLink() || !rootInfo.isDirectory() || (rootInfo.mode & 0o777) !== 0o700)
    throw new Error("Private storage root must be a real directory with mode 0700");
  const root = await realpath(configuredRoot);
  await assertOutsideWebroot(root);
  const safeTarget = path.join(root, bucket, ...key.split("/"));
  await assertNoSymlink(root, safeTarget);
  await mkdir(path.dirname(safeTarget), { recursive: true, mode: 0o700 });
  await assertNoSymlink(root, safeTarget);
  const parentReal = await realpath(path.dirname(safeTarget));
  if (parentReal !== root && !parentReal.startsWith(root + path.sep))
    throw new Error("Storage path escapes private root");
  const temp = path.join(parentReal, "." + path.basename(safeTarget) + "." + randomUUID() + ".tmp");
  const hash = createHash("sha256").update(bytes).digest("hex");
  try {
    const handle = await open(temp, "wx", 0o600);
    try {
      await handle.writeFile(bytes);
      await handle.sync();
    } finally {
      await handle.close();
    }
    // link() is atomic and exclusive: unlike rename(), it cannot overwrite an existing target.
    await link(temp, safeTarget);
    await unlink(temp);
    return { bucket, path: key, size: bytes.byteLength, sha256: hash, contentType: detected };
  } catch (error) {
    await rm(temp, { force: true }).catch(() => undefined);
    throw error;
  }
}


/** Explicit atomic replacement for controlled server workflows such as daily backups. */
export async function replacePrivateObject(
  bucket: string,
  key: string,
  bytes: Uint8Array,
  contentType?: string,
) {
  const target = safePath(bucket, key);
  const ext = path.extname(key).toLowerCase();
  const detected = TYPES[ext];
  if (!detected) throw new Error("Unsupported file extension");
  if (contentType && contentType.toLowerCase() !== detected) {
    throw new Error("Content type does not match extension");
  }
  if (!bytes.byteLength) throw new Error("Empty files are not accepted");
  if (!hasExpectedSignature(ext, bytes)) {
    throw new Error("File signature does not match extension");
  }
  const limit = LIMITS[bucket];
  if (limit && bytes.byteLength > limit) {
    throw new Error("File exceeds bucket size limit");
  }

  const configuredRoot = rootDir();
  await mkdir(configuredRoot, { recursive: true, mode: 0o700 });
  const rootInfo = await lstat(configuredRoot);
  if (
    rootInfo.isSymbolicLink() ||
    !rootInfo.isDirectory() ||
    (rootInfo.mode & 0o777) !== 0o700
  ) {
    throw new Error("Private storage root must be a real directory with mode 0700");
  }
  const root = await realpath(configuredRoot);
  await assertOutsideWebroot(root);
  const safeTarget = path.join(root, bucket, ...key.split("/"));
  await assertNoSymlink(root, safeTarget);
  await mkdir(path.dirname(safeTarget), { recursive: true, mode: 0o700 });
  await assertNoSymlink(root, safeTarget);
  const parentReal = await realpath(path.dirname(safeTarget));
  if (parentReal !== root && !parentReal.startsWith(root + path.sep)) {
    throw new Error("Storage path escapes private root");
  }

  const temp = path.join(
    parentReal,
    "." + path.basename(safeTarget) + "." + randomUUID() + ".tmp",
  );
  try {
    const handle = await open(temp, "wx", 0o600);
    try {
      await handle.writeFile(bytes);
      await handle.sync();
    } finally {
      await handle.close();
    }
    try {
      const current = await lstat(safeTarget);
      if (
        current.isSymbolicLink() ||
        !current.isFile() ||
        (current.mode & 0o077) !== 0
      ) {
        throw new Error("Refusing to replace an unsafe stored object");
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    await rename(temp, safeTarget);
    const hash = createHash("sha256").update(bytes).digest("hex");
    return { path: key, size: bytes.byteLength, sha256: hash, contentType: detected };
  } catch (error) {
    await unlink(temp).catch(() => undefined);
    throw error;
  }
}

export async function statPrivateObject(bucket: string, key: string) {
  const target = safePath(bucket, key);
  const root = await getPrivateRoot();
  await assertOutsideWebroot(root);
  await assertNoSymlink(root, target);
  const info = await lstat(target);
  if (info.isSymbolicLink() || !info.isFile() || (info.mode & 0o077) !== 0)
    throw new Error("Stored object not found or permissions are too open");
  const resolved = await realpath(target);
  if (!resolved.startsWith(root + path.sep)) throw new Error("Storage path escapes private root");
  const handle = await open(resolved, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const openedInfo = await handle.stat();
    if (!openedInfo.isFile() || (openedInfo.mode & 0o077) !== 0)
      throw new Error("Stored object not found or permissions are too open");
    const hash = createHash("sha256");
    for await (const chunk of handle.createReadStream({ autoClose: false }))
      hash.update(chunk as Buffer);
    return { size: openedInfo.size, sha256: hash.digest("hex") };
  } finally {
    await handle.close();
  }
}

/** Caller must authorize the user/token before opening this stream. */
export async function openPrivateObject(bucket: string, key: string) {
  const target = safePath(bucket, key);
  const root = await getPrivateRoot();
  await assertOutsideWebroot(root);
  await assertNoSymlink(root, target);
  const info = await lstat(target);
  if (info.isSymbolicLink() || !info.isFile()) throw new Error("Stored object not found");
  const resolved = await realpath(target);
  if (!resolved.startsWith(root + path.sep)) throw new Error("Storage path escapes private root");
  const handle = await open(resolved, constants.O_RDONLY | constants.O_NOFOLLOW);
  const openedInfo = await handle.stat();
  if (!openedInfo.isFile() || (openedInfo.mode & 0o077) !== 0) {
    await handle.close();
    throw new Error("Stored object not found or permissions are too open");
  }
  return { stream: handle.createReadStream(), size: openedInfo.size };
}

/** Caller must check that no live database reference remains before removal. */
export async function removePrivateObject(bucket: string, key: string): Promise<void> {
  const target = safePath(bucket, key);
  const root = await getPrivateRoot();
  await assertOutsideWebroot(root);
  await assertNoSymlink(root, target);
  const info = await lstat(target);
  if (info.isSymbolicLink() || !info.isFile() || (info.mode & 0o077) !== 0)
    throw new Error("Invalid stored object");
  const resolved = await realpath(target);
  if (!resolved.startsWith(root + path.sep)) throw new Error("Storage path escapes private root");
  await rm(resolved, { force: false });
}

/** Caller must authorize an administrator/backup operation before listing. */
export async function listPrivateObjects(bucket: string, prefix = "") {
  if (!BUCKETS.has(bucket)) throw new Error("Unsupported private storage bucket");
  if (prefix.includes("\0") || prefix.includes("\\") || prefix.startsWith("/")) {
    throw new Error("Invalid storage prefix");
  }
  const parts = prefix ? prefix.replace(/\/$/, "").split("/") : [];
  if (parts.some((part) => !part || part === "." || part === "..")) {
    throw new Error("Invalid storage prefix");
  }
  const root = await getPrivateRoot();
  const bucketRoot = path.join(root, bucket);
  const start = path.join(bucketRoot, ...parts);
  await assertNoSymlink(root, start);
  const results: Array<{ path: string; size: number; modifiedAt: string }> = [];

  async function walk(current: string, objectParts: string[]): Promise<void> {
    let info: Awaited<ReturnType<typeof lstat>>;
    try {
      info = await lstat(current);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
      throw error;
    }
    if (info.isSymbolicLink()) throw new Error("Symlinks are forbidden in private storage");
    if (info.isFile()) {
      if ((info.mode & 0o077) !== 0) throw new Error("Stored object permissions are too open");
      results.push({
        path: objectParts.join("/"),
        size: info.size,
        modifiedAt: info.mtime.toISOString(),
      });
      return;
    }
    if (!info.isDirectory() || (info.mode & 0o777) !== 0o700) {
      throw new Error("Unsafe private storage directory");
    }
    const names = (await readdir(current)).sort();
    for (const name of names) {
      if (!name || name === "." || name === ".." || name.includes("\0") || name.includes("\\")) {
        throw new Error("Invalid private storage entry");
      }
      await walk(path.join(current, name), [...objectParts, name]);
    }
  }

  await walk(start, parts);
  return results.sort((a, b) => a.path.localeCompare(b.path));
}
