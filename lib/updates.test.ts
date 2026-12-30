import { afterEach, describe, expect, it, vi } from "vitest";

import {
  compareVersions,
  fetchLatestRelease,
  isUpdateAvailable,
  parseVersion,
} from "@/lib/updates";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("parseVersion", () => {
  it("accepts tags with and without a leading v", () => {
    expect(parseVersion("1.7.0")).toMatchObject({
      major: 1,
      minor: 7,
      patch: 0,
      prerelease: false,
    });
    expect(parseVersion("v1.7.1")).toMatchObject({
      major: 1,
      minor: 7,
      patch: 1,
      prerelease: false,
    });
  });

  it("marks prerelease and build metadata forms", () => {
    expect(parseVersion("1.8.0-rc.1")?.prerelease).toBe(true);
    expect(parseVersion("1.8.0+build.4")).toMatchObject({
      major: 1,
      minor: 8,
      patch: 0,
      prerelease: false,
    });
  });

  it("rejects non-version tags", () => {
    expect(parseVersion("latest")).toBeNull();
    expect(parseVersion("1.7")).toBeNull();
    expect(parseVersion("")).toBeNull();
  });
});

describe("compareVersions", () => {
  it("orders core versions", () => {
    expect(compareVersions("1.8.0", "1.7.9")).toBe(1);
    expect(compareVersions("1.7.0", "1.8.0")).toBe(-1);
    expect(compareVersions("v1.7.0", "1.7.0")).toBe(0);
  });

  it("treats a stable release as newer than its prerelease", () => {
    expect(compareVersions("1.8.0", "1.8.0-rc.1")).toBe(1);
    expect(compareVersions("1.8.0-rc.1", "1.8.0")).toBe(-1);
  });
});

describe("isUpdateAvailable", () => {
  it("only reports a strictly newer stable version", () => {
    expect(isUpdateAvailable("1.7.0", "1.7.1")).toBe(true);
    expect(isUpdateAvailable("1.7.0", "1.7.0")).toBe(false);
    expect(isUpdateAvailable("1.7.0", "1.6.9")).toBe(false);
    expect(isUpdateAvailable("1.7.0", "")).toBe(false);
    expect(isUpdateAvailable("1.7.0", "not-a-version")).toBe(false);
  });
});

describe("fetchLatestRelease", () => {
  it("returns the normalized stable version and release URL", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          tag_name: "v1.8.0",
          html_url:
            "https://github.com/mitchelljfranklin/mitch-risk/releases/tag/v1.8.0",
        }),
      })),
    );

    await expect(fetchLatestRelease()).resolves.toEqual({
      version: "1.8.0",
      releaseUrl:
        "https://github.com/mitchelljfranklin/mitch-risk/releases/tag/v1.8.0",
    });
  });

  it("rejects a failed GitHub response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, status: 503 })),
    );

    await expect(fetchLatestRelease()).rejects.toThrow(
      "GitHub release request failed",
    );
  });

  it("rejects prerelease and malformed tags", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          tag_name: "v1.8.0-rc.1",
          prerelease: true,
        }),
      })),
    );
    await expect(fetchLatestRelease()).rejects.toThrow("not a stable release");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ tag_name: "v1.8.0-rc.1", prerelease: false }),
      })),
    );
    await expect(fetchLatestRelease()).rejects.toThrow("not a stable release");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ tag_name: "latest" }),
      })),
    );
    await expect(fetchLatestRelease()).rejects.toThrow("not a valid version");
  });
});
