import { beforeEach, describe, expect, it, vi } from "vitest";

import { PERMISSIONS } from "@/lib/permissions";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/api-auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api-auth")>();
  return { ...actual, authenticateRequest: vi.fn() };
});

const mocks = vi.hoisted(() => ({
  getVendorForExport: vi.fn(),
  getVendorProfile: vi.fn(),
  listAllFindingsForReport: vi.fn(),
  getScoringSettings: vi.fn(),
}));

vi.mock("@/lib/db/vendors", () => ({
  getVendorForExport: mocks.getVendorForExport,
}));
vi.mock("@/lib/db/compliance", () => ({
  getVendorProfile: mocks.getVendorProfile,
}));
vi.mock("@/lib/db/findings", () => ({
  listAllFindingsForReport: mocks.listAllFindingsForReport,
}));
vi.mock("@/lib/settings", () => ({
  getScoringSettings: mocks.getScoringSettings,
}));

import { type AuthResult, authenticateRequest } from "@/lib/api-auth";
import { GET } from "@/app/api/v1/vendors/[vendorId]/export/route";

const mockedAuth = vi.mocked(authenticateRequest);

function auth(permissions: string[]): AuthResult {
  return { userId: "user-1", roleId: "role-1", permissions, method: "session" };
}

function vendorFixture() {
  return {
    id: "v1",
    name: "Acme Cloud",
    externalId: null,
    contactName: "Dana",
    contactEmail: "dana@example.test",
    tier: "HIGH",
    website: null,
    notes: null,
    serviceDescription: null,
    dataSensitivity: "CONFIDENTIAL",
    contractRenewalDate: null,
    contractValue: "MEDIUM",
    geographicRisk: "LOW",
    overallScore: 0.8,
    lastAssessedAt: new Date("2026-05-01T00:00:00Z"),
    tags: [],
    owner: null,
    certifications: [],
    assessments: [
      {
        title: "Annual review",
        status: "COMPLETED",
        score: 0.8,
        submittedAt: new Date("2026-05-01T00:00:00Z"),
        dueDate: new Date("2026-05-01T00:00:00Z"),
        recurrence: "NONE",
        nextRunAt: null,
        template: null,
      },
    ],
    responsibilityActions: [],
  };
}

function request() {
  return new Request("http://localhost/api/v1/vendors/v1/export");
}

describe("GET /v1/vendors/{vendorId}/export", () => {
  beforeEach(() => {
    mockedAuth.mockReset();
    mocks.getVendorForExport.mockReset();
    mocks.getVendorProfile.mockReset();
    mocks.listAllFindingsForReport.mockReset();
    mocks.getScoringSettings.mockReset();
    mocks.getScoringSettings.mockResolvedValue({
      ragThresholds: { green: 0.85, amber: 0.6 },
    });
    mocks.getVendorProfile.mockResolvedValue({
      trend: "stable",
      frameworkCompliance: [],
    });
    mocks.listAllFindingsForReport.mockResolvedValue([]);
  });

  it("returns 401 when unauthenticated", async () => {
    mockedAuth.mockResolvedValueOnce(null);
    const response = await GET(request(), {
      params: Promise.resolve({ vendorId: "v1" }),
    });
    expect(response.status).toBe(401);
  });

  it("returns 403 without vendors:view", async () => {
    mockedAuth.mockResolvedValueOnce(auth([PERMISSIONS.ASSESSMENTS_VIEW]));
    const response = await GET(request(), {
      params: Promise.resolve({ vendorId: "v1" }),
    });
    expect(response.status).toBe(403);
  });

  it("returns 404 when the vendor does not exist without loading related data", async () => {
    mockedAuth.mockResolvedValueOnce(auth([PERMISSIONS.VENDORS_VIEW]));
    mocks.getVendorForExport.mockResolvedValueOnce(null);
    const response = await GET(request(), {
      params: Promise.resolve({ vendorId: "missing" }),
    });
    expect(response.status).toBe(404);
    expect(mocks.getVendorProfile).not.toHaveBeenCalled();
    expect(mocks.listAllFindingsForReport).not.toHaveBeenCalled();
  });

  it("omits assessment and finding sections without assessments:view", async () => {
    mockedAuth.mockResolvedValueOnce(auth([PERMISSIONS.VENDORS_VIEW]));
    mocks.getVendorForExport.mockResolvedValueOnce(vendorFixture());
    const response = await GET(request(), {
      params: Promise.resolve({ vendorId: "v1" }),
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/csv");
    expect(response.headers.get("content-disposition")).toBe(
      "attachment; filename=\"Acme-Cloud.csv\"; filename*=UTF-8''Acme-Cloud.csv",
    );
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect(Array.from(bytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    const body = new TextDecoder().decode(bytes.slice(3));
    expect(body).toContain('Vendor:,"Acme Cloud"');
    expect(body).not.toContain("Assessments\n");
    expect(body).not.toContain("Framework Coverage\n");
    expect(body).not.toContain("Findings\n");
    expect(body).not.toContain("Open findings:,");
    expect(body).not.toContain("Overall Score:,");
    expect(body).not.toContain("Residual band:,");
    expect(body).not.toContain("Last assessed:,");
    expect(body).not.toContain("Trend:,");
    expect(body).not.toContain("Next review:,");
    expect(body).toContain("Certifications\n");
    expect(body).toContain("Customer Responsibility\n");
    expect(mocks.getVendorProfile).not.toHaveBeenCalled();
    expect(mocks.listAllFindingsForReport).not.toHaveBeenCalled();
  });

  it("includes assessment sections and honours configured thresholds", async () => {
    mockedAuth.mockResolvedValueOnce(
      auth([PERMISSIONS.VENDORS_VIEW, PERMISSIONS.ASSESSMENTS_VIEW]),
    );
    mocks.getVendorForExport.mockResolvedValueOnce(vendorFixture());
    mocks.getScoringSettings.mockResolvedValueOnce({
      ragThresholds: { green: 0.8, amber: 0.7 },
    });
    const response = await GET(request(), {
      params: Promise.resolve({ vendorId: "v1" }),
    });
    expect(response.status).toBe(200);
    const body = await response.text();
    expect(body).toContain('Residual band:,"Green"');
    expect(body).toContain("Assessments\n");
    expect(body).toContain("Framework Coverage\n");
    expect(body).toContain("Findings\n");
    expect(mocks.getVendorProfile).toHaveBeenCalledWith("v1");
    expect(mocks.listAllFindingsForReport).toHaveBeenCalledWith({
      vendorId: "v1",
    });
  });
});
