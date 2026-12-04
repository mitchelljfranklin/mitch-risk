import { describe, expect, it } from "vitest";

import { isSessionActive, isSessionIdle } from "@/lib/session";

describe("isSessionIdle", () => {
  const now = new Date("2026-01-01T12:00:00Z");

  it("treats a zero or negative timeout as unlimited", () => {
    expect(
      isSessionIdle({
        lastActiveAt: new Date("2026-01-01T10:00:00Z"),
        timeoutMinutes: 0,
        now,
      }),
    ).toBe(false);
    expect(
      isSessionIdle({
        lastActiveAt: new Date("2026-01-01T10:00:00Z"),
        timeoutMinutes: -1,
        now,
      }),
    ).toBe(false);
  });

  it("keeps a session active inside the window", () => {
    expect(
      isSessionIdle({
        lastActiveAt: new Date("2026-01-01T11:31:00Z"),
        timeoutMinutes: 30,
        now,
      }),
    ).toBe(false);
  });

  it("expires a session once the window is reached", () => {
    expect(
      isSessionIdle({
        lastActiveAt: new Date("2026-01-01T11:30:00Z"),
        timeoutMinutes: 30,
        now,
      }),
    ).toBe(true);
  });

  it("expires a session left idle well beyond the window", () => {
    expect(
      isSessionIdle({
        lastActiveAt: new Date("2026-01-01T10:00:00Z"),
        timeoutMinutes: 30,
        now,
      }),
    ).toBe(true);
  });
});

describe("isSessionActive", () => {
  it("accepts a live account whose session generation still matches", () => {
    expect(
      isSessionActive({
        dbUser: { disabled: false, sessionVersion: 3 },
        tokenSessionVersion: 3,
      }),
    ).toBe(true);
  });

  it("rejects a deleted account", () => {
    expect(
      isSessionActive({
        dbUser: null,
        tokenSessionVersion: 3,
      }),
    ).toBe(false);
  });

  it("rejects a disabled account even when the generation matches", () => {
    expect(
      isSessionActive({
        dbUser: { disabled: true, sessionVersion: 3 },
        tokenSessionVersion: 3,
      }),
    ).toBe(false);
  });

  it("rejects a token issued before a password change or disable", () => {
    expect(
      isSessionActive({
        dbUser: { disabled: false, sessionVersion: 4 },
        tokenSessionVersion: 3,
      }),
    ).toBe(false);
  });

  it("rejects legacy tokens that carry no generation", () => {
    expect(
      isSessionActive({
        dbUser: { disabled: false, sessionVersion: 0 },
        tokenSessionVersion: undefined,
      }),
    ).toBe(false);
  });
});
