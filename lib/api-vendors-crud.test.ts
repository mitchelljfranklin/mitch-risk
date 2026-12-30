/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it, vi } from "vitest";

import { PERMISSIONS } from "@/lib/permissions";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/api-auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api-auth")>();
  return { ...actual, authenticateRequest: vi.fn() };
});
vi.mock("@/lib/api-audit", () => ({ logApiAudit: vi.fn() }));

vi.mock("@/lib/db/vendors", () => ({
  getVendor: vi.fn(),
  getVendorAuditSnapshot: vi.fn(),
  updateVendor: vi.fn(),
  deleteVendor: vi.fn(),
  listVendors: vi.fn(),
}));
vi.mock("@/lib/db/certifications", () => ({ listAttachments: vi.fn() }));
vi.mock("@/lib/api-audit", () => ({ logApiAudit: vi.fn() }));
vi.mock("@/lib/db/users", () => ({
  getAssignableUser: vi.fn(async (id: string) => ({ id })),
}));

import { type AuthResult, authenticateRequest } from "@/lib/api-auth";
import { PUT, DELETE } from "@/app/api/v1/vendors/[vendorId]/route";
import { GET as listVendorsHandler } from "@/app/api/v1/vendors/route";
import {
  getVendor,
  getVendorAuditSnapshot,
  updateVendor,
  deleteVendor,
  listVendors,
} from "@/lib/db/vendors";
import { AUDIT_ACTIONS } from "@/lib/db/audit";
import { getAssignableUser } from "@/lib/db/users";
import { logApiAudit } from "@/lib/api-audit";
import { RateLimitedError } from "@/lib/api-errors";

const mockedAuth = vi.mocked(authenticateRequest);
const mockedGetVendor = vi.mocked(getVendor);
const mockedGetVendorAuditSnapshot = vi.mocked(getVendorAuditSnapshot);
const mockedUpdateVendor = vi.mocked(updateVendor);
const mockedDeleteVendor = vi.mocked(deleteVendor);
const mockedListVendors = vi.mocked(listVendors);
const mockedLogApiAudit = vi.mocked(logApiAudit);

function auth(permissions: string[]): AuthResult {
  return { userId: "user-1", roleId: "role-1", permissions, method: "session" };
}

const mockVendor = {
  id: "v1",
  name: "TestCo",
  externalId: null as string | null,
  contactName: "Jane",
  contactEmail: "jane@testco.example",
  tier: "MEDIUM",
  website: "",
  notes: "",
  serviceDescription: "",
  dataSensitivity: "",
  contractRenewalDate: "",
  ownerId: "",
  overallScore: null as number | null,
  lastAssessedAt: null as Date | null,
  owner: { id: "u1", name: "Owner" } as any,
  assessments: [] as any[],
  _count: { assessments: 0 },
};

describe("GET /v1/vendors", () => {
  it("returns paginated vendors and forwards page/pageSize", async () => {
    mockedAuth.mockResolvedValueOnce(auth([PERMISSIONS.VENDORS_VIEW]));
    mockedListVendors.mockResolvedValueOnce({
      vendors: [mockVendor as any],
      totalCount: 1,
      page: 2,
      pageSize: 50,
    });

    const response = await listVendorsHandler(
      new Request("http://localhost/api/v1/vendors?page=2&pageSize=50"),
    );

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({ page: 2, pageSize: 50, totalCount: 1 });
    expect(body.entries).toHaveLength(1);
    expect(body.entries[0].id).toBe("v1");
    expect(mockedListVendors).toHaveBeenCalledWith(
      expect.objectContaining({ page: 2, pageSize: 50 }),
    );
  });

  it("sanitizes invalid tier and coerces assessment sorts without assessments:view", async () => {
    mockedAuth.mockResolvedValueOnce(auth([PERMISSIONS.VENDORS_VIEW]));
    mockedListVendors.mockResolvedValueOnce({
      vendors: [],
      totalCount: 0,
      page: 1,
      pageSize: 25,
    });
    const response = await listVendorsHandler(
      new Request(
        "http://localhost/api/v1/vendors?tier=HIGHISH&sort=score-desc&pageSize=50",
      ),
    );
    expect(response.status).toBe(200);
    expect(mockedListVendors).toHaveBeenCalledWith({
      query: undefined,
      tier: undefined,
      tag: undefined,
      externalId: undefined,
      sort: "name",
      page: 1,
      pageSize: 50,
    });
  });

  it("allows assessment-derived sorting with assessments:view", async () => {
    mockedAuth.mockResolvedValueOnce(
      auth([PERMISSIONS.VENDORS_VIEW, PERMISSIONS.ASSESSMENTS_VIEW]),
    );
    mockedListVendors.mockResolvedValueOnce({
      vendors: [],
      totalCount: 0,
      page: 1,
      pageSize: 25,
    });
    const response = await listVendorsHandler(
      new Request("http://localhost/api/v1/vendors?sort=score-desc"),
    );
    expect(response.status).toBe(200);
    expect(mockedListVendors).toHaveBeenCalledWith(
      expect.objectContaining({ sort: "score-desc" }),
    );
  });

  it("returns 429 with Retry-After when the client is rate limited", async () => {
    mockedAuth.mockRejectedValueOnce(new RateLimitedError());

    const response = await listVendorsHandler(
      new Request("http://localhost/api/v1/vendors"),
    );

    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("60");
  });
});

describe("PUT /v1/vendors/{vendorId}", () => {
  it("returns 401 when unauthenticated", async () => {
    mockedAuth.mockResolvedValueOnce(null);
    const response = await PUT(
      new Request("http://localhost/api/v1/vendors/v1", {
        method: "PUT",
        body: JSON.stringify({ name: "Updated" }),
      }),
      { params: Promise.resolve({ vendorId: "v1" }) },
    );
    expect(response.status).toBe(401);
  });

  it("returns 403 without vendors:edit", async () => {
    mockedAuth.mockResolvedValueOnce(auth([PERMISSIONS.VENDORS_VIEW]));
    const response = await PUT(
      new Request("http://localhost/api/v1/vendors/v1", {
        method: "PUT",
        body: JSON.stringify({ name: "Updated" }),
      }),
      { params: Promise.resolve({ vendorId: "v1" }) },
    );
    expect(response.status).toBe(403);
  });

  it("returns 404 when vendor not found", async () => {
    mockedAuth.mockResolvedValueOnce(auth([PERMISSIONS.VENDORS_EDIT]));
    mockedGetVendor.mockResolvedValueOnce(null);
    const response = await PUT(
      new Request("http://localhost/api/v1/vendors/v1", {
        method: "PUT",
        body: JSON.stringify({ name: "Updated" }),
      }),
      { params: Promise.resolve({ vendorId: "v1" }) },
    );
    expect(response.status).toBe(404);
  });

  it("returns 400 on invalid JSON body", async () => {
    mockedAuth.mockResolvedValueOnce(auth([PERMISSIONS.VENDORS_EDIT]));
    mockedGetVendor.mockResolvedValueOnce(mockVendor as any);
    const response = await PUT(
      new Request("http://localhost/api/v1/vendors/v1", {
        method: "PUT",
        body: "not json",
      }),
      { params: Promise.resolve({ vendorId: "v1" }) },
    );
    expect(response.status).toBe(400);
  });

  it("updates successfully and logs changed fields", async () => {
    mockedAuth.mockResolvedValueOnce(auth([PERMISSIONS.VENDORS_EDIT]));
    mockedGetVendor.mockResolvedValueOnce(mockVendor as any);
    mockedGetVendorAuditSnapshot.mockResolvedValueOnce({
      name: "TestCo",
      externalId: null,
      contactName: "Jane",
      contactEmail: "jane@testco.example",
      tier: "MEDIUM",
      website: "",
      notes: "",
      serviceDescription: "",
      dataSensitivity: "",
      contractRenewalDate: null,
      contractValue: "",
      geographicRisk: "",
      ownerId: "",
      tags: [],
    } as any);
    mockedUpdateVendor.mockResolvedValueOnce({
      ...mockVendor,
      name: "UpdatedCo",
      overallScore: 0.8,
      lastAssessedAt: new Date("2026-06-01T00:00:00.000Z"),
    } as any);
    const response = await PUT(
      new Request("http://localhost/api/v1/vendors/v1", {
        method: "PUT",
        body: JSON.stringify({ name: "UpdatedCo" }),
      }),
      { params: Promise.resolve({ vendorId: "v1" }) },
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.name).toBe("UpdatedCo");
    expect(body.overallScore).toBeNull();
    expect(body.lastAssessedAt).toBeNull();
    expect(mockedLogApiAudit).toHaveBeenCalledWith(
      expect.anything(),
      AUDIT_ACTIONS.UPDATE_VENDOR,
      "Vendor",
      "v1",
      {
        changes: ["name"],
        values: { name: { from: "TestCo", to: "UpdatedCo" } },
      },
    );
  });

  it("preserves overallScore and lastAssessedAt when the caller has assessments:view", async () => {
    mockedAuth.mockResolvedValueOnce(
      auth([PERMISSIONS.VENDORS_EDIT, PERMISSIONS.ASSESSMENTS_VIEW]),
    );
    mockedGetVendor.mockResolvedValueOnce(mockVendor as any);
    mockedUpdateVendor.mockResolvedValueOnce({
      ...mockVendor,
      name: "UpdatedCo",
      overallScore: 0.8,
      lastAssessedAt: new Date("2026-06-01T00:00:00.000Z"),
    } as any);
    const response = await PUT(
      new Request("http://localhost/api/v1/vendors/v1", {
        method: "PUT",
        body: JSON.stringify({ name: "UpdatedCo" }),
      }),
      { params: Promise.resolve({ vendorId: "v1" }) },
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.name).toBe("UpdatedCo");
    expect(body.overallScore).toBe(0.8);
    expect(body.lastAssessedAt).toBe("2026-06-01T00:00:00.000Z");
  });

  it("rejects a non-array tags value instead of silently ignoring it", async () => {
    mockedAuth.mockResolvedValueOnce(auth([PERMISSIONS.VENDORS_EDIT]));
    mockedGetVendor.mockResolvedValueOnce(mockVendor as any);
    const response = await PUT(
      new Request("http://localhost/api/v1/vendors/v1", {
        method: "PUT",
        body: JSON.stringify({ tags: "not-an-array" }),
      }),
      { params: Promise.resolve({ vendorId: "v1" }) },
    );
    expect(response.status).toBe(400);
    expect(mockedUpdateVendor).not.toHaveBeenCalled();
  });

  it("rejects a contractValue outside the stored enum", async () => {
    mockedAuth.mockResolvedValueOnce(auth([PERMISSIONS.VENDORS_EDIT]));
    mockedGetVendor.mockResolvedValueOnce(mockVendor as any);
    const response = await PUT(
      new Request("http://localhost/api/v1/vendors/v1", {
        method: "PUT",
        body: JSON.stringify({ contractValue: "DOMESTIC" }),
      }),
      { params: Promise.resolve({ vendorId: "v1" }) },
    );
    expect(response.status).toBe(400);
  });

  it("rejects an impossible contract renewal date", async () => {
    mockedAuth.mockResolvedValueOnce(auth([PERMISSIONS.VENDORS_EDIT]));
    mockedGetVendor.mockResolvedValueOnce(mockVendor as any);
    const response = await PUT(
      new Request("http://localhost/api/v1/vendors/v1", {
        method: "PUT",
        body: JSON.stringify({ contractRenewalDate: "2026-02-31" }),
      }),
      { params: Promise.resolve({ vendorId: "v1" }) },
    );
    expect(response.status).toBe(400);
  });

  it("allows partial updates to the internal vendor with a legacy contact email", async () => {
    mockedAuth.mockResolvedValueOnce(auth([PERMISSIONS.VENDORS_EDIT]));
    mockedGetVendor.mockResolvedValueOnce({
      ...mockVendor,
      name: "My Organization",
      contactEmail: "internal@local",
    } as any);
    mockedGetVendorAuditSnapshot.mockResolvedValueOnce({
      name: "My Organization",
      externalId: null,
      contactName: "Jane",
      contactEmail: "internal@local",
      tier: "MEDIUM",
      website: "",
      notes: "",
      serviceDescription: "",
      dataSensitivity: "",
      contractRenewalDate: null,
      contractValue: "",
      geographicRisk: "",
      ownerId: "",
      tags: [],
    } as any);
    mockedUpdateVendor.mockResolvedValueOnce({
      ...mockVendor,
      name: "My Organization Updated",
      contactEmail: "internal@local",
    } as any);

    const response = await PUT(
      new Request("http://localhost/api/v1/vendors/v1", {
        method: "PUT",
        body: JSON.stringify({ name: "My Organization Updated" }),
      }),
      { params: Promise.resolve({ vendorId: "v1" }) },
    );

    expect(response.status).toBe(200);
    expect(mockedUpdateVendor).toHaveBeenCalledWith(
      "v1",
      expect.objectContaining({
        name: "My Organization Updated",
        contactEmail: "internal@local",
        contactName: "Jane",
        tier: "MEDIUM",
      }),
    );
  });

  it("rejects assigning a disabled or missing owner through the API", async () => {
    vi.mocked(getAssignableUser).mockResolvedValueOnce(null);
    mockedAuth.mockResolvedValueOnce(auth([PERMISSIONS.VENDORS_EDIT]));
    mockedGetVendor.mockResolvedValueOnce(mockVendor as any);
    const response = await PUT(
      new Request("http://localhost/api/v1/vendors/v1", {
        method: "PUT",
        body: JSON.stringify({ ownerId: "disabled-owner" }),
      }),
      { params: Promise.resolve({ vendorId: "v1" }) },
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Owner not found." });
    expect(mockedUpdateVendor).not.toHaveBeenCalled();
  });

  it("preserves an unchanged existing owner without re-validating availability", async () => {
    const assignableMock = vi.mocked(getAssignableUser);
    assignableMock.mockClear();
    mockedAuth.mockResolvedValueOnce(auth([PERMISSIONS.VENDORS_EDIT]));
    mockedGetVendor.mockResolvedValueOnce({
      ...mockVendor,
      ownerId: "disabled-owner",
    } as any);
    mockedUpdateVendor.mockResolvedValueOnce({
      ...mockVendor,
      ownerId: "disabled-owner",
      name: "UpdatedCo",
    } as any);
    const response = await PUT(
      new Request("http://localhost/api/v1/vendors/v1", {
        method: "PUT",
        body: JSON.stringify({
          name: "UpdatedCo",
          ownerId: "disabled-owner",
        }),
      }),
      { params: Promise.resolve({ vendorId: "v1" }) },
    );
    expect(response.status).toBe(200);
    expect(assignableMock).not.toHaveBeenCalled();
  });

  it("passes the externalId through on update", async () => {
    mockedAuth.mockResolvedValueOnce(auth([PERMISSIONS.VENDORS_EDIT]));
    mockedGetVendor.mockResolvedValueOnce(mockVendor as any);
    mockedUpdateVendor.mockResolvedValueOnce({
      ...mockVendor,
      externalId: "ERP-V-001",
    } as any);
    const response = await PUT(
      new Request("http://localhost/api/v1/vendors/v1", {
        method: "PUT",
        body: JSON.stringify({ externalId: "ERP-V-001" }),
      }),
      { params: Promise.resolve({ vendorId: "v1" }) },
    );
    expect(response.status).toBe(200);
    expect(mockedUpdateVendor).toHaveBeenCalledWith(
      "v1",
      expect.objectContaining({ externalId: "ERP-V-001" }),
    );
  });
});

describe("DELETE /v1/vendors/{vendorId}", () => {
  it("returns 401 when unauthenticated", async () => {
    mockedAuth.mockResolvedValueOnce(null);
    const response = await DELETE(
      new Request("http://localhost/api/v1/vendors/v1", { method: "DELETE" }),
      { params: Promise.resolve({ vendorId: "v1" }) },
    );
    expect(response.status).toBe(401);
  });

  it("returns 403 without vendors:delete", async () => {
    mockedAuth.mockResolvedValueOnce(auth([PERMISSIONS.VENDORS_VIEW]));
    const response = await DELETE(
      new Request("http://localhost/api/v1/vendors/v1", { method: "DELETE" }),
      { params: Promise.resolve({ vendorId: "v1" }) },
    );
    expect(response.status).toBe(403);
  });

  it("returns 404 when vendor not found", async () => {
    mockedAuth.mockResolvedValueOnce(auth([PERMISSIONS.VENDORS_DELETE]));
    mockedGetVendor.mockResolvedValueOnce(null);
    const response = await DELETE(
      new Request("http://localhost/api/v1/vendors/v1", { method: "DELETE" }),
      { params: Promise.resolve({ vendorId: "v1" }) },
    );
    expect(response.status).toBe(404);
  });

  it("deletes successfully and returns deleted:true", async () => {
    mockedAuth.mockResolvedValueOnce(auth([PERMISSIONS.VENDORS_DELETE]));
    mockedGetVendor.mockResolvedValueOnce(mockVendor as any);
    mockedDeleteVendor.mockResolvedValueOnce(undefined);
    const response = await DELETE(
      new Request("http://localhost/api/v1/vendors/v1", { method: "DELETE" }),
      { params: Promise.resolve({ vendorId: "v1" }) },
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.deleted).toBe(true);
    expect(mockedLogApiAudit).toHaveBeenCalledWith(
      expect.anything(),
      AUDIT_ACTIONS.DELETE_VENDOR,
      "Vendor",
      "v1",
      undefined,
      "TestCo",
    );
  });
});
