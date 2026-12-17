import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  translate: Object.assign(
    (key: string, values?: Record<string, string | number>) =>
      values ? `${key}:${Object.keys(values).join(",")}` : key,
    { has: () => false },
  ),
  getVendorReportBase: vi.fn(),
  listVendorCertifications: vi.fn(),
  getOrganizationSettings: vi.fn(),
  getScoringSettings: vi.fn(),
  getVendorProfile: vi.fn(),
  listAllFindingsForReport: vi.fn(),
}));

vi.mock("@/lib/pdf/runtime", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/pdf/runtime")>();
  return {
    ...actual,
    createPdfRuntime: vi.fn(async () => ({
      translations: mocks.translate,
      dateFormatter: { dateTime: () => "01 Jan 2026" },
      fontFamily: "Helvetica",
      direction: "ltr",
      formatDate: () => "01 Jan 2026",
    })),
  };
});

vi.mock("@/lib/db/vendors", () => ({
  getVendorReportBase: mocks.getVendorReportBase,
}));
vi.mock("@/lib/db/certifications", () => ({
  listVendorCertifications: mocks.listVendorCertifications,
}));
vi.mock("@/lib/settings", () => ({
  getOrganizationSettings: mocks.getOrganizationSettings,
  getScoringSettings: mocks.getScoringSettings,
}));
vi.mock("@/lib/db/compliance", () => ({
  getVendorProfile: mocks.getVendorProfile,
}));
vi.mock("@/lib/db/findings", () => ({
  listAllFindingsForReport: mocks.listAllFindingsForReport,
}));

import { generateVendorReportPdf } from "@/lib/vendor-report";

function vendorFixture() {
  return {
    id: "v1",
    name: "Vendor One",
    externalId: null,
    contactName: "Contact",
    contactEmail: "contact@example.test",
    tier: "HIGH",
    overallScore: 0.8,
    lastAssessedAt: new Date("2026-01-02T00:00:00Z"),
    website: null,
    notes: "Long notes",
    serviceDescription: null,
    dataSensitivity: "CONFIDENTIAL",
    contractRenewalDate: null,
    contractValue: "MEDIUM",
    geographicRisk: "LOW",
    tags: ["saas"],
    owner: { id: "u1", name: "Owner" },
    _count: { assessments: 1 },
  };
}

describe("generateVendorReportPdf", () => {
  beforeEach(() => {
    mocks.getVendorReportBase.mockReset();
    mocks.listVendorCertifications.mockReset();
    mocks.getOrganizationSettings.mockReset();
    mocks.getScoringSettings.mockReset();
    mocks.getVendorProfile.mockReset();
    mocks.listAllFindingsForReport.mockReset();

    mocks.getVendorReportBase.mockResolvedValue(vendorFixture());
    mocks.listVendorCertifications.mockResolvedValue([]);
    mocks.getOrganizationSettings.mockResolvedValue({
      name: "Acme",
      supportEmail: "",
      defaultLocale: "en",
    });
    mocks.getScoringSettings.mockResolvedValue({
      ragThresholds: { green: 0.85, amber: 0.6 },
      riskWeights: { CRITICAL: 10, HIGH: 6, MEDIUM: 3, LOW: 1 },
    });
    mocks.getVendorProfile.mockResolvedValue({
      overallScore: 0.8,
      lastAssessedAt: new Date("2026-01-02T00:00:00Z"),
      history: [
        {
          id: "a1",
          title: "Assessment one",
          submittedAt: new Date("2026-01-02T00:00:00Z"),
          score: 0.8,
        },
      ],
      trend: "up",
      domainBreakdown: [],
      frameworkCompliance: [],
    });
    mocks.listAllFindingsForReport.mockResolvedValue([]);
  });

  it("omits assessment queries and sections when restricted", async () => {
    const buffer = await generateVendorReportPdf("v1", {
      includeAssessmentData: false,
    });
    expect(buffer?.subarray(0, 4).toString()).toBe("%PDF");
    expect(mocks.getVendorProfile).not.toHaveBeenCalled();
    expect(mocks.listAllFindingsForReport).not.toHaveBeenCalled();
    expect(mocks.listVendorCertifications).toHaveBeenCalledWith("v1");
  });

  it("includes assessment data when permitted", async () => {
    const buffer = await generateVendorReportPdf("v1", {
      includeAssessmentData: true,
    });
    expect(buffer?.subarray(0, 4).toString()).toBe("%PDF");
    expect(mocks.getVendorProfile).toHaveBeenCalledWith("v1");
    expect(mocks.listAllFindingsForReport).toHaveBeenCalledWith({
      vendorId: "v1",
    });
  });

  it("returns null for an unknown vendor", async () => {
    mocks.getVendorReportBase.mockResolvedValueOnce(null);
    expect(
      await generateVendorReportPdf("missing", { includeAssessmentData: true }),
    ).toBeNull();
  });
});
