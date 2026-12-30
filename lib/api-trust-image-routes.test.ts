import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getTrustCenterSettings: vi.fn(),
  getPublishedTrustCenterBadgeImage: vi.fn(),
  getPublishedTrustCenterSubprocessorLogo: vi.fn(),
  getTrustCenterSubprocessorLogo: vi.fn(),
  getPublishedTrustCenterDocument: vi.fn(),
  authenticateRequestSafe: vi.fn(),
  authResultHasPermission: vi.fn(),
  getClientIp: vi.fn(),
  storageRead: vi.fn(),
}));

vi.mock("@/lib/settings", () => ({
  getTrustCenterSettings: mocks.getTrustCenterSettings,
}));
vi.mock("@/lib/db/trust-center", () => ({
  getPublishedTrustCenterBadgeImage: mocks.getPublishedTrustCenterBadgeImage,
  getPublishedTrustCenterSubprocessorLogo:
    mocks.getPublishedTrustCenterSubprocessorLogo,
  getTrustCenterSubprocessorLogo: mocks.getTrustCenterSubprocessorLogo,
  getPublishedTrustCenterDocument: mocks.getPublishedTrustCenterDocument,
}));
vi.mock("@/lib/api-auth", () => ({
  authResultHasPermission: mocks.authResultHasPermission,
}));
vi.mock("@/lib/api-auth-safe", () => ({
  authenticateRequestSafe: mocks.authenticateRequestSafe,
}));
vi.mock("@/lib/client-ip", () => ({ getClientIp: mocks.getClientIp }));
vi.mock("@/lib/storage", () => ({
  storage: { read: mocks.storageRead },
}));

import { GET as downloadDocument } from "@/app/api/trust/documents/[id]/route";
import { GET as badgeImage } from "@/app/api/trust/badges/[id]/image/route";
import { GET as subprocessorImage } from "@/app/api/trust/subprocessors/[id]/image/route";
import { clearRateLimitConfigCache } from "@/lib/rate-limit-config";
import { rateLimit, resetRateLimitStore } from "@/lib/rate-limit";
import {
  TRUST_BADGE_IMAGE_RATE_NAMESPACE,
  TRUST_IMAGE_AUTH_RATE_NAMESPACE,
  TRUST_IMAGE_PREVIEW_RATE_LIMIT_PER_MIN,
  TRUST_IMAGE_PREVIEW_RATE_NAMESPACE,
  TRUST_PUBLIC_IMAGE_RATE_LIMIT_PER_MIN,
  TRUST_SUBPROCESSOR_IMAGE_RATE_NAMESPACE,
} from "@/lib/trust-center-rate-limits";

const CLIENT_IP = "203.0.113.77";

function exhaust(namespace: string, limit: number): void {
  while (rateLimit(namespace, CLIENT_IP, limit)) {
    // Fill the bucket until the limiter rejects the next request.
  }
}

beforeEach(() => {
  resetRateLimitStore();
  clearRateLimitConfigCache();
  for (const mock of Object.values(mocks)) {
    mock.mockReset();
  }
  mocks.getClientIp.mockReturnValue(CLIENT_IP);
  mocks.authResultHasPermission.mockReturnValue(false);
  mocks.getTrustCenterSettings.mockResolvedValue({ enabled: true });
});

describe("trust center public route pre-auth limits", () => {
  it("rejects a rate-limited badge request before reading settings", async () => {
    exhaust(
      TRUST_BADGE_IMAGE_RATE_NAMESPACE,
      TRUST_PUBLIC_IMAGE_RATE_LIMIT_PER_MIN,
    );

    const response = await badgeImage(
      new Request("http://localhost/api/trust/badges/badge-1/image"),
      { params: Promise.resolve({ id: "badge-1" }) },
    );

    expect(response.status).toBe(404);
    expect(response.headers.get("retry-after")).toBeTruthy();
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("vary")).toBe("Authorization, Cookie");
    expect(mocks.getTrustCenterSettings).not.toHaveBeenCalled();
    expect(mocks.storageRead).not.toHaveBeenCalled();
  });

  it("rejects a rate-limited public subprocessor request before reading settings", async () => {
    exhaust(
      TRUST_SUBPROCESSOR_IMAGE_RATE_NAMESPACE,
      TRUST_PUBLIC_IMAGE_RATE_LIMIT_PER_MIN,
    );

    const response = await subprocessorImage(
      new Request("http://localhost/api/trust/subprocessors/sub-1/image"),
      { params: Promise.resolve({ id: "sub-1" }) },
    );

    expect(response.status).toBe(404);
    expect(response.headers.get("retry-after")).toBeTruthy();
    expect(mocks.getTrustCenterSettings).not.toHaveBeenCalled();
    expect(mocks.authenticateRequestSafe).not.toHaveBeenCalled();
  });

  it("rejects credential-bearing requests at the auth-attempt limiter before reading settings", async () => {
    exhaust(
      TRUST_IMAGE_AUTH_RATE_NAMESPACE,
      TRUST_IMAGE_PREVIEW_RATE_LIMIT_PER_MIN,
    );

    const response = await subprocessorImage(
      new Request("http://localhost/api/trust/subprocessors/sub-1/image", {
        headers: { cookie: "analytics=1" },
      }),
      { params: Promise.resolve({ id: "sub-1" }) },
    );

    expect(response.status).toBe(404);
    expect(response.headers.get("retry-after")).toBeTruthy();
    expect(mocks.getTrustCenterSettings).not.toHaveBeenCalled();
    expect(mocks.authenticateRequestSafe).not.toHaveBeenCalled();
    expect(mocks.getTrustCenterSubprocessorLogo).not.toHaveBeenCalled();
  });

  it("rejects a rate-limited verified manager preview before loading the logo", async () => {
    mocks.authenticateRequestSafe.mockResolvedValue({
      userId: "manager-1",
      roleId: "role-1",
      permissions: ["trustcenter:manage"],
      method: "session",
      apiKeyId: null,
    });
    mocks.authResultHasPermission.mockReturnValue(true);
    exhaust(
      TRUST_IMAGE_PREVIEW_RATE_NAMESPACE,
      TRUST_IMAGE_PREVIEW_RATE_LIMIT_PER_MIN,
    );

    const request = new Request(
      "http://localhost/api/trust/subprocessors/sub-1/image",
      { headers: { cookie: "authjs.session-token=test" } },
    );
    const response = await subprocessorImage(request, {
      params: Promise.resolve({ id: "sub-1" }),
    });

    expect(response.status).toBe(404);
    expect(response.headers.get("retry-after")).toBeTruthy();
    expect(mocks.authenticateRequestSafe).toHaveBeenCalledWith(request, {
      applySessionRateLimit: false,
    });
    expect(mocks.getTrustCenterSubprocessorLogo).not.toHaveBeenCalled();
    expect(mocks.getTrustCenterSettings).not.toHaveBeenCalled();
  });

  it("falls back to the public bucket and lookup when a cookie is not valid", async () => {
    mocks.authenticateRequestSafe.mockResolvedValue(
      Response.json({ error: "Unauthorized" }, { status: 401 }),
    );
    exhaust(
      TRUST_SUBPROCESSOR_IMAGE_RATE_NAMESPACE,
      TRUST_PUBLIC_IMAGE_RATE_LIMIT_PER_MIN,
    );

    const response = await subprocessorImage(
      new Request("http://localhost/api/trust/subprocessors/sub-1/image", {
        headers: { cookie: "theme=dark" },
      }),
      { params: Promise.resolve({ id: "sub-1" }) },
    );

    expect(response.status).toBe(404);
    expect(response.headers.get("retry-after")).toBeTruthy();
    expect(mocks.authenticateRequestSafe).toHaveBeenCalledTimes(1);
    expect(mocks.getTrustCenterSettings).not.toHaveBeenCalled();
    expect(
      mocks.getPublishedTrustCenterSubprocessorLogo,
    ).not.toHaveBeenCalled();
    expect(mocks.getTrustCenterSubprocessorLogo).not.toHaveBeenCalled();
  });

  it("serves only published logos to non-manager credentials through the public path", async () => {
    mocks.authenticateRequestSafe.mockResolvedValue({
      userId: "viewer-1",
      roleId: "role-1",
      permissions: ["vendors:view"],
      method: "session",
      apiKeyId: null,
    });
    mocks.authResultHasPermission.mockReturnValue(false);
    mocks.getTrustCenterSettings.mockResolvedValue({ enabled: true });
    mocks.getPublishedTrustCenterSubprocessorLogo.mockResolvedValue({
      logoKey: "mitch-risk/subprocessor.png",
    });
    mocks.storageRead.mockResolvedValue(Buffer.from([0x89, 0x50, 0x4e, 0x47]));

    const response = await subprocessorImage(
      new Request("http://localhost/api/trust/subprocessors/sub-1/image", {
        headers: { cookie: "authjs.session-token=test" },
      }),
      { params: Promise.resolve({ id: "sub-1" }) },
    );

    expect(response.status).toBe(200);
    expect(mocks.getPublishedTrustCenterSubprocessorLogo).toHaveBeenCalledWith(
      "sub-1",
    );
    expect(mocks.getTrustCenterSubprocessorLogo).not.toHaveBeenCalled();
    expect(mocks.getTrustCenterSettings).toHaveBeenCalledTimes(1);
  });

  it("rejects a rate-limited document download before reading settings", async () => {
    exhaust("trust-download-precheck", 30);

    const response = await downloadDocument(
      new Request("http://localhost/api/trust/documents/doc-1"),
      { params: Promise.resolve({ id: "doc-1" }) },
    );

    expect(response.status).toBe(404);
    expect(response.headers.get("retry-after")).toBeTruthy();
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(mocks.getTrustCenterSettings).not.toHaveBeenCalled();
  });
});
