import { describe, expect, test } from "bun:test";
import * as BunTest from "bun:test";
import { chmod, mkdtemp, mkdir, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const afterEach = (
  BunTest as unknown as {
    afterEach: (callback: () => void | Promise<void>) => void;
  }
).afterEach;

const originalRoot = process.env.PP_PRIVATE_STORAGE_ROOT;
let testRoot = "";

afterEach(async () => {
  if (testRoot) await rm(testRoot, { recursive: true, force: true });
  testRoot = "";
  if (originalRoot === undefined) delete process.env.PP_PRIVATE_STORAGE_ROOT;
  else process.env.PP_PRIVATE_STORAGE_ROOT = originalRoot;
});

async function setup() {
  testRoot = await mkdtemp(path.join(tmpdir(), "pp-private-storage-"));
  process.env.PP_PRIVATE_STORAGE_ROOT = testRoot;
  return await import("../private-storage.server");
}

describe("private filesystem storage", () => {
  test("writes atomically and returns matching SHA-256 metadata", async () => {
    const storage = await setup();
    const bytes = new TextEncoder().encode("%PDF-1.7 test");
    const result = await storage.putPrivateObject(
      "client-plannings",
      "client-a/plan.pdf",
      bytes,
      "application/pdf",
    );
    expect(result.size).toBe(bytes.byteLength);
    expect(result.sha256).toBe("eddc31937fbdaf708e866af0d20b9fb8c79dd001881c8a11e4c617f2882e779f");
    const stat = await storage.statPrivateObject("client-plannings", "client-a/plan.pdf");
    expect(stat.size).toBe(bytes.byteLength);
    expect(stat.sha256).toBe(result.sha256);
  });

  test("refuses overwrites and path traversal", async () => {
    const storage = await setup();
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    await storage.putPrivateObject("chantier-photos", "photo.jpg", bytes, "image/jpeg");
    await expect(
      storage.putPrivateObject("chantier-photos", "photo.jpg", bytes, "image/jpeg"),
    ).rejects.toThrow();
    await expect(
      storage.putPrivateObject("chantier-photos", "../escape.jpg", bytes, "image/jpeg"),
    ).rejects.toThrow();
    await expect(
      storage.putPrivateObject("chantier-photos", "folder\\escape.jpg", bytes, "image/jpeg"),
    ).rejects.toThrow();
  });

  test("accepts existing XLSX backup objects with the Office MIME type", async () => {
    const storage = await setup();
    const xlsxHeader = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
    const result = await storage.putPrivateObject(
      "pp-backups",
      "backup.xlsx",
      xlsxHeader,
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    expect(result.contentType).toBe(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
  });

  test("rejects a file whose signature does not match its extension", async () => {
    const storage = await setup();
    await expect(
      storage.putPrivateObject(
        "chantier-photos",
        "fake.jpg",
        new TextEncoder().encode("not an image"),
        "image/jpeg",
      ),
    ).rejects.toThrow("signature");
  });

  test("enforces content type and bucket size limits", async () => {
    const storage = await setup();
    const pdf = new Uint8Array(1);
    await expect(
      storage.putPrivateObject("client-plannings", "plan.pdf", pdf, "image/jpeg"),
    ).rejects.toThrow();
    await expect(
      storage.putPrivateObject(
        "client-plannings",
        "plan.pdf",
        new Uint8Array(15 * 1024 * 1024 + 1),
        "application/pdf",
      ),
    ).rejects.toThrow();
  });

  test("replaces an existing object only through the explicit atomic API", async () => {
    const storage = await setup();
    const first = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    const second = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x01]);
    await storage.putPrivateObject("chantier-photos", "replace.jpg", first, "image/jpeg");
    const result = await storage.replacePrivateObject(
      "chantier-photos",
      "replace.jpg",
      second,
      "image/jpeg",
    );
    expect(result.size).toBe(second.byteLength);
    expect((await storage.statPrivateObject("chantier-photos", "replace.jpg")).sha256).toBe(
      result.sha256,
    );
  });

  test("lists private objects by validated bucket and prefix", async () => {
    const storage = await setup();
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    await storage.putPrivateObject("chantier-photos", "client-a/photo.jpg", bytes, "image/jpeg");
    await storage.putPrivateObject("chantier-photos", "client-b/photo.jpg", bytes, "image/jpeg");
    const all = await storage.listPrivateObjects("chantier-photos");
    const scoped = await storage.listPrivateObjects("chantier-photos", "client-a/");
    expect(all.map((item) => item.path)).toEqual(["client-a/photo.jpg", "client-b/photo.jpg"]);
    expect(scoped.map((item) => item.path)).toEqual(["client-a/photo.jpg"]);
    await expect(storage.listPrivateObjects("chantier-photos", "../")).rejects.toThrow();
  });

  test("opens and removes a verified private object", async () => {
    const storage = await setup();
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    await storage.putPrivateObject("chantier-photos", "photo.jpg", bytes, "image/jpeg");
    const opened = await storage.openPrivateObject("chantier-photos", "photo.jpg");
    const chunks: Buffer[] = [];
    for await (const chunk of opened.stream) chunks.push(Buffer.from(chunk));
    expect(Buffer.concat(chunks).equals(Buffer.from(bytes))).toBe(true);
    await storage.removePrivateObject("chantier-photos", "photo.jpg");
    await expect(storage.statPrivateObject("chantier-photos", "photo.jpg")).rejects.toThrow();
  });

  test("rejects private directories with group or world permissions", async () => {
    const storage = await setup();
    const bucketRoot = path.join(testRoot, "chantier-photos");
    await mkdir(bucketRoot, { recursive: true, mode: 0o700 });
    await chmod(bucketRoot, 0o755);
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    await expect(
      storage.putPrivateObject("chantier-photos", "photo.jpg", bytes, "image/jpeg"),
    ).rejects.toThrow("permissions");
  });

  test("rejects stored objects with group or world read permissions", async () => {
    const storage = await setup();
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    await storage.putPrivateObject("chantier-photos", "photo.jpg", bytes, "image/jpeg");
    await chmod(path.join(testRoot, "chantier-photos", "photo.jpg"), 0o644);
    await expect(storage.statPrivateObject("chantier-photos", "photo.jpg")).rejects.toThrow(
      "permissions",
    );
    await expect(storage.openPrivateObject("chantier-photos", "photo.jpg")).rejects.toThrow(
      "permissions",
    );
    await expect(storage.removePrivateObject("chantier-photos", "photo.jpg")).rejects.toThrow(
      "Invalid stored object",
    );
  });

  test("rejects symlinked parent directories and public webroot roots", async () => {
    const storage = await setup();
    const outside = await mkdtemp(path.join(tmpdir(), "pp-storage-outside-"));
    try {
      await mkdir(path.join(testRoot, "chantier-photos"), { recursive: true });
      await symlink(outside, path.join(testRoot, "chantier-photos", "linked"));
      const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
      await expect(
        storage.putPrivateObject("chantier-photos", "linked/escape.jpg", bytes, "image/jpeg"),
      ).rejects.toThrow();
      const publicRoot = path.join(process.cwd(), "public", "pp-private-storage-test");
      process.env.PP_PRIVATE_STORAGE_ROOT = publicRoot;
      await expect(
        storage.putPrivateObject("chantier-photos", "blocked.jpg", bytes, "image/jpeg"),
      ).rejects.toThrow();
    } finally {
      await rm(outside, { recursive: true, force: true });
    }
  });
});
