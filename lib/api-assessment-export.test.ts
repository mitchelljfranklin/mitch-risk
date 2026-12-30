import { beforeEach, describe, expect, it, vi } from "vitest";

import { PERMISSIONS } from "@/lib/permissions";

const mocks = vi.hoisted(() => ({
  authenticateRequestSafe: vi.fn(),
  getAssessmentForCsvExport: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/api-auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api-auth")>();
  return { ...actual, authenticateRequest: vi.fn() };
});
vi.mock("@/lib/api-auth-safe", () => ({
  authenticateRequestSafe: mocks.authenticateRequestSafe,
}));
vi.mock("@/lib/db/assessments", () => ({
  getAssessmentForCsvExport: mocks.getAssessmentForCsvExport,
}));

import { GET } from "@/app/api/assessments/[assessmentId]/export/route";

describe("GET /api/assessments/{assessmentId}/export", () => {
  beforeEach(() => {
    mocks.authenticateRequestSafe.mockReset();
    mocks.getAssessmentForCsvExport.mockReset();
    mocks.authenticateRequestSafe.mockResolvedValue({
      userId: "u1",
      roleId: "r1",
      permissions: [PERMISSIONS.ASSESSMENTS_VIEW],
      method: "session",
    });
  });

  it("exports current metadata, formatted answers, and finding lifecycle columns", async () => {
    mocks.getAssessmentForCsvExport.mockResolvedValueOnce({
      id: "a1",
      title: "Annual review",
      status: "COMPLETED",
      score: 0.8,
      dueDate: new Date("2026-06-30T00:00:00Z"),
      submittedAt: new Date("2026-06-15T00:00:00Z"),
      completedAt: new Date("2026-06-18T00:00:00Z"),
      recurrence: "ANNUAL",
      nextRunAt: new Date("2027-06-15T00:00:00Z"),
      vendor: { name: "Acme 日本" },
      template: { name: "Core", version: 2 },
      reviewer: { name: "Alex" },
      questions: [
        {
          id: "q1",
          sectionTitle: "Access",
          text: "Which clouds?",
          type: "MULTI_SELECT",
          riskWeight: "HIGH",
          required: true,
          conditionalLogic: null,
          response: {
            assessmentQuestionId: "q1",
            value: ["AWS", "GCP"],
            isNotApplicable: false,
            isCompliant: true,
            weightedScore: 6,
            maxScore: 6,
          },
        },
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
          response: {
            assessmentQuestionId: "q2",
            value: "stale hidden answer",
            isNotApplicable: false,
            isCompliant: null,
            weightedScore: 0,
            maxScore: 0,
          },
        },
      ],
      findings: [
        {
          title: "Finding one",
          severity: "CRITICAL",
          status: "REMEDIATED",
          controlCodes: ["A.8.5"],
          description: "Details",
          createdAt: new Date("2026-06-16T00:00:00Z"),
          resolvedAt: new Date("2026-06-17T00:00:00Z"),
          resolvedBy: { name: "Sam" },
          resolutionNote: "Fixed",
        },
      ],
    });

    const response = await GET(
      new Request("http://localhost/api/assessments/a1/export"),
      { params: Promise.resolve({ assessmentId: "a1" }) },
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-disposition")).toBe(
      "attachment; filename=\"Acme-__-assessment.csv\"; filename*=UTF-8''Acme-%E6%97%A5%E6%9C%AC-assessment.csv",
    );
    const text = (await response.text()).replace(/^\uFEFF/, "");
    expect(text).toContain('Status:,"Completed"');
    expect(text).toContain('Completed:,"2026-06-18"');
    expect(text).toContain('Template:,"Core v2"');
    expect(text).toContain('Reviewer:,"Alex"');
    expect(text).toContain('Recurrence:,"Annual"');
    expect(text).toContain('Next run:,"2027-06-15"');
    expect(text).toContain('"AWS, GCP"');
    expect(text).not.toContain("Hidden follow-up");
    expect(text).not.toContain("stale hidden answer");
    expect(text).toContain(
      '"Findings","Severity","Status","Controls","Description","Created","Resolved","Resolved By","Resolution Note"',
    );
    expect(text).toContain(
      '"Finding one","Critical","Remediated","A.8.5","Details","2026-06-16","2026-06-17","Sam","Fixed"',
    );
  });
});
