import { beforeEach, describe, expect, it, vi } from "vitest";

import { PERMISSIONS } from "@/lib/permissions";

const mocks = vi.hoisted(() => ({
  authenticateRequestSafe: vi.fn(),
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

import { GET } from "@/app/api/docs/route";

function auth(permissions: string[]) {
  return { userId: "u1", roleId: "r1", permissions, method: "session" };
}

describe("GET /api/docs", () => {
  beforeEach(() => {
    mocks.authenticateRequestSafe.mockReset();
  });

  it("returns a JSON 403 without api:manage", async () => {
    mocks.authenticateRequestSafe.mockResolvedValueOnce(
      auth([PERMISSIONS.VENDORS_VIEW]),
    );
    const response = await GET(new Request("http://localhost/api/docs"));
    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({ error: "Forbidden" });
  });

  it("serves the OpenAPI spec with an /api server URL for api:manage", async () => {
    mocks.authenticateRequestSafe.mockResolvedValueOnce(
      auth([PERMISSIONS.API_MANAGE]),
    );
    const response = await GET(new Request("http://localhost/api/docs"));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.servers[0].url.endsWith("/api")).toBe(true);
    expect(body.paths["/v1/vendors"]).toBeDefined();
  });
});
