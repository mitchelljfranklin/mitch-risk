import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getAssessmentSettings: vi.fn(),
  getBreakGlassHash: vi.fn(),
  verifyBreakGlassToken: vi.fn(),
  getClientIp: vi.fn(),
  rateLimit: vi.fn(),
}));

vi.mock("next-auth", () => ({
  AuthError: class AuthError extends Error {},
}));
vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers()),
}));
vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
}));
vi.mock("@/lib/auth", () => ({
  signIn: vi.fn(),
}));
vi.mock("@/lib/break-glass", () => ({
  verifyBreakGlassToken: mocks.verifyBreakGlassToken,
}));
vi.mock("@/lib/client-ip", () => ({
  getClientIp: mocks.getClientIp,
}));
vi.mock("@/lib/rate-limit", () => ({
  rateLimit: mocks.rateLimit,
}));
vi.mock("@/lib/settings", () => ({
  getAssessmentSettings: mocks.getAssessmentSettings,
  getBreakGlassHash: mocks.getBreakGlassHash,
}));

import { verifyBreakGlassTokenAction } from "@/app/(auth)/login/actions";

describe("verifyBreakGlassTokenAction", () => {
  beforeEach(() => {
    mocks.getAssessmentSettings.mockReset().mockResolvedValue({
      breakGlassPerMin: 10,
      loginRateLimitPerMin: 10,
    });
    mocks.getBreakGlassHash.mockReset().mockResolvedValue("hash");
    mocks.verifyBreakGlassToken.mockReset().mockResolvedValue(true);
    mocks.getClientIp.mockReset().mockReturnValue("203.0.113.10");
    mocks.rateLimit.mockReset().mockReturnValue(true);
  });

  it("rejects non-string and blank tokens without rate-limit or verification work", async () => {
    await expect(verifyBreakGlassTokenAction(null)).resolves.toBe(false);
    await expect(verifyBreakGlassTokenAction("   ")).resolves.toBe(false);
    expect(mocks.rateLimit).not.toHaveBeenCalled();
    expect(mocks.verifyBreakGlassToken).not.toHaveBeenCalled();
  });

  it("rate-limits verification attempts per client IP", async () => {
    mocks.rateLimit.mockReturnValueOnce(false);
    await expect(verifyBreakGlassTokenAction("token")).resolves.toBe(false);
    expect(mocks.rateLimit).toHaveBeenCalledWith(
      "break-glass",
      "203.0.113.10",
      10,
    );
    expect(mocks.verifyBreakGlassToken).not.toHaveBeenCalled();
  });

  it("verifies a token against the stored break-glass hash", async () => {
    await expect(verifyBreakGlassTokenAction("token")).resolves.toBe(true);
    expect(mocks.verifyBreakGlassToken).toHaveBeenCalledWith("token", "hash");

    mocks.getBreakGlassHash.mockResolvedValueOnce(null);
    await expect(verifyBreakGlassTokenAction("token")).resolves.toBe(false);
  });
});
