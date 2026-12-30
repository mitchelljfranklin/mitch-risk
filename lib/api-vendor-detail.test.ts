/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from "vitest";

import { PERMISSIONS } from "@/lib/permissions";

const mocks = vi.hoisted(() => ({
  authenticateRequest: vi.fn(),
  getVendor: vi.fn(),
  getVendorByExternalId: vi.fn(),
  getVendorProfile: vi.fn(),
  getCustomerResponsibilityCompliance: vi.fn(),
  listAttachments: vi.fn(),
}));

vi.mock("@/lib/api-auth", () => ({
  authenticateRequest: mocks.authenticateRequest,
  authResultHasPermission: (
    auth: { permissions: string[] },
    permission: string,
  ) => auth.permissions.includes(permission),
}));
vi.mock("@/lib/db/vendors", () => ({
  getVendor: mocks.getVendor,
  getVendorByExternalId: mocks.getVendorByExternalId,
  getVendorAuditSnapshot: vi.fn(),
  updateVendor: vi.fn(),
  deleteVendor: vi.fn(),
}));
vi.mock("@/lib/db/compliance", () => ({
  getVendorProfile: mocks.getVendorProfile,
}));
vi.mock("@/lib/db/customer-responsibility", () => ({
  getCustomerResponsibilityCompliance:
    mocks.getCustomerResponsibilityCompliance,
}));
vi.mock("@/lib/db/certifications", () => ({
  listAttachments: mocks.listAttachments,
}));
vi.mock("@/lib/api-audit", () => ({ logApiAudit: vi.fn() }));

import { GET as getVendorDetail } from "@/app/api/v1/vendors/[vendorId]/route";
import { GET as getVendorByExternalId } from "@/app/api/v1/vendors/external/[externalId]/route";
import { GET as getVendorScore } from "@/app/api/v1/vendors/[vendorId]/score/route";

function auth(permissions: string[]) {
  return { userId: "u1", roleId: "r1", permissions, method: "session" };
}

function vendorFixture() {
  return {
    id: "v1",
    name: "Acme",
    externalId: "ERP-1",
    contactName: "Dana",
    contactEmail: "dana@example.test",
    tier: "HIGH",
    website: "https://acme.example",
    notes: "Notes",
    serviceDescription: "Cloud hosting",
    dataSensitivity: "CONFIDENTIAL",
    contractRenewalDate: new Date("2026-12-31T00:00:00Z"),
    contractValue: "HIGH",
    geographicRisk: "MEDIUM",
    tags: ["cloud"],
    ownerId: "owner-1",
    owner: { id: "owner-1", name: "Owner" },
    overallScore: 0.8,
    lastAssessedAt: new Date("2026-06-01T00:00:00Z"),
    assessments: [
      {
        id: "a1",
        title: "Annual review",
        status: "COMPLETED",
        score: 0.8,
        template: { name: "Core", version: 2 },
      },
      {
        id: "a2",
        title: "Refresh",
        status: "DRAFT",
        score: null,
        template: null,
      },
    ],
    _count: { assessments: 2 },
  };
}

function profileFixture() {
  return {
    overallScore: 0.8,
    lastAssessedAt: new Date("2026-06-01T00:00:00Z"),
    history: [
      {
        id: "a1",
        title: "Annual review",
        submittedAt: new Date("2026-06-01T00:00:00Z"),
        score: 0.8,
      },
    ],
    trend: "stable",
    domainBreakdown: [
      {
        domain: "Access",
        frameworkId: "f1",
        frameworkName: "ISO 27001",
        complianceRatio: 0.85,
        controlCount: 10,
      },
    ],
    frameworkCompliance: [],
  };
}

describe("GET /v1/vendors/{vendorId} and external lookup", () => {
  beforeEach(() => {
    mocks.authenticateRequest.mockReset();
    mocks.getVendor.mockReset();
    mocks.getVendorByExternalId.mockReset();
    mocks.getVendorProfile.mockReset();
    mocks.getCustomerResponsibilityCompliance.mockReset();
    mocks.listAttachments.mockReset();
    mocks.getVendorProfile.mockResolvedValue(profileFixture() as any);
    mocks.getCustomerResponsibilityCompliance.mockResolvedValue({
      total: 0,
      completed: 0,
      effectiveCompleted: 0,
      inProgress: 0,
      pending: 0,
      notApplicable: 0,
      percent: 0,
    } as any);
    mocks.listAttachments.mockResolvedValue([
      {
        id: "att1",
        entityType: "Vendor",
        entityId: "v1",
        fileName: "contract.pdf",
        displayName: "Contract",
        storageKey: "mitch-risk/attachments/secret.pdf",
        mimeType: "application/pdf",
        sizeBytes: 42,
        createdAt: new Date("2026-05-01T00:00:00Z"),
      },
    ] as any);
  });

  it("includes vendor profile fields and omits assessment data without assessments:view", async () => {
    mocks.authenticateRequest.mockResolvedValueOnce(
      auth([PERMISSIONS.VENDORS_VIEW]),
    );
    mocks.getVendor.mockResolvedValueOnce(vendorFixture() as any);
    const response = await getVendorDetail(
      new Request("http://localhost/api/v1/vendors/v1"),
      { params: Promise.resolve({ vendorId: "v1" }) },
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({
      id: "v1",
      serviceDescription: "Cloud hosting",
      dataSensitivity: "CONFIDENTIAL",
      contractRenewalDate: "2026-12-31T00:00:00.000Z",
      ownerId: "owner-1",
      owner: { id: "owner-1", name: "Owner" },
      overallScore: null,
      lastAssessedAt: null,
      assessments: [],
      history: [],
    });
    expect(body.domainBreakdown).toEqual([]);
    expect(body.attachments).toEqual([
      {
        id: "att1",
        fileName: "contract.pdf",
        displayName: "Contract",
        mimeType: "application/pdf",
        sizeBytes: 42,
        createdAt: "2026-05-01T00:00:00.000Z",
      },
    ]);
    expect(JSON.stringify(body)).not.toContain("secret.pdf");
  });

  it("includes assessments and history with assessments:view", async () => {
    mocks.authenticateRequest.mockResolvedValueOnce(
      auth([PERMISSIONS.VENDORS_VIEW, PERMISSIONS.ASSESSMENTS_VIEW]),
    );
    mocks.getVendor.mockResolvedValueOnce(vendorFixture() as any);
    const response = await getVendorDetail(
      new Request("http://localhost/api/v1/vendors/v1"),
      { params: Promise.resolve({ vendorId: "v1" }) },
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.overallScore).toBe(0.8);
    expect(body.lastAssessedAt).toBe("2026-06-01T00:00:00.000Z");
    expect(body.assessments).toHaveLength(2);
    expect(body.history).toHaveLength(1);
    expect(body.domainBreakdown).toHaveLength(1);
  });

  it("applies the same scoping to external ID lookup", async () => {
    mocks.authenticateRequest.mockResolvedValueOnce(
      auth([PERMISSIONS.VENDORS_VIEW]),
    );
    mocks.getVendorByExternalId.mockResolvedValueOnce(vendorFixture() as any);
    const response = await getVendorByExternalId(
      new Request("http://localhost/api/v1/vendors/external/ERP-1"),
      { params: Promise.resolve({ externalId: "ERP-1" }) },
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.assessments).toEqual([]);
    expect(body.history).toEqual([]);
  });
});

describe("GET /v1/vendors/{vendorId}/score", () => {
  beforeEach(() => {
    mocks.authenticateRequest.mockReset();
    mocks.getVendor.mockReset();
    mocks.getVendorProfile.mockReset();
    mocks.getVendorProfile.mockResolvedValue(profileFixture() as any);
  });

  it("omits assessment-derived score fields without assessments:view", async () => {
    mocks.authenticateRequest.mockResolvedValueOnce(
      auth([PERMISSIONS.VENDORS_VIEW]),
    );
    mocks.getVendor.mockResolvedValueOnce(vendorFixture() as any);
    const response = await getVendorScore(
      new Request("http://localhost/api/v1/vendors/v1/score"),
      { params: Promise.resolve({ vendorId: "v1" }) },
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({
      id: "v1",
      overallScore: null,
      lastAssessedAt: null,
    });
    expect(body).not.toHaveProperty("assessmentCount");
    expect(body).not.toHaveProperty("latestScore");
    expect(body.domainBreakdown).toEqual([]);
  });

  it("includes total assessment count and latest score with assessments:view", async () => {
    mocks.authenticateRequest.mockResolvedValueOnce(
      auth([PERMISSIONS.VENDORS_VIEW, PERMISSIONS.ASSESSMENTS_VIEW]),
    );
    mocks.getVendor.mockResolvedValueOnce(vendorFixture() as any);
    const response = await getVendorScore(
      new Request("http://localhost/api/v1/vendors/v1/score"),
      { params: Promise.resolve({ vendorId: "v1" }) },
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.overallScore).toBe(0.8);
    expect(body.lastAssessedAt).toBe("2026-06-01T00:00:00.000Z");
    expect(body.assessmentCount).toBe(2);
    expect(body.latestScore).toBe(0.8);
    expect(body.domainBreakdown).toHaveLength(1);
  });
});
