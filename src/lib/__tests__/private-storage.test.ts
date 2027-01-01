import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, mkdir, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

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
    const result = await storage.putPrivateObject("client-plannings", "client-a/plan.pdf", bytes, "application/pdf");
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
    await expect(storage.putPrivateObject("chantier-photos", "photo.jpg", bytes, "image/jpeg")).rejects.toThrow();
    await expect(storage.putPrivateObject("chantier-photos", "../escape.jpg", bytes, "image/jpeg")).rejects.toThrow();
    await expect(storage.putPrivateObject("chantier-photos", "folder\\escape.jpg", bytes, "image/jpeg")).rejects.toThrow();
  });

  test("rejects a file whose signature does not match its extension", async () => {\n    const storage = await setup();\n    await expect(storage.putPrivateObject("chantier-photos", "fake.jpg", new TextEncoder().encode("not an image"), "image/jpeg")).rejects.toThrow("signature");\n  });\n\n  test("enforces content type and bucket size limits", async () => {
    const storage = await setup();
    const pdf = new Uint8Array(1);
    await expect(storage.putPrivateObject("client-plannings", "plan.pdf", pdf, "image/jpeg")).rejects.toThrow();
    await expect(storage.putPrivateObject("client-plannings", "plan.pdf", new Uint8Array(15 * 1024 * 1024 + 1), "application/pdf")).rejects.toThrow();
  });

  test("opens and removes a verified private object", async () => {\n    const storage = await setup();\n    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);\n    await storage.putPrivateObject("chantier-photos", "photo.jpg", bytes, "image/jpeg");\n    const opened = await storage.openPrivateObject("chantier-photos", "photo.jpg");\n    const chunks: Buffer[] = [];\n    for await (const chunk of opened.stream) chunks.push(Buffer.from(chunk));\n    expect(Buffer.concat(chunks).equals(Buffer.from(bytes))).toBe(true);\n    await storage.removePrivateObject("chantier-photos", "photo.jpg");\n    await expect(storage.statPrivateObject("chantier-photos", "photo.jpg")).rejects.toThrow();\n  });\n\n  test("rejects symlinked parent directories and public webroot roots", async () => {
    const storage = await setup();
    const outside = await mkdtemp(path.join(tmpdir(), "pp-storage-outside-"));
    try {
      await mkdir(path.join(testRoot, "chantier-photos"), { recursive: true });
      await symlink(outside, path.join(testRoot, "chantier-photos", "linked"));
      const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
      await expect(storage.putPrivateObject("chantier-photos", "linked/escape.jpg", bytes, "image/jpeg")).rejects.toThrow();
      const publicRoot = path.join(process.cwd(), "public", "pp-private-storage-test");
      process.env.PP_PRIVATE_STORAGE_ROOT = publicRoot;
      await expect(storage.putPrivateObject("chantier-photos", "blocked.jpg", bytes, "image/jpeg")).rejects.toThrow();
    } finally {
      await rm(outside, { recursive: true, force: true });
    }
  });
});
