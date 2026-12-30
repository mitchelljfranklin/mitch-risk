import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  captured: { props: null as null | { data?: Record<string, unknown> } },
  getAssessment: vi.fn(),
  getOrganizationSettings: vi.fn(),
  getScoringSettings: vi.fn(),
  getCustomerResponsibilityCompliance: vi.fn(),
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

vi.mock("@/lib/db/assessments", () => ({
  getAssessment: mocks.getAssessment,
}));
vi.mock("@/lib/settings", () => ({
  getOrganizationSettings: mocks.getOrganizationSettings,
  getScoringSettings: mocks.getScoringSettings,
}));
vi.mock("@/lib/db/customer-responsibility", () => ({
  getCustomerResponsibilityCompliance:
    mocks.getCustomerResponsibilityCompliance,
}));

import { generateAssessmentPdf } from "@/lib/pdf-report";

function assessmentFixture(overrides: Record<string, unknown> = {}) {
  return {
    id: "a1",
    title: "Annual review",
    status: "SUBMITTED",
    score: 0.75,
    dueDate: null,
    submittedAt: new Date("2026-01-02T00:00:00Z"),
    completedAt: new Date("2026-01-05T00:00:00Z"),
    vendorId: "v1",
    vendor: {
      name: "Vendor One",
      contactEmail: "vendor@example.test",
      tier: "HIGH",
    },
    template: { name: "Template", version: 2 },
    reviewer: { name: "Reviewer" },
    questions: [
      {
        id: "q1",
        sectionTitle: "Access",
        text: "Which clouds?",
        type: "MULTI_SELECT",
        riskWeight: "CRITICAL",
        required: true,
      },
    ],
    responses: [
      {
        assessmentQuestionId: "q1",
        value: ["AWS", "GCP"],
        isNotApplicable: false,
        isCompliant: true,
        weightedScore: 7,
        maxScore: 7,
      },
    ],
    findings: [
      {
        id: "f1",
        title: "Missing MFA",
        description: "Details",
        severity: "HIGH",
        status: "REMEDIATED",
        controlCodes: ["A.8.5"],
        resolutionNote: "Enabled MFA",
        resolvedAt: new Date("2026-01-04T00:00:00Z"),
        resolvedBy: { name: "Alex" },
      },
    ],
    ...overrides,
  };
}

describe("generateAssessmentPdf", () => {
  beforeEach(() => {
    mocks.captured.props = null;
    mocks.getAssessment.mockReset();
    mocks.getOrganizationSettings.mockReset();
    mocks.getScoringSettings.mockReset();
    mocks.getCustomerResponsibilityCompliance.mockReset();

    mocks.getAssessment.mockResolvedValue(assessmentFixture());
    mocks.getOrganizationSettings.mockResolvedValue({ name: "Acme" });
    mocks.getScoringSettings.mockResolvedValue({
      ragThresholds: { green: 0.85, amber: 0.6 },
      riskWeights: { CRITICAL: 10, HIGH: 6, MEDIUM: 3, LOW: 1 },
    });
    mocks.getCustomerResponsibilityCompliance.mockResolvedValue({
      total: 2,
      completed: 1,
      effectiveCompleted: 2,
      inProgress: 0,
      pending: 0,
      notApplicable: 1,
      percent: 100,
    });
  });

  it("rejects draft, sent and in-progress assessments and unknown IDs", async () => {
    for (const status of ["DRAFT", "SENT", "IN_PROGRESS"]) {
      mocks.getAssessment.mockResolvedValueOnce(assessmentFixture({ status }));
      expect(await generateAssessmentPdf("a1")).toBeNull();
    }
    mocks.getAssessment.mockResolvedValueOnce(null);
    expect(await generateAssessmentPdf("missing")).toBeNull();
  });

  it("uses stored score data, completedAt, formatted answers and finding resolution fields", async () => {
    const buffer = await generateAssessmentPdf("a1");
    expect(buffer?.subarray(0, 4).toString()).toBe("%PDF");

    const data = mocks.captured.props?.data as {
      completedAt: Date | null;
      vendorName: string;
      questions: { answer: string; scorePercent: number | null }[];
      findings: {
        status: string;
        resolutionNote: string | null;
        resolvedAt: Date | null;
        resolvedByName: string | null;
      }[];
      responsibilityCompliance: {
        percent: number;
        total: number;
        completed: number;
      } | null;
    };

    expect(data.completedAt).toEqual(new Date("2026-01-05T00:00:00Z"));
    expect(data.vendorName).toBe("Vendor One");
    expect(data.questions[0]?.answer).toBe("AWS, GCP");
    expect(data.questions[0]?.scorePercent).toBe(1);
    expect(data.findings[0]?.status).toBe("REMEDIATED");
    expect(data.findings[0]?.resolutionNote).toBe("Enabled MFA");
    expect(data.findings[0]?.resolvedByName).toBe("Alex");
    expect(data.responsibilityCompliance).toEqual({
      percent: 100,
      total: 2,
      completed: 2,
    });
  });

  it("excludes conditionally hidden questions from the report", async () => {
    mocks.getAssessment.mockResolvedValueOnce({
      ...assessmentFixture(),
      questions: [
        ...assessmentFixture().questions,
        {
          id: "q2",
          sectionTitle: "Access",
          text: "Hidden follow-up",
          type: "FREE_TEXT",
          riskWeight: "LOW",
          required: false,
          conditionalLogic: {
            match: "all",
            rules: [{ questionId: "q1", operator: "equals", value: "NO" }],
          },
        },
      ],
      responses: [
        ...assessmentFixture().responses,
        {
          assessmentQuestionId: "q2",
          value: "stale hidden answer",
          isNotApplicable: false,
          isCompliant: null,
          weightedScore: 0,
          maxScore: 0,
        },
      ],
    });

    await generateAssessmentPdf("a1");
    const data = mocks.captured.props?.data as {
      questions: { id: string; text: string }[];
    };
    expect(data.questions.map((question) => question.id)).toEqual(["q1"]);
  });

  it("normalises empty answers and keeps the resolver when there is no resolution note", async () => {
    mocks.getAssessment.mockResolvedValueOnce({
      ...assessmentFixture(),
      responses: [
        {
          assessmentQuestionId: "q1",
          value: "",
          isNotApplicable: false,
          isCompliant: null,
          weightedScore: 0,
          maxScore: 0,
        },
      ],
      findings: [
        {
          id: "f2",
          title: "Risk accepted finding",
          description: "Details",
          severity: "LOW",
          status: "RISK_ACCEPTED",
          controlCodes: [],
          resolutionNote: null,
          resolvedAt: new Date("2026-01-04T00:00:00Z"),
          resolvedBy: { name: "Alex" },
        },
      ],
    });

    await generateAssessmentPdf("a1");
    const data = mocks.captured.props?.data as {
      questions: { answer: string; scorePercent: number | null }[];
      findings: {
        resolutionNote: string | null;
        resolvedByName: string | null;
      }[];
    };
    expect(data.questions[0]?.answer).toBe("common.none");
    expect(data.questions[0]?.scorePercent).toBeNull();
    expect(data.findings[0]?.resolutionNote).toBeNull();
    expect(data.findings[0]?.resolvedByName).toBe("Alex");
  });
});
