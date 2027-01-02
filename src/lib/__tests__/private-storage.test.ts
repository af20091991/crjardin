import { afterEach, describe, expect, test } from "bun:test";
import { chmod, lstat, mkdtemp, mkdir, readdir, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import path from "node:path";

const originalRoot = process.env.PP_PRIVATE_STORAGE_ROOT;
const originalWritesEnabled = process.env.PP_PRIVATE_STORAGE_WRITES_ENABLED;
let testRoot = "";

afterEach(async () => {
  if (testRoot) await rm(testRoot, { recursive: true, force: true });
  testRoot = "";
  if (originalRoot === undefined) delete process.env.PP_PRIVATE_STORAGE_ROOT;
  else process.env.PP_PRIVATE_STORAGE_ROOT = originalRoot;
  if (originalWritesEnabled === undefined) delete process.env.PP_PRIVATE_STORAGE_WRITES_ENABLED;
  else process.env.PP_PRIVATE_STORAGE_WRITES_ENABLED = originalWritesEnabled;
});

async function setup() {
  testRoot = await mkdtemp(path.join(tmpdir(), "pp-private-storage-"));
  process.env.PP_PRIVATE_STORAGE_ROOT = testRoot;
  process.env.PP_PRIVATE_STORAGE_WRITES_ENABLED = "true";
  return await import("../private-storage.server");
}

describe.serial("private filesystem storage", () => {
  test("keeps private writes disabled unless explicitly enabled", async () => {
    const storage = await setup();
    process.env.PP_PRIVATE_STORAGE_WRITES_ENABLED = "false";
    const bytes = new TextEncoder().encode("%PDF-1.7 test");
    await expect(
      storage.putPrivateObject("client-plannings", "client-a/plan.pdf", bytes, "application/pdf"),
    ).rejects.toThrow("PP_PRIVATE_STORAGE_WRITES_DISABLED");
  });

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

  test("streams uploads with bounded memory and matching hash", async () => {
    const storage = await setup();
    const chunks = async function* () {
      yield new TextEncoder().encode("%PDF-");
      yield new TextEncoder().encode("1.7 streamed");
    };
    const result = await storage.putPrivateObjectStream(
      "client-plannings",
      "client-a/streamed.pdf",
      chunks(),
      "application/pdf",
    );
    expect(result.size).toBe(17);
    const stat = await storage.statPrivateObject("client-plannings", "client-a/streamed.pdf");
    expect(stat.sha256).toBe(result.sha256);
    const tooLarge = async function* () {
      yield new Uint8Array(15 * 1024 * 1024);
      yield new Uint8Array(1);
    };
    await expect(
      storage.putPrivateObjectStream(
        "client-plannings",
        "client-a/large.pdf",
        tooLarge(),
        "application/pdf",
      ),
    ).rejects.toThrow("File exceeds bucket size limit");
  });

  test("rejects content whose signature does not match its extension", async () => {
    const storage = await setup();
    await expect(
      storage.putPrivateObject(
        "chantier-photos",
        "not-a-photo.jpg",
        new TextEncoder().encode("this is not a jpeg"),
        "image/jpeg",
      ),
    ).rejects.toThrow("File content does not match extension");
  });

  test("refuses overwrites and path traversal", async () => {
    const storage = await setup();
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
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
    const workbook = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00]);
    const backup = await storage.putPrivateObject(
      "pp-backups",
      "ca/Backup_CA_2027-S01.xlsx",
      workbook,
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    expect(backup.size).toBe(workbook.byteLength);
    const replacement = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x01, 0x02]);
    await storage.replacePrivateObject(
      "pp-backups",
      "ca/Backup_CA_2027-S01.xlsx",
      replacement,
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    const listed = await storage.listPrivateObjects("pp-backups", "ca");
    expect(listed).toHaveLength(1);
    expect(listed[0].path).toBe("ca/Backup_CA_2027-S01.xlsx");
    expect(listed[0].size).toBe(replacement.byteLength);
    expect((await storage.statPrivateObject("pp-backups", listed[0].path)).sha256).toBe(
      (await storage.replacePrivateObject(
        "pp-backups",
        "ca/Backup_CA_2027-S01.xlsx",
        replacement,
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      )).sha256,
    );
  });

  test("rejects directories and objects accessible to group or others", async () => {
    const storage = await setup();
    const bucketRoot = path.join(testRoot, "chantier-photos");
    await mkdir(bucketRoot, { mode: 0o700 });
    await chmod(bucketRoot, 0o777);
    expect((await lstat(bucketRoot)).mode & 0o777).toBe(0o777);
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
    await expect(
      storage.putPrivateObject("chantier-photos", "photo.jpg", bytes, "image/jpeg"),
    ).rejects.toThrow("Private storage directory");

    await rm(bucketRoot, { recursive: true, force: true });
    await storage.putPrivateObject("chantier-photos", "photo.jpg", bytes, "image/jpeg");
    await chmod(path.join(bucketRoot, "photo.jpg"), 0o644);
    await expect(storage.openPrivateObject("chantier-photos", "photo.jpg")).rejects.toThrow(
      "Private storage file",
    );
    await expect(storage.statPrivateObject("chantier-photos", "photo.jpg")).rejects.toThrow(
      "Private storage file",
    );
  });

  test("rejects symlinked parent directories and public webroot roots", async () => {
    const storage = await setup();
    const outside = await mkdtemp(path.join(tmpdir(), "pp-storage-outside-"));
    const rootAlias = path.join(tmpdir(), `pp-storage-root-link-${randomUUID()}`);
    try {
      await mkdir(path.join(testRoot, "chantier-photos"), { recursive: true, mode: 0o700 });
      await symlink(outside, path.join(testRoot, "chantier-photos", "linked"));
      const bytes = new TextEncoder().encode("image");
      await expect(
        storage.putPrivateObject(
          "chantier-photos",
          "linked/nested/escape.jpg",
          bytes,
          "image/jpeg",
        ),
      ).rejects.toThrow();
      expect(await readdir(outside)).toEqual([]);
      await symlink(outside, rootAlias);
      process.env.PP_PRIVATE_STORAGE_ROOT = rootAlias;
      await expect(
        storage.putPrivateObject("chantier-photos", "blocked.jpg", bytes, "image/jpeg"),
      ).rejects.toThrow();
      await expect(storage.statPrivateObject("chantier-photos", "blocked.jpg")).rejects.toThrow();
      await expect(storage.openPrivateObject("chantier-photos", "blocked.jpg")).rejects.toThrow();
      await expect(storage.removePrivateObject("chantier-photos", "blocked.jpg")).rejects.toThrow();
      await expect(storage.listPrivateObjects("chantier-photos")).rejects.toThrow();
      expect(await readdir(outside)).toEqual([]);
      const publicRoot = path.join(process.cwd(), "public", "pp-private-storage-test");
      process.env.PP_PRIVATE_STORAGE_ROOT = publicRoot;
      await expect(
        storage.putPrivateObject("chantier-photos", "blocked.jpg", bytes, "image/jpeg"),
      ).rejects.toThrow();
    } finally {
      await rm(rootAlias, { force: true });
      await rm(outside, { recursive: true, force: true });
    }
  });
});
