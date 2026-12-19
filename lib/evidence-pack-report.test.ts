import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  translate: Object.assign(
    (key: string, values?: Record<string, string | number>) =>
      values ? `${key}:${Object.keys(values).join(",")}` : key,
    { has: () => false },
  ),
  getAssessment: vi.fn(),
  getOrganizationSettings: vi.fn(),
  getScoringSettings: vi.fn(),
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

vi.mock("@/lib/db/assessments", () => ({
  getAssessment: mocks.getAssessment,
}));
vi.mock("@/lib/settings", () => ({
  getOrganizationSettings: mocks.getOrganizationSettings,
  getScoringSettings: mocks.getScoringSettings,
}));

import { generateEvidencePackPdf } from "@/lib/evidence-pack-report";

function assessmentFixture(overrides: Record<string, unknown> = {}) {
  return {
    id: "a1",
    title: "Annual review",
    status: "SUBMITTED",
    score: 0.75,
    dueDate: null,
    submittedAt: new Date("2026-01-02T00:00:00Z"),
    completedAt: null,
    vendor: {
      name: "Vendor One",
      contactEmail: "vendor@example.test",
      tier: "HIGH",
    },
    template: { name: "Template", version: 1 },
    reviewer: { name: "Reviewer" },
    questions: [],
    responses: [],
    evidence: [],
    findings: [],
    comments: [],
    ...overrides,
  };
}

describe("generateEvidencePackPdf", () => {
  beforeEach(() => {
    mocks.getAssessment.mockReset();
    mocks.getOrganizationSettings.mockReset();
    mocks.getScoringSettings.mockReset();
    mocks.getOrganizationSettings.mockResolvedValue({
      name: "Acme",
      supportEmail: "",
      defaultLocale: "en",
    });
    mocks.getScoringSettings.mockResolvedValue({
      ragThresholds: { green: 0.85, amber: 0.6 },
      riskWeights: { CRITICAL: 10, HIGH: 6, MEDIUM: 3, LOW: 1 },
    });
  });

  it("generates a PDF for submitted assessments", async () => {
    mocks.getAssessment.mockResolvedValue(assessmentFixture());
    const buffer = await generateEvidencePackPdf("a1");
    expect(buffer?.subarray(0, 4).toString()).toBe("%PDF");
  });

  it("rejects draft or in-progress assessments and unknown IDs", async () => {
    mocks.getAssessment.mockResolvedValueOnce(
      assessmentFixture({ status: "DRAFT" }),
    );
    expect(await generateEvidencePackPdf("a1")).toBeNull();

    mocks.getAssessment.mockResolvedValueOnce(null);
    expect(await generateEvidencePackPdf("missing")).toBeNull();
  });
});
