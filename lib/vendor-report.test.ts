import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const translateCalls: string[] = [];
  return {
    captured: { props: null as null | { data?: Record<string, unknown> } },
    translateCalls,
    translate: Object.assign(
      (key: string, values?: Record<string, string | number>) => {
        translateCalls.push(key);
        return values ? `${key}:${Object.keys(values).join(",")}` : key;
      },
      { has: () => false },
    ),
    getVendorReportBase: vi.fn(),
    getVendorReportAssessments: vi.fn(),
    listVendorCertifications: vi.fn(),
    getOrganizationSettings: vi.fn(),
    getScoringSettings: vi.fn(),
    getVendorProfile: vi.fn(),
    getVendorFrameworkSummaries: vi.fn(),
    listAllFrameworks: vi.fn(),
    listAllFindingsForReport: vi.fn(),
    getCustomerResponsibilityCompliance: vi.fn(),
    listActionsByVendor: vi.fn(),
  };
});

vi.mock("@react-pdf/renderer", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@react-pdf/renderer")>();
  return {
    ...actual,
    renderToBuffer: vi.fn(
      async (element: { props?: Record<string, unknown> }) => {
        mocks.captured.props = element.props as {
          data?: Record<string, unknown>;
        };
        return actual.renderToBuffer(
          element as unknown as Parameters<typeof actual.renderToBuffer>[0],
        );
      },
    ),
  };
});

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
  getVendorReportAssessments: mocks.getVendorReportAssessments,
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
  getVendorFrameworkSummaries: mocks.getVendorFrameworkSummaries,
}));
vi.mock("@/lib/db/frameworks", () => ({
  listAllFrameworks: mocks.listAllFrameworks,
}));
vi.mock("@/lib/db/findings", () => ({
  listAllFindingsForReport: mocks.listAllFindingsForReport,
}));
vi.mock("@/lib/db/customer-responsibility", () => ({
  getCustomerResponsibilityCompliance:
    mocks.getCustomerResponsibilityCompliance,
  listActionsByVendor: mocks.listActionsByVendor,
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
    mocks.captured.props = null;
    mocks.translateCalls.length = 0;
    mocks.getVendorReportBase.mockReset();
    mocks.getVendorReportAssessments.mockReset();
    mocks.listVendorCertifications.mockReset();
    mocks.getOrganizationSettings.mockReset();
    mocks.getScoringSettings.mockReset();
    mocks.getVendorProfile.mockReset();
    mocks.getVendorFrameworkSummaries.mockReset();
    mocks.listAllFrameworks.mockReset();
    mocks.listAllFindingsForReport.mockReset();
    mocks.getCustomerResponsibilityCompliance.mockReset();
    mocks.listActionsByVendor.mockReset();

    mocks.getVendorReportBase.mockResolvedValue(vendorFixture());
    mocks.getVendorReportAssessments.mockResolvedValue([
      {
        id: "a1",
        title: "Assessment one",
        status: "COMPLETED",
        score: 0.8,
        submittedAt: new Date("2026-01-02T00:00:00Z"),
        dueDate: new Date("2026-01-10T00:00:00Z"),
        recurrence: "NONE",
        nextRunAt: null,
        template: { name: "Template", version: 1 },
      },
    ]);
    mocks.listVendorCertifications.mockResolvedValue([]);
    mocks.listAllFrameworks.mockResolvedValue([
      { id: "f1", name: "ISO 27001", version: "2022" },
    ]);
    mocks.getVendorFrameworkSummaries.mockResolvedValue([]);
    mocks.getCustomerResponsibilityCompliance.mockResolvedValue(null);
    mocks.listActionsByVendor.mockResolvedValue([]);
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
    expect(mocks.getVendorReportAssessments).not.toHaveBeenCalled();
    expect(mocks.listAllFindingsForReport).not.toHaveBeenCalled();
    expect(mocks.listVendorCertifications).toHaveBeenCalledWith("v1");

    const data = mocks.captured.props?.data as {
      overallScore: number | null;
      lastAssessedAt: Date | null;
      includeAssessmentData: boolean;
      assessmentCount: number | null;
      openFindings: number | null;
      assessments: unknown[];
      findings: unknown[];
    };
    expect(data.includeAssessmentData).toBe(false);
    expect(data.overallScore).toBeNull();
    expect(data.lastAssessedAt).toBeNull();
    expect(data.assessmentCount).toBeNull();
    expect(data.openFindings).toBeNull();
    expect(data.assessments).toEqual([]);
    expect(data.findings).toEqual([]);
    expect(mocks.translateCalls).not.toContain("vendorReport.overallScore");
    expect(mocks.translateCalls).not.toContain("portfolio.lastAssessed");
    expect(mocks.translateCalls).not.toContain("vendorReport.riskSummary");
    expect(mocks.translateCalls).not.toContain(
      "vendorReport.assessmentHistory",
    );
    expect(mocks.translateCalls).toContain("vendorReport.restrictedNote");
  });

  it("includes assessment data when permitted", async () => {
    const buffer = await generateVendorReportPdf("v1", {
      includeAssessmentData: true,
    });
    expect(buffer?.subarray(0, 4).toString()).toBe("%PDF");
    expect(mocks.getVendorProfile).toHaveBeenCalledWith("v1");
    expect(mocks.getVendorReportAssessments).toHaveBeenCalledWith("v1");
    expect(mocks.listAllFindingsForReport).toHaveBeenCalledWith({
      vendorId: "v1",
    });
  });

  it("maps current vendor, responsibility and assessment data into the report", async () => {
    mocks.getVendorReportAssessments.mockResolvedValue([
      {
        id: "a2",
        title: "Draft assessment",
        status: "DRAFT",
        score: null,
        submittedAt: null,
        dueDate: null,
        recurrence: "NONE",
        nextRunAt: null,
        template: null,
      },
      {
        id: "a1",
        title: "Assessment one",
        status: "COMPLETED",
        score: 0.8,
        submittedAt: new Date("2026-01-02T00:00:00Z"),
        dueDate: new Date("2026-01-10T00:00:00Z"),
        recurrence: "ANNUAL",
        nextRunAt: new Date("2027-01-10T00:00:00Z"),
        template: { name: "Template", version: 1 },
      },
    ]);
    mocks.getVendorFrameworkSummaries.mockResolvedValue([
      {
        frameworkName: "SOC 2",
        frameworkVersion: "2017 TSC (rev. 2022)",
        ratio: 0.75,
        assessedControlCount: 2,
        totalControlCount: 4,
        domains: [{ domain: "CC6", currentRatio: 0.75, controlCount: 4 }],
      },
      {
        frameworkName: "ISO 27001",
        frameworkVersion: "2022",
        ratio: null,
        assessedControlCount: 0,
        totalControlCount: 0,
        domains: [],
      },
    ]);
    mocks.getCustomerResponsibilityCompliance.mockResolvedValue({
      total: 2,
      completed: 1,
      effectiveCompleted: 2,
      inProgress: 0,
      pending: 0,
      notApplicable: 1,
      percent: 100,
    });
    mocks.listActionsByVendor.mockResolvedValue([
      {
        id: "r1",
        controlCode: "CC6.1",
        controlTitle: "Access controls",
        frameworkName: "SOC 2",
        status: "COMPLETED",
        assignedToName: "Alex",
        notes: "Reviewed",
        completedAt: new Date("2026-02-01T00:00:00Z"),
      },
    ]);

    await generateVendorReportPdf("v1", { includeAssessmentData: true });
    const data = mocks.captured.props?.data as {
      assessmentCount: number;
      assessments: { id: string; status: string }[];
      frameworkCompliance: {
        ratio: number | null;
        domains: { controlCount: number }[];
      }[];
      responsibilityActions: { id: string }[];
      responsibilityCompliance: { total: number; percent: number } | null;
      inherentRiskLevel: string;
      nextReviewDate: Date | null;
    };

    expect(data.assessmentCount).toBe(2);
    expect(data.assessments.map((assessment) => assessment.id)).toEqual([
      "a2",
      "a1",
    ]);
    expect(data.frameworkCompliance).toHaveLength(2);
    expect(data.frameworkCompliance[0]?.ratio).toBe(0.75);
    expect(data.frameworkCompliance[0]?.domains[0]?.controlCount).toBe(4);
    expect(data.frameworkCompliance[1]?.ratio).toBeNull();
    expect(data.frameworkCompliance[1]?.domains).toEqual([]);
    expect(data.responsibilityActions).toHaveLength(1);
    expect(data.responsibilityCompliance?.percent).toBe(100);
    expect(data.inherentRiskLevel).toBe("HIGH");
    expect(data.nextReviewDate).toEqual(new Date("2027-01-10T00:00:00Z"));
  });

  it("returns null for an unknown vendor", async () => {
    mocks.getVendorReportBase.mockResolvedValueOnce(null);
    expect(
      await generateVendorReportPdf("missing", { includeAssessmentData: true }),
    ).toBeNull();
  });
});
