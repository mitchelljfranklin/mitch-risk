import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  captured: { props: null as null | { data?: Record<string, unknown> } },
  getVendor: vi.fn(),
  getFramework: vi.fn(),
  getVendorHeatmap: vi.fn(),
  getVendorDomainRadar: vi.fn(),
  getVendorFrameworkSummaries: vi.fn(),
  getOrganizationSettings: vi.fn(),
  getScoringSettings: vi.fn(),
  translate: Object.assign(
    (key: string, values?: Record<string, string | number>) =>
      values ? `${key}:${Object.keys(values).join(",")}` : key,
    { has: () => false },
  ),
}));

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
  getVendor: mocks.getVendor,
}));
vi.mock("@/lib/db/frameworks", () => ({
  getFramework: mocks.getFramework,
}));
vi.mock("@/lib/db/compliance", () => ({
  getVendorHeatmap: mocks.getVendorHeatmap,
  getVendorDomainRadar: mocks.getVendorDomainRadar,
  getVendorFrameworkSummaries: mocks.getVendorFrameworkSummaries,
}));
vi.mock("@/lib/settings", () => ({
  getOrganizationSettings: mocks.getOrganizationSettings,
  getScoringSettings: mocks.getScoringSettings,
}));

import { generateFrameworkReportPdf } from "@/lib/framework-report";

describe("generateFrameworkReportPdf", () => {
  beforeEach(() => {
    mocks.captured.props = null;
    mocks.getVendor.mockReset();
    mocks.getFramework.mockReset();
    mocks.getVendorHeatmap.mockReset();
    mocks.getVendorDomainRadar.mockReset();
    mocks.getVendorFrameworkSummaries.mockReset();
    mocks.getOrganizationSettings.mockReset();
    mocks.getScoringSettings.mockReset();

    mocks.getVendor.mockResolvedValue({
      id: "v1",
      name: "Vendor One",
      contactEmail: "vendor@example.test",
      tier: "HIGH",
      overallScore: 0.42,
    });
    mocks.getFramework.mockResolvedValue({
      id: "f1",
      name: "SOC 2",
      version: "2017 TSC (rev. 2022)",
    });
    mocks.getVendorHeatmap.mockResolvedValue([
      {
        id: "c1",
        code: "CC1.1",
        title: "Control one",
        domain: "CC1",
        complianceRatio: 0.8,
        rag: "amber",
      },
    ]);
    mocks.getVendorDomainRadar.mockResolvedValue({
      domains: [
        {
          domain: "CC1",
          current: 80,
          currentRatio: 0.8,
          controlCount: 3,
          previous: 60,
        },
      ],
      hasPrevious: true,
      assessment: {
        id: "a1",
        title: "SOC 2 assessment",
        date: new Date("2026-01-02T00:00:00Z"),
      },
    });
    mocks.getVendorFrameworkSummaries.mockResolvedValue([
      {
        frameworkId: "f1",
        frameworkName: "SOC 2",
        frameworkVersion: "2017 TSC (rev. 2022)",
        ratio: 0.8,
        assessedControlCount: 1,
        totalControlCount: 3,
        gapCount: 0,
        domains: [
          {
            domain: "CC1",
            current: 80,
            currentRatio: 0.8,
            controlCount: 3,
            previous: 60,
          },
        ],
        assessment: {
          id: "a1",
          title: "SOC 2 assessment",
          date: new Date("2026-01-02T00:00:00Z"),
        },
      },
    ]);
    mocks.getOrganizationSettings.mockResolvedValue({ name: "Acme" });
    mocks.getScoringSettings.mockResolvedValue({
      ragThresholds: { green: 0.85, amber: 0.6 },
      riskWeights: { CRITICAL: 10, HIGH: 6, MEDIUM: 3, LOW: 1 },
    });
  });

  it("uses framework-specific compliance and the framework's latest assessment", async () => {
    const buffer = await generateFrameworkReportPdf("v1", "f1");
    expect(buffer?.subarray(0, 4).toString()).toBe("%PDF");

    const data = mocks.captured.props?.data as {
      frameworkRatio: number | null;
      totalControlCount: number;
      assessedControlCount: number;
      latestAssessmentTitle: string | null;
      latestAssessmentDate: Date | null;
      domains: { domain: string; controlCount: number }[];
    };
    expect(data.frameworkRatio).toBe(0.8);
    expect(data.totalControlCount).toBe(3);
    expect(data.assessedControlCount).toBe(1);
    expect(data.latestAssessmentTitle).toBe("SOC 2 assessment");
    expect(data.latestAssessmentDate).toEqual(new Date("2026-01-02T00:00:00Z"));
    expect(data.domains[0]?.controlCount).toBe(3);
  });

  it("returns null for unknown vendor or framework", async () => {
    mocks.getVendor.mockResolvedValueOnce(null);
    expect(await generateFrameworkReportPdf("missing", "f1")).toBeNull();
    mocks.getFramework.mockResolvedValueOnce(null);
    expect(await generateFrameworkReportPdf("v1", "missing")).toBeNull();
  });
});
