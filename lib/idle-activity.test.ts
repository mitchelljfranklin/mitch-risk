import { afterEach, describe, expect, it, vi } from "vitest";

import {
  IDLE_ACTIVITY_STORAGE_KEY,
  announceIdleActivity,
  parseIdleActivityTimestamp,
} from "@/lib/idle-activity";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("parseIdleActivityTimestamp", () => {
  it("accepts positive finite timestamps", () => {
    expect(parseIdleActivityTimestamp("1735689600000")).toBe(1735689600000);
    expect(parseIdleActivityTimestamp("1")).toBe(1);
  });

  it("rejects missing, non-numeric, zero, and negative values", () => {
    expect(parseIdleActivityTimestamp(null)).toBeNull();
    expect(parseIdleActivityTimestamp("")).toBeNull();
    expect(parseIdleActivityTimestamp("not-a-number")).toBeNull();
    expect(parseIdleActivityTimestamp("0")).toBeNull();
    expect(parseIdleActivityTimestamp("-5")).toBeNull();
    expect(parseIdleActivityTimestamp("Infinity")).toBeNull();
  });
});

describe("announceIdleActivity", () => {
  it("stores the activity timestamp in local storage", () => {
    const setItem = vi.fn();
    vi.stubGlobal("window", { localStorage: { setItem } });

    announceIdleActivity(1735689600000);

    expect(setItem).toHaveBeenCalledWith(
      IDLE_ACTIVITY_STORAGE_KEY,
      "1735689600000",
    );
  });

  it("ignores missing storage and storage errors", () => {
    const setItem = vi.fn(() => {
      throw new Error("storage unavailable");
    });
    vi.stubGlobal("window", { localStorage: { setItem } });
    expect(() => announceIdleActivity(1)).not.toThrow();
    expect(setItem).toHaveBeenCalledTimes(1);

    vi.stubGlobal("window", undefined);
    expect(() => announceIdleActivity(2)).not.toThrow();
  });
});
