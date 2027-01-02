/** Server-only private filesystem provider. Never import from browser code. */
import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { link, lstat, mkdir, open, readdir, realpath, rename, rm, unlink } from "node:fs/promises";
import path from "node:path";

const BUCKETS = new Set(["ap-orders","chantier-photos","client-plannings","client-premium","intervention-reports","pp-backups"]);
const LIMITS: Record<string, number> = {"ap-orders":5*1024*1024,"client-plannings":15*1024*1024,"client-premium":25*1024*1024,"pp-backups":200*1024*1024};
const TYPES: Record<string,string> = {".jpg":"image/jpeg",".jpeg":"image/jpeg",".png":"image/png",".webp":"image/webp",".gif":"image/gif",".heic":"image/heic",".heif":"image/heif",".pdf":"application/pdf",".json":"application/json",".zip":"application/zip",".xlsx":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",".xls":"application/vnd.ms-excel",".docx":"application/vnd.openxmlformats-officedocument.wordprocessingml.document",".doc":"application/msword",".pptx":"application/vnd.openxmlformats-officedocument.presentationml.presentation",".csv":"text/csv",".txt":"text/plain"};

function assertPrivateWritesEnabled(): void {
  if (process.env.PP_PRIVATE_STORAGE_WRITES_ENABLED !== "true") {
    throw new Error("PP_PRIVATE_STORAGE_WRITES_DISABLED");
  }
}

function rootDir(): string {
  const value = process.env.PP_PRIVATE_STORAGE_ROOT;
  if (!value || !path.isAbsolute(value)) throw new Error("PP_PRIVATE_STORAGE_ROOT must be an absolute private directory");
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
  try { publicReal = await realpath(publicPath); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  if (root === publicReal || root.startsWith(publicReal + path.sep)) {
    throw new Error("Private storage root must be outside the public webroot");
  }
}

function assertFileSignature(ext: string, header: Uint8Array): void {
  const ascii = (start: number, length: number) =>
    String.fromCharCode(...header.subarray(start, start + length));
  const starts = (...values: number[]) =>
    values.every((value, index) => header[index] === value);
  let valid = true;

  switch (ext) {
    case ".jpg":
    case ".jpeg":
      valid = starts(0xff, 0xd8, 0xff);
      break;
    case ".png":
      valid = starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
      break;
    case ".gif":
      valid = ascii(0, 6) === "GIF87a" || ascii(0, 6) === "GIF89a";
      break;
    case ".webp":
      valid = ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP";
      break;
    case ".heic":
    case ".heif":
      valid =
        ascii(4, 4) === "ftyp" &&
        ["heic", "heif", "heix", "hevc", "hevx", "mif1", "msf1"].includes(ascii(8, 4));
      break;
    case ".pdf":
      valid = ascii(0, 5) === "%PDF-";
      break;
    case ".zip":
    case ".xlsx":
    case ".docx":
    case ".pptx":
      valid = starts(0x50, 0x4b, 0x03, 0x04);
      break;
    case ".xls":
    case ".doc":
      valid = starts(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1);
      break;
    case ".json": {
      const first = new TextDecoder().decode(header).trimStart()[0];
      valid = first !== undefined && '{["0123456789tfn-'.includes(first);
      break;
    }
    case ".csv":
    case ".txt":
      valid = !header.includes(0);
      break;
    default:
      valid = false;
  }
  if (!valid) throw new Error("File content does not match extension");
}

function safePath(bucket: string, key: string): string {
  if (!BUCKETS.has(bucket)) throw new Error("Unsupported private storage bucket");
  if (!key || key.includes("\0") || key.includes("\\") || key.startsWith("/") || /^[a-zA-Z]:/.test(key)) throw new Error("Invalid storage path");
  const parts = key.split("/");
  if (parts.some((part) => !part || part === "." || part === "..")) throw new Error("Invalid storage path");
  const ext = path.extname(key).toLowerCase();
  if (!TYPES[ext]) throw new Error("Unsupported file extension");
  if ((bucket === "ap-orders" || bucket === "client-plannings") && ext !== ".pdf") throw new Error("Only PDF files are allowed");
  return path.join(rootDir(), bucket, ...parts);
}


async function assertNoSymlinkInPath(targetPath: string): Promise<void> {
  const resolved = path.resolve(targetPath);
  const parsed = path.parse(resolved);
  let cursor = parsed.root;
  for (const part of resolved.slice(parsed.root.length).split(path.sep).filter(Boolean)) {
    cursor = path.join(cursor, part);
    try {
      const info = await lstat(cursor);
      if (info.isSymbolicLink()) throw new Error("Symlinked storage path component is forbidden");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") break;
      throw error;
    }
  }
}

function assertPrivatePermissions(mode: number, kind: "directory" | "file"): void {
  if ((mode & 0o077) !== 0) {
    throw new Error(`Private storage ${kind} must not be accessible to group or others`);
  }
}

async function resolvePrivateRoot(): Promise<string> {
  const configured = rootDir();
  await assertNoSymlinkInPath(configured);
  const info = await lstat(configured);
  if (info.isSymbolicLink() || !info.isDirectory()) {
    throw new Error("Private storage root must be a real directory");
  }
  assertPrivatePermissions(info.mode, "directory");
  const resolved = await realpath(configured);
  await assertOutsideWebroot(resolved);
  return resolved;
}

async function ensureSafeParent(root: string, bucket: string, key: string): Promise<string> {
  // Create one path component at a time. Never use recursive mkdir on an
  // untrusted path: it could follow a pre-existing symlink before we inspect it.
  await assertNoSymlinkInPath(root);
  await mkdir(root, { recursive: true, mode: 0o700 });
  const rootInfo = await lstat(root);
  if (rootInfo.isSymbolicLink() || !rootInfo.isDirectory()) {
    throw new Error("Private storage root must be a real directory");
  }
  assertPrivatePermissions(rootInfo.mode, "directory");
  const rootReal = await realpath(root);
  await assertOutsideWebroot(rootReal);
  let cursor = rootReal;
  for (const part of [bucket, ...key.split("/").slice(0, -1)]) {
    cursor = path.join(cursor, part);
    try {
      await mkdir(cursor, { mode: 0o700 });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
    const info = await lstat(cursor);
    if (info.isSymbolicLink() || !info.isDirectory()) {
      throw new Error("Symlinked or non-directory storage component is forbidden");
    }
    assertPrivatePermissions(info.mode, "directory");
    const resolved = await realpath(cursor);
    if (!resolved.startsWith(rootReal + path.sep)) {
      throw new Error("Storage path escapes private root");
    }
    cursor = resolved;
  }
  return cursor;
}

async function assertNoSymlink(root: string, target: string): Promise<void> {
  const rel = path.relative(root, target);
  if (rel.startsWith("..") || path.isAbsolute(rel)) throw new Error("Storage path escapes private root");
  let cursor = root;
  for (const part of rel.split(path.sep).slice(0, -1)) {
    cursor = path.join(cursor, part);
    try {
      const info = await lstat(cursor);
      if (info.isSymbolicLink() || !info.isDirectory()) {
        throw new Error("Symlinked or non-directory storage component is forbidden");
      }
      assertPrivatePermissions(info.mode, "directory");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
}

export async function putPrivateObject(bucket: string, key: string, bytes: Uint8Array, contentType?: string) {
  assertPrivateWritesEnabled();
  const target = safePath(bucket, key);
  const ext = path.extname(key).toLowerCase();
  const detected = TYPES[ext];
  if (contentType && contentType.toLowerCase() !== detected) throw new Error("Content type does not match extension");
  if (!bytes.byteLength) throw new Error("Empty files are not accepted");
  if (LIMITS[bucket] && bytes.byteLength > LIMITS[bucket]) throw new Error("File exceeds bucket size limit");
  assertFileSignature(ext, bytes.subarray(0, 16));
  const root = rootDir();
  const parentReal = await ensureSafeParent(root, bucket, key);
  const safeTarget = path.join(parentReal, path.basename(target));
  const temp = path.join(parentReal, "." + path.basename(target) + "." + randomUUID() + ".tmp");
  const hash = createHash("sha256").update(bytes).digest("hex");
  try {
    const handle = await open(temp, "wx", 0o600);
    try { await handle.writeFile(bytes); await handle.sync(); } finally { await handle.close(); }
    // link() is atomic and exclusive: unlike rename(), it cannot overwrite an existing target.
    await link(temp, safeTarget);
    await unlink(temp);
    return {bucket, path:key, size:bytes.byteLength, sha256:hash, contentType:detected};
  } catch (error) { await rm(temp,{force:true}).catch(()=>undefined); throw error; }
}

export async function statPrivateObject(bucket: string, key: string) {
  const target = safePath(bucket,key);
  const root = await resolvePrivateRoot();
  await assertNoSymlink(root, target);
  const info = await lstat(target);
  if (info.isSymbolicLink() || !info.isFile()) throw new Error("Stored object not found");
  assertPrivatePermissions(info.mode, "file");
  const resolved = await realpath(target);
  if (!resolved.startsWith(root + path.sep)) throw new Error("Storage path escapes private root");
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(resolved)) hash.update(chunk as Buffer);
  return {size:info.size, sha256:hash.digest("hex")};
}

/**
 * Stream an upload to disk with bounded memory. The source must be an
 * async iterable of byte chunks (for example a Node Readable).
 */
export async function putPrivateObjectStream(
  bucket: string,
  key: string,
  source: AsyncIterable<Uint8Array>,
  contentType?: string,
) {
  assertPrivateWritesEnabled();
  const target = safePath(bucket, key);
  const detected = TYPES[path.extname(key).toLowerCase()];
  if (contentType && contentType.toLowerCase() !== detected) {
    throw new Error("Content type does not match extension");
  }
  const root = rootDir();
  const parentReal = await ensureSafeParent(root, bucket, key);
  const safeTarget = path.join(parentReal, path.basename(target));
  const temp = path.join(parentReal, "." + path.basename(target) + "." + randomUUID() + ".tmp");
  const hash = createHash("sha256");
  let size = 0;
  const header: number[] = [];
  let handle: Awaited<ReturnType<typeof open>> | undefined;
  try {
    handle = await open(temp, "wx", 0o600);
    for await (const chunk of source) {
      if (!(chunk instanceof Uint8Array)) throw new Error("Upload stream must contain byte chunks");
      size += chunk.byteLength;
      if (header.length < 16) header.push(...chunk.subarray(0, 16 - header.length));
      if (size > (LIMITS[bucket] ?? Number.MAX_SAFE_INTEGER)) {
        throw new Error("File exceeds bucket size limit");
      }
      hash.update(chunk);
      await handle.writeFile(chunk);
    }
    if (!size) throw new Error("Empty files are not accepted");
    assertFileSignature(path.extname(key).toLowerCase(), Uint8Array.from(header));
    await handle.sync();
    await handle.close();
    handle = undefined;
    await link(temp, safeTarget);
    await unlink(temp);
    return { bucket, path: key, size, sha256: hash.digest("hex"), contentType: detected };
  } catch (error) {
    await handle?.close().catch(() => undefined);
    await rm(temp, { force: true }).catch(() => undefined);
    throw error;
  }
}

/** Atomic replacement for controlled server-generated artifacts such as weekly backups. */
export async function replacePrivateObject(
  bucket: string,
  key: string,
  bytes: Uint8Array,
  contentType?: string,
) {
  assertPrivateWritesEnabled();
  const target = safePath(bucket, key);
  const ext = path.extname(key).toLowerCase();
  const detected = TYPES[ext];
  if (contentType && contentType.toLowerCase() !== detected) {
    throw new Error("Content type does not match extension");
  }
  if (!bytes.byteLength) throw new Error("Empty files are not accepted");
  if (LIMITS[bucket] && bytes.byteLength > LIMITS[bucket]) {
    throw new Error("File exceeds bucket size limit");
  }
  assertFileSignature(ext, bytes.subarray(0, 16));
  const root = rootDir();
  const parentReal = await ensureSafeParent(root, bucket, key);
  const safeTarget = path.join(parentReal, path.basename(target));
  try {
    const current = await lstat(safeTarget);
    if (current.isSymbolicLink() || !current.isFile()) {
      throw new Error("Cannot replace a non-regular private object");
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }

  const temp = path.join(parentReal, "." + path.basename(target) + "." + randomUUID() + ".tmp");
  try {
    const handle = await open(temp, "wx", 0o600);
    try {
      await handle.writeFile(bytes);
      await handle.sync();
    } finally {
      await handle.close();
    }
    await rename(temp, safeTarget);
    return {
      bucket,
      path: key,
      size: bytes.byteLength,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      contentType: detected,
    };
  } catch (error) {
    await rm(temp, { force: true }).catch(() => undefined);
    throw error;
  }
}

/** List private objects under a controlled prefix (admin/backup use only). */
export async function listPrivateObjects(bucket: string, prefix = "") {
  if (!BUCKETS.has(bucket)) throw new Error("Unsupported private storage bucket");
  if (
    prefix.includes("\\") ||
    prefix.includes("\0") ||
    prefix.startsWith("/") ||
    prefix.split("/").some((part) => part === "." || part === "..")
  ) {
    throw new Error("Invalid storage prefix");
  }
  let root: string;
  try {
    root = await resolvePrivateRoot();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  const bucketRoot = path.join(root, bucket);
  const target = prefix ? path.join(bucketRoot, ...prefix.split("/").filter(Boolean)) : bucketRoot;
  await assertNoSymlink(root, target);

  async function walk(directory: string): Promise<Array<{ path: string; size: number; modifiedAt: string }>> {
    let entries;
    try {
      entries = await readdir(directory, { withFileTypes: true });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    }
    const results: Array<{ path: string; size: number; modifiedAt: string }> = [];
    for (const entry of entries) {
      const absolute = path.join(directory, entry.name);
      const info = await lstat(absolute);
      if (info.isSymbolicLink()) throw new Error("Symlinked storage path component is forbidden");
      if (info.isDirectory()) {
        assertPrivatePermissions(info.mode, "directory");
        results.push(...(await walk(absolute)));
      } else if (info.isFile()) {
        assertPrivatePermissions(info.mode, "file");
        const resolved = await realpath(absolute);
        if (!resolved.startsWith(root + path.sep)) throw new Error("Storage path escapes private root");
        results.push({
          path: path.relative(bucketRoot, resolved).split(path.sep).join("/"),
          size: info.size,
          modifiedAt: info.mtime.toISOString(),
        });
      }
    }
    return results;
  }

  const info = await lstat(target).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (!info) return [];
  if (info.isSymbolicLink() || !info.isDirectory()) throw new Error("Invalid private storage prefix");
  assertPrivatePermissions(info.mode, "directory");
  return walk(target);
}

/** Caller must authorize the user/token before opening this stream. */
export async function openPrivateObject(bucket: string, key: string) {
  const target = safePath(bucket,key);
  const root = await resolvePrivateRoot();
  await assertNoSymlink(root, target);
  const info = await lstat(target);
  if (info.isSymbolicLink() || !info.isFile()) throw new Error("Stored object not found");
  assertPrivatePermissions(info.mode, "file");
  const resolved = await realpath(target);
  if (!resolved.startsWith(root + path.sep)) throw new Error("Storage path escapes private root");
  return {stream:createReadStream(resolved), size:info.size, contentType:TYPES[path.extname(key).toLowerCase()]};
}

/** Caller must check that no live database reference remains before removal. */
export async function removePrivateObject(bucket: string, key: string): Promise<void> {
  const target = safePath(bucket,key);
  const root = await resolvePrivateRoot();
  await assertNoSymlink(root, target);
  const info = await lstat(target);
  if (info.isSymbolicLink() || !info.isFile()) throw new Error("Invalid stored object");
  assertPrivatePermissions(info.mode, "file");
  const resolved = await realpath(target);
  if (!resolved.startsWith(root + path.sep)) throw new Error("Storage path escapes private root");
  await rm(resolved,{force:false});
}