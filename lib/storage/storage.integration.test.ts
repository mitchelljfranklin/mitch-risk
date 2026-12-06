import { afterAll, describe, expect, it } from "vitest";

import { storage } from "@/lib/storage";
import { MANAGED_STORAGE_PREFIX } from "@/lib/storage/keys";

const testKey = "test/vitest-storage-roundtrip.txt";

afterAll(async () => {
  await storage.delete(testKey).catch(() => undefined);
});

describe("disk storage", () => {
  it("saves, reads, and deletes a file", async () => {
    await storage.save(testKey, Buffer.from("evidence round trip", "utf8"));

    const read = await storage.read(testKey);
    expect(read.toString("utf8")).toBe("evidence round trip");

    await storage.delete(testKey);
    await expect(storage.read(testKey)).rejects.toThrow();
  });

  it("rejects path-traversal keys", async () => {
    await expect(
      storage.save("../escape.txt", Buffer.from("x", "utf8")),
    ).rejects.toThrow();
  });

  it("lists stored files and reflects deletions", async () => {
    const listKey = "test/vitest-list-file.txt";
    await storage.save(listKey, Buffer.from("listed", "utf8"));

    const listed = await storage.list();
    const match = listed.find((file) => file.key === listKey);
    expect(match).toBeDefined();
    expect(match?.modifiedAt).toBeInstanceOf(Date);

    await storage.delete(listKey);
    const afterDelete = await storage.list();
    expect(afterDelete.some((file) => file.key === listKey)).toBe(false);
  });

  it("filters listed files by prefix", async () => {
    const managedKey = `${MANAGED_STORAGE_PREFIX}test/vitest-prefix.txt`;
    const otherKey = "other/vitest-prefix.txt";
    await storage.save(managedKey, Buffer.from("managed", "utf8"));
    await storage.save(otherKey, Buffer.from("other", "utf8"));

    const managed = await storage.list(MANAGED_STORAGE_PREFIX);
    expect(managed.some((file) => file.key === managedKey)).toBe(true);
    expect(managed.some((file) => file.key === otherKey)).toBe(false);

    await storage.delete(managedKey);
    await storage.delete(otherKey);
  });
});
