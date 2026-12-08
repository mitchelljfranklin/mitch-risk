import { describe, expect, it } from "vitest";

import {
  MANAGED_STORAGE_PREFIX,
  isManagedStorageKey,
  toManagedStorageKey,
} from "@/lib/storage/keys";

describe("toManagedStorageKey", () => {
  it("prefixes an unmanaged path", () => {
    expect(toManagedStorageKey("attachment-abc.png")).toBe(
      `${MANAGED_STORAGE_PREFIX}attachment-abc.png`,
    );
  });

  it("leaves an already managed path unchanged", () => {
    const key = `${MANAGED_STORAGE_PREFIX}attachment-abc.png`;
    expect(toManagedStorageKey(key)).toBe(key);
  });
});

describe("isManagedStorageKey", () => {
  it("recognises the managed prefix", () => {
    expect(isManagedStorageKey(`${MANAGED_STORAGE_PREFIX}anything.bin`)).toBe(
      true,
    );
  });

  it("ignores quote-wrapped managed keys", () => {
    expect(isManagedStorageKey(`"${MANAGED_STORAGE_PREFIX}logo.png"`)).toBe(
      true,
    );
  });

  it("rejects objects outside the managed namespace", () => {
    expect(isManagedStorageKey("backups/database.dump")).toBe(false);
    expect(isManagedStorageKey("attachment-abc.png")).toBe(false);
    expect(isManagedStorageKey("")).toBe(false);
  });
});
