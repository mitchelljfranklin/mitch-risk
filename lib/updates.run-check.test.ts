import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getUpdateSettings: vi.fn(),
  updateUpdateSettings: vi.fn(),
}));

vi.mock("@/lib/build-info", () => ({
  getBuildInfo: () => ({ version: "1.0.0", commit: "test" }),
}));

vi.mock("@/lib/settings", () => ({
  getUpdateSettings: mocks.getUpdateSettings,
  updateUpdateSettings: mocks.updateUpdateSettings,
}));

import { runUpdateCheck } from "@/lib/updates";

const BASE_SETTINGS = {
  enabled: true,
  latestVersion: "1.0.0",
  releaseUrl: "",
  checkedAt: "",
  lastError: "",
};

afterEach(() => {
  vi.unstubAllGlobals();
});

beforeEach(() => {
  mocks.getUpdateSettings.mockReset();
  mocks.updateUpdateSettings.mockReset();
  mocks.getUpdateSettings.mockResolvedValue(BASE_SETTINGS);
  mocks.updateUpdateSettings.mockResolvedValue(undefined);
});

describe("runUpdateCheck lease guard", () => {
  it("skips persisting results when the guard turns false during the fetch", async () => {
    let allowed = true;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        allowed = false;
        return {
          ok: true,
          json: async () => ({
            tag_name: "v2.0.0",
            html_url:
              "https://github.com/mitchelljfranklin/mitch-risk/releases/tag/v2.0.0",
          }),
        };
      }),
    );

    const state = await runUpdateCheck({ shouldContinue: () => allowed });

    expect(mocks.updateUpdateSettings).not.toHaveBeenCalled();
    expect(state.latestVersion).toBe("1.0.0");
    expect(state.updateAvailable).toBe(false);
  });

  it("persists results when the guard remains true", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          tag_name: "v2.0.0",
          html_url:
            "https://github.com/mitchelljfranklin/mitch-risk/releases/tag/v2.0.0",
        }),
      })),
    );

    const state = await runUpdateCheck({ shouldContinue: () => true });

    expect(mocks.updateUpdateSettings).toHaveBeenCalledWith(
      expect.objectContaining({
        latestVersion: "2.0.0",
        lastError: "",
      }),
    );
    expect(state.latestVersion).toBe("2.0.0");
    expect(state.updateAvailable).toBe(true);
  });
});
