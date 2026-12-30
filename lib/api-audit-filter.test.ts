import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  listAuditLogs: vi.fn(),
}));

vi.mock("@/lib/api-auth", () => ({
  authenticateRequest: vi.fn(async () => ({
    userId: null,
    roleId: null,
    permissions: ["audit:view"],
    method: "apikey",
    apiKeyId: "test-api-key",
  })),
  authResultHasPermission: (
    auth: { permissions: string[] },
    permission: string,
  ) => auth.permissions.includes(permission),
}));

vi.mock("@/lib/db/audit", () => ({
  AUDIT_ACTION_LABELS: {},
  listAuditLogs: mocks.listAuditLogs,
}));

import { GET } from "@/app/api/v1/audit/route";

beforeEach(() => {
  mocks.listAuditLogs.mockReset();
  mocks.listAuditLogs.mockResolvedValue({
    entries: [],
    totalCount: 0,
    page: 1,
    pageSize: 10,
  });
});

describe("GET /api/v1/audit filter validation", () => {
  it("uses the shared audit filter parser for JSON requests", async () => {
    const response = await GET(
      new Request(
        "http://localhost/api/v1/audit?action=" +
          "x".repeat(101) +
          "&userId=%20user-1%20&fromDate=2026-02-31&toDate=2026-06-01&page=999999999&pageSize=37",
      ),
    );

    expect(response.status).toBe(200);
    expect(mocks.listAuditLogs).toHaveBeenCalledWith({
      action: undefined,
      userId: "user-1",
      fromDate: undefined,
      toDate: "2026-06-01",
      page: 10_000,
      pageSize: 37,
    });
  });

  it("forces full-range paging for CSV exports after parsing filters", async () => {
    const response = await GET(
      new Request(
        "http://localhost/api/v1/audit?format=csv&action=LOGIN&userId=user-1&fromDate=2026-02-31&page=5&pageSize=37",
      ),
    );

    expect(response.status).toBe(200);
    expect(mocks.listAuditLogs).toHaveBeenCalledWith({
      action: "LOGIN",
      userId: "user-1",
      fromDate: undefined,
      toDate: undefined,
      page: 1,
      pageSize: 100_000,
    });
  });
});
