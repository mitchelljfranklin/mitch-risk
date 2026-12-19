import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api-auth", () => ({ authenticateRequest: vi.fn() }));

import { type AuthResult, authenticateRequest } from "@/lib/api-auth";
import { authenticateRequestSafe } from "@/lib/api-auth-safe";
import { RateLimitedError } from "@/lib/api-errors";
import { PERMISSIONS } from "@/lib/permissions";

const mockedAuthenticate = vi.mocked(authenticateRequest);

function auth(permissions: string[]): AuthResult {
  return {
    userId: "user-1",
    roleId: "role-1",
    permissions,
    method: "session",
    apiKeyId: null,
  };
}

describe("authenticateRequestSafe", () => {
  it("returns the auth result when authentication succeeds", async () => {
    mockedAuthenticate.mockResolvedValueOnce(auth([PERMISSIONS.VENDORS_VIEW]));

    const result = await authenticateRequestSafe(
      new Request("http://localhost/api/v1/vendors"),
    );

    expect(result).not.toBeInstanceOf(Response);
    expect((result as AuthResult).userId).toBe("user-1");
  });

  it("returns a 401 response when authentication fails", async () => {
    mockedAuthenticate.mockResolvedValueOnce(null);

    const result = await authenticateRequestSafe(
      new Request("http://localhost/api/v1/vendors"),
    );

    expect(result).toBeInstanceOf(Response);
    expect((result as Response).status).toBe(401);
  });

  it("returns a 429 response with Retry-After when rate limited", async () => {
    mockedAuthenticate.mockRejectedValueOnce(new RateLimitedError());

    const result = await authenticateRequestSafe(
      new Request("http://localhost/api/v1/vendors"),
    );

    expect(result).toBeInstanceOf(Response);
    expect((result as Response).status).toBe(429);
    expect((result as Response).headers.get("Retry-After")).toBe("60");
  });

  it("forwards authentication options for media requests", async () => {
    const request = new Request("http://localhost/api/files/e1");
    mockedAuthenticate.mockResolvedValueOnce(auth([PERMISSIONS.VENDORS_VIEW]));

    await authenticateRequestSafe(request, { applySessionRateLimit: false });

    expect(mockedAuthenticate).toHaveBeenCalledWith(request, {
      applySessionRateLimit: false,
    });
  });
});
