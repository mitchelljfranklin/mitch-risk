import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  authenticateRequestSafe: vi.fn(),
  rateLimitWithRetryAfter: vi.fn(),
}));

vi.mock("@/lib/api-auth", () => ({
  authResultHasPermission: (
    auth: { permissions: string[] },
    permission: string,
  ) => auth.permissions.includes(permission),
}));
vi.mock("@/lib/api-auth-safe", () => ({
  authenticateRequestSafe: mocks.authenticateRequestSafe,
}));
vi.mock("@/lib/rate-limit", () => ({
  rateLimitWithRetryAfter: mocks.rateLimitWithRetryAfter,
}));

import { PERMISSIONS } from "@/lib/permissions";
import { servePdfReport } from "@/lib/pdf/route";

const request = new Request("http://localhost/api/reports/test");

function auth(permissions: string[], overrides: Record<string, unknown> = {}) {
  return {
    userId: "user-1",
    roleId: "role-1",
    permissions,
    method: "session" as const,
    apiKeyId: null,
    ...overrides,
  };
}

function expectPrivateNoStore(response: Response) {
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(response.headers.get("vary")).toBe("Authorization, Cookie");
}

describe("servePdfReport", () => {
  beforeEach(() => {
    mocks.authenticateRequestSafe.mockReset();
    mocks.rateLimitWithRetryAfter.mockReset();
    mocks.rateLimitWithRetryAfter.mockReturnValue({
      allowed: true,
      retryAfterSeconds: 60,
    });
  });

  it("returns the auth error response", async () => {
    mocks.authenticateRequestSafe.mockResolvedValue(
      Response.json({ error: "Unauthorized" }, { status: 401 }),
    );
    const generate = vi.fn();
    const response = await servePdfReport(request, {
      permissions: [PERMISSIONS.VENDORS_VIEW],
      filename: "test.pdf",
      label: "Test",
      generate,
    });
    expect(response.status).toBe(401);
    expectPrivateNoStore(response);
    expect(generate).not.toHaveBeenCalled();
  });

  it("forbids missing permissions and does not rate-limit or generate", async () => {
    mocks.authenticateRequestSafe.mockResolvedValue(
      auth([PERMISSIONS.VENDORS_VIEW]),
    );
    const generate = vi.fn();
    const response = await servePdfReport(request, {
      permissions: [PERMISSIONS.FRAMEWORKS_VIEW, PERMISSIONS.ASSESSMENTS_VIEW],
      filename: "test.pdf",
      label: "Test",
      generate,
    });
    expect(response.status).toBe(403);
    expectPrivateNoStore(response);
    expect(mocks.rateLimitWithRetryAfter).not.toHaveBeenCalled();
    expect(generate).not.toHaveBeenCalled();
  });

  it("uses per-API-key rate-limit buckets before user buckets", async () => {
    mocks.authenticateRequestSafe.mockResolvedValue(
      auth([PERMISSIONS.VENDORS_VIEW], { apiKeyId: "key-1", method: "apikey" }),
    );
    mocks.rateLimitWithRetryAfter.mockReturnValue({
      allowed: false,
      retryAfterSeconds: 17,
    });
    const response = await servePdfReport(request, {
      permissions: [PERMISSIONS.VENDORS_VIEW],
      filename: "test.pdf",
      label: "Test",
      generate: vi.fn(),
    });
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("17");
    expectPrivateNoStore(response);
    expect(mocks.rateLimitWithRetryAfter).toHaveBeenCalledWith(
      "pdf-report",
      "key-1",
      10,
    );
  });

  it("runs validation after auth and rate limiting", async () => {
    mocks.authenticateRequestSafe.mockResolvedValue(
      auth([PERMISSIONS.VENDORS_VIEW]),
    );
    const generate = vi.fn();
    const response = await servePdfReport(request, {
      permissions: [PERMISSIONS.VENDORS_VIEW],
      filename: "test.pdf",
      label: "Test",
      validate: () =>
        Response.json({ error: "Invalid query" }, { status: 400 }),
      generate,
    });
    expect(response.status).toBe(400);
    expectPrivateNoStore(response);
    expect(generate).not.toHaveBeenCalled();
  });

  it("returns 404 when no PDF is generated and 500 on failure", async () => {
    mocks.authenticateRequestSafe.mockResolvedValue(
      auth([PERMISSIONS.VENDORS_VIEW]),
    );
    const notFound = await servePdfReport(request, {
      permissions: [PERMISSIONS.VENDORS_VIEW],
      filename: "test.pdf",
      label: "Test",
      generate: async () => null,
    });
    expect(notFound.status).toBe(404);
    expectPrivateNoStore(notFound);

    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const failed = await servePdfReport(request, {
      permissions: [PERMISSIONS.VENDORS_VIEW],
      filename: "test.pdf",
      label: "Test",
      generate: async () => {
        throw new Error("boom");
      },
    });
    expect(failed.status).toBe(500);
    expect(failed.headers.get("content-type")).toContain("application/json");
    expectPrivateNoStore(failed);
    errorSpy.mockRestore();
  });

  it("wraps authentication and validation exceptions in the JSON error envelope", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      mocks.authenticateRequestSafe.mockRejectedValueOnce(
        new Error("auth backend failed"),
      );
      const authFailed = await servePdfReport(request, {
        permissions: [PERMISSIONS.VENDORS_VIEW],
        filename: "test.pdf",
        label: "Test",
        generate: vi.fn(),
      });
      expect(authFailed.status).toBe(500);
      expect(authFailed.headers.get("content-type")).toContain(
        "application/json",
      );
      expectPrivateNoStore(authFailed);
      await expect(authFailed.json()).resolves.toEqual({
        error: "Failed to generate report",
      });

      mocks.authenticateRequestSafe.mockResolvedValue(
        auth([PERMISSIONS.VENDORS_VIEW]),
      );
      const validateFailed = await servePdfReport(request, {
        permissions: [PERMISSIONS.VENDORS_VIEW],
        filename: "test.pdf",
        label: "Test",
        validate: () => {
          throw new Error("validation failed");
        },
        generate: vi.fn(),
      });
      expect(validateFailed.status).toBe(500);
      expectPrivateNoStore(validateFailed);
      await expect(validateFailed.json()).resolves.toEqual({
        error: "Failed to generate report",
      });
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("returns a non-cacheable PDF attachment on success", async () => {
    mocks.authenticateRequestSafe.mockResolvedValue(
      auth([PERMISSIONS.VENDORS_VIEW]),
    );
    const response = await servePdfReport(request, {
      permissions: [PERMISSIONS.VENDORS_VIEW],
      filename: "test.pdf",
      label: "Test",
      generate: async () => Buffer.from("%PDF-1.7"),
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/pdf");
    expect(response.headers.get("content-disposition")).toBe(
      "attachment; filename=\"test.pdf\"; filename*=UTF-8''test.pdf",
    );

    const sanitized = await servePdfReport(request, {
      permissions: [PERMISSIONS.VENDORS_VIEW],
      filename: 'report-"bad".pdf',
      label: "Test",
      generate: async () => Buffer.from("%PDF-1.7"),
    });
    expect(sanitized.headers.get("content-disposition")).toBe(
      "attachment; filename=\"report-_bad_.pdf\"; filename*=UTF-8''report-%22bad%22.pdf",
    );
    expectPrivateNoStore(response);
    expect(Buffer.from(await response.arrayBuffer()).toString()).toContain(
      "%PDF-1.7",
    );
  });
});
