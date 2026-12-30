import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getAppearanceSettings: vi.fn(),
  getAssessmentSettings: vi.fn(),
  getClientIp: vi.fn(),
  read: vi.fn(),
}));

vi.mock("@/lib/settings", () => ({
  getAppearanceSettings: mocks.getAppearanceSettings,
  getAssessmentSettings: mocks.getAssessmentSettings,
}));
vi.mock("@/lib/storage", () => ({
  storage: { read: mocks.read },
}));
vi.mock("@/lib/client-ip", () => ({
  getClientIp: mocks.getClientIp,
}));

import { GET } from "@/app/api/brand/logo/route";
import {
  BRAND_LOGO_RATE_LIMIT_PER_MIN,
  BRAND_LOGO_RATE_NAMESPACE,
} from "@/lib/brand-logo-rate-limits";
import { rateLimit, resetRateLimitStore } from "@/lib/rate-limit";

const CLIENT_IP = "203.0.113.40";

function request(): Request {
  return new Request("http://localhost/api/brand/logo");
}

function exhaustBrandLogoBucket(): void {
  while (
    rateLimit(
      BRAND_LOGO_RATE_NAMESPACE,
      CLIENT_IP,
      BRAND_LOGO_RATE_LIMIT_PER_MIN,
    )
  ) {
    // Fill the bucket until the limiter rejects the next request.
  }
}

describe("GET /api/brand/logo", () => {
  beforeEach(() => {
    resetRateLimitStore();
    vi.clearAllMocks();
    mocks.getAppearanceSettings.mockResolvedValue({
      logoKey: "mitch-risk/brand-logo.png",
    });
    mocks.getAssessmentSettings.mockResolvedValue({
      portalPageLoadsPerMin: 1,
    });
    mocks.getClientIp.mockReturnValue(CLIENT_IP);
    mocks.read.mockResolvedValue(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  });

  it("serves a logo, ignores the portal page-load setting, and returns 429 with Retry-After after the dedicated per-IP limit is exhausted", async () => {
    const first = await GET(request());
    expect(first.status).toBe(200);
    expect(first.headers.get("content-type")).toBe("image/png");
    expect(mocks.read).toHaveBeenCalledWith("mitch-risk/brand-logo.png");

    const second = await GET(request());
    expect(second.status).toBe(200);
    expect(mocks.getAssessmentSettings).not.toHaveBeenCalled();
    expect(mocks.read).toHaveBeenCalledTimes(2);

    exhaustBrandLogoBucket();
    const limited = await GET(request());
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBeTruthy();
    expect(limited.headers.get("cache-control")).toBe("private, no-store");
    expect(mocks.getAppearanceSettings).toHaveBeenCalledTimes(2);
    expect(mocks.read).toHaveBeenCalledTimes(2);

    mocks.getClientIp.mockReturnValue("203.0.113.41");
    const otherClient = await GET(request());
    expect(otherClient.status).toBe(200);
  });

  it("uses the brand-logo namespace independently of portal page limits", async () => {
    expect(rateLimit("portal-page", CLIENT_IP, 1)).toBe(true);
    expect(rateLimit("portal-page", CLIENT_IP, 1)).toBe(false);

    const allowed = await GET(request());
    expect(allowed.status).toBe(200);

    exhaustBrandLogoBucket();
    const limited = await GET(request());
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBeTruthy();
    expect(mocks.getAssessmentSettings).not.toHaveBeenCalled();
    expect(mocks.getAppearanceSettings).toHaveBeenCalledTimes(1);
    expect(mocks.read).toHaveBeenCalledTimes(1);
  });
});
