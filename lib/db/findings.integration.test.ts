import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  createAssessment,
  getAssessmentByToken,
  saveResponsesForInternalUse,
  sendAssessment,
  submitAssessment,
} from "@/lib/db/assessments";
import {
  addQuestion,
  addSection,
  createTemplate,
  publishTemplate,
} from "@/lib/db/templates";
import { createVendor } from "@/lib/db/vendors";
import { ensureSystemRoles, getRoleByName } from "@/lib/db/roles";
import { createUser } from "@/lib/db/users";
import {
  FindingStatusConflictError,
  getFindingSummary,
  getVendorOpenFindingsPreview,
  listAllFindingsForReport,
  listFindings,
  listVendorFindings,
  updateFindingStatus,
  updateFindingStatusWithOutcome,
  updateFindingStatuses,
} from "@/lib/db/findings";
import { scoreAssessment } from "@/lib/db/scoring";
import { SYSTEM_ROLE_NAMES } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { type QuestionInput } from "@/lib/schemas/template";

const VENDOR = "P53 Findings Vendor";
const TEMPLATE = "P53 Findings Template";
const REVIEWER_EMAIL = "p53-findings-reviewer@example.test";
const REGISTER_VENDOR = "P66 Register Vendor";
const REGISTER_TEMPLATE = "P66 Register Template";
const PAGING_VENDOR = "P75 Paging Vendor";
const PAGING_TEMPLATE = "P75 Paging Template";

function buildQuestion(
  overrides: Partial<QuestionInput> & Pick<QuestionInput, "text" | "type">,
): QuestionInput {
  return {
    helpText: "",
    riskWeight: "HIGH",
    required: true,
    options: [],
    expectedAnswer: "",
    conditionalLogic: { match: "all", rules: [] },
    controlIds: [],
    ...overrides,
  };
}

async function cleanup() {
  await prisma.vendor.deleteMany({
    where: { name: { in: [VENDOR, REGISTER_VENDOR, PAGING_VENDOR] } },
  });
  await prisma.template.deleteMany({
    where: { name: { in: [TEMPLATE, REGISTER_TEMPLATE, PAGING_TEMPLATE] } },
  });
  await prisma.user.deleteMany({ where: { email: REVIEWER_EMAIL } });
}

beforeAll(cleanup);

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

describe("finding status workflow (integration)", () => {
  it("preserves a reviewer-set status across a rescore", async () => {
    const template = await createTemplate({ name: TEMPLATE, description: "" });
    const section = await addSection(template.id, "Section");
    await addQuestion(
      section.id,
      buildQuestion({
        text: "Do you enforce MFA?",
        type: "YES_NO",
        expectedAnswer: "YES",
      }),
    );
    await publishTemplate(template.id);

    const vendor = await createVendor({
      name: VENDOR,
      contactName: "",
      contactEmail: "p53@example.test",
      tier: "",
      website: "",
      notes: "",
    });
    const assessment = await createAssessment(vendor.id, {
      title: "P53 assessment",
      templateId: template.id,
      dueDate: "",
      reviewerId: "",
    });
    const { accessToken: token } = await sendAssessment(assessment.id);

    const portal = await getAssessmentByToken(token);
    if (!portal) throw new Error("portal not found");

    // Answer non-compliant (expected YES) so scoring generates a finding.
    await saveResponsesForInternalUse(token, [
      {
        assessmentQuestionId: portal.questions[0].id,
        value: "NO",
        isNotApplicable: false,
      },
    ]);
    await submitAssessment(token);

    const finding = await prisma.finding.findFirstOrThrow({
      where: { assessmentId: assessment.id },
    });
    expect(finding.status).toBe("OPEN");

    await ensureSystemRoles();
    const reviewerRole = await getRoleByName(SYSTEM_ROLE_NAMES.REVIEWER);
    if (!reviewerRole) throw new Error("reviewer role missing");
    const reviewer = await createUser({
      name: "P53 Reviewer",
      email: REVIEWER_EMAIL,
      password: "correct-horse-battery-staple",
      roleId: reviewerRole.id,
    });

    await updateFindingStatus({
      findingId: finding.id,
      status: "REMEDIATED",
      resolutionNote: "Vendor provided MFA evidence.",
      resolvedById: reviewer.id,
    });

    // A rescore must NOT wipe the reviewer's decision.
    await scoreAssessment(assessment.id);

    const after = await prisma.finding.findUniqueOrThrow({
      where: { id: finding.id },
    });
    expect(after.status).toBe("REMEDIATED");
    expect(after.resolutionNote).toBe("Vendor provided MFA evidence.");
    expect(after.resolvedById).toBe(reviewer.id);

    const reportFindings = await listAllFindingsForReport({
      vendorId: vendor.id,
    });
    const reportFinding = reportFindings.find(
      (entry) => entry.id === finding.id,
    );
    expect(reportFinding?.resolvedByName).toBe("P53 Reviewer");
    expect(reportFinding?.assessmentTitle).toBe("P53 assessment");
    expect(reportFinding?.expectedAnswer).toBe("YES");
    expect(reportFinding?.openDays).toBeGreaterThanOrEqual(0);
    const listedFindings = await listFindings({ vendorId: vendor.id });
    const listedFinding = listedFindings.findings.find(
      (entry) => entry.id === finding.id,
    );
    expect(listedFinding?.expectedAnswer).toBe("YES");
    expect(listedFinding?.openDays).toBeGreaterThanOrEqual(0);

    const resolvedState = await prisma.finding.findUniqueOrThrow({
      where: { id: finding.id },
    });
    await updateFindingStatus({
      findingId: finding.id,
      status: "REMEDIATED",
      resolvedById: "different-reviewer",
    });
    const preserved = await prisma.finding.findUniqueOrThrow({
      where: { id: finding.id },
    });
    expect(preserved.resolutionNote).toBe("Vendor provided MFA evidence.");
    expect(preserved.resolvedAt).toEqual(resolvedState.resolvedAt);
    expect(preserved.resolvedById).toBe(reviewer.id);

    const terminalTransition = await updateFindingStatuses([
      {
        findingId: finding.id,
        status: "RISK_ACCEPTED",
        resolvedById: "different-reviewer",
      },
    ]);
    expect(terminalTransition).toHaveLength(1);
    expect(terminalTransition[0]?.transitionedToResolved).toBe(false);
    expect(terminalTransition[0]?.statusChanged).toBe(true);
    const accepted = await prisma.finding.findUniqueOrThrow({
      where: { id: finding.id },
    });
    expect(accepted.status).toBe("RISK_ACCEPTED");
    expect(accepted.resolutionNote).toBe("Vendor provided MFA evidence.");
    expect(accepted.resolvedAt).toEqual(resolvedState.resolvedAt);
    expect(accepted.resolvedById).toBe(reviewer.id);
  });

  it("clears resolver fields when a finding is reopened", async () => {
    const finding = await prisma.finding.findFirstOrThrow({
      where: { assessment: { vendor: { name: VENDOR } } },
    });
    await updateFindingStatus({
      findingId: finding.id,
      status: "OPEN",
      resolvedById: "ignored-when-open",
    });
    const reopened = await prisma.finding.findUniqueOrThrow({
      where: { id: finding.id },
    });
    expect(reopened.status).toBe("OPEN");
    expect(reopened.resolvedAt).toBeNull();
    expect(reopened.resolvedById).toBeNull();
  });

  it("returns null instead of throwing when the finding does not exist", async () => {
    await expect(
      updateFindingStatusWithOutcome({
        findingId: "missing-finding-id",
        status: "REMEDIATED",
        resolvedById: "reviewer-id",
      }),
    ).resolves.toBeNull();
    await expect(
      updateFindingStatus({
        findingId: "missing-finding-id",
        status: "REMEDIATED",
        resolvedById: "reviewer-id",
      }),
    ).resolves.toBeNull();
  });

  it("reports transitions and preserves notes in bulk status updates", async () => {
    const assessment = await prisma.assessment.findFirstOrThrow({
      where: { vendor: { name: VENDOR } },
      select: { id: true },
    });
    const openFinding = await prisma.finding.create({
      data: {
        assessmentId: assessment.id,
        severity: "HIGH",
        status: "OPEN",
        title: "Bulk open finding",
        description: "Bulk transition fixture",
        controlCodes: [],
      },
    });
    const existingResolvedAt = new Date("2026-06-01T10:00:00.000Z");
    const resolvedFinding = await prisma.finding.create({
      data: {
        assessmentId: assessment.id,
        severity: "MEDIUM",
        status: "REMEDIATED",
        title: "Bulk resolved finding",
        description: "Bulk note fixture",
        controlCodes: [],
        resolutionNote: "Original note",
        resolvedAt: existingResolvedAt,
      },
    });

    const outcomes = await updateFindingStatuses([
      {
        findingId: openFinding.id,
        status: "REMEDIATED",
        resolvedById: null,
      },
      {
        findingId: resolvedFinding.id,
        status: "REMEDIATED",
        resolvedById: null,
      },
    ]);

    expect(outcomes).toHaveLength(2);
    const openOutcome = outcomes.find(
      (outcome) => outcome.finding.id === openFinding.id,
    );
    const resolvedOutcome = outcomes.find(
      (outcome) => outcome.finding.id === resolvedFinding.id,
    );
    expect(openOutcome?.transitionedToResolved).toBe(true);
    expect(resolvedOutcome?.transitionedToResolved).toBe(false);

    const stored = await prisma.finding.findUniqueOrThrow({
      where: { id: resolvedFinding.id },
    });
    expect(stored.resolutionNote).toBe("Original note");
    expect(stored.resolvedAt).toEqual(existingResolvedAt);
  });
});

describe("risk register queries (integration)", () => {
  let vendorId = "";

  beforeAll(async () => {
    const template = await createTemplate({
      name: REGISTER_TEMPLATE,
      description: "",
    });
    const section = await addSection(template.id, "Section");
    await addQuestion(
      section.id,
      buildQuestion({ text: "Q?", type: "YES_NO", expectedAnswer: "YES" }),
    );
    await publishTemplate(template.id);

    const vendor = await createVendor({
      name: REGISTER_VENDOR,
      contactName: "",
      contactEmail: "p66@example.test",
      tier: "",
      website: "",
      notes: "",
    });
    vendorId = vendor.id;
    const assessment = await createAssessment(vendor.id, {
      title: "P66 assessment",
      templateId: template.id,
      dueDate: "",
      reviewerId: "",
    });

    await prisma.finding.createMany({
      data: [
        {
          assessmentId: assessment.id,
          severity: "CRITICAL",
          status: "OPEN",
          title: "Critical open",
          description: "d",
          controlCodes: ["A.5.1"],
        },
        {
          assessmentId: assessment.id,
          severity: "HIGH",
          status: "OPEN",
          title: "High open",
          description: "d",
          controlCodes: [],
        },
        {
          assessmentId: assessment.id,
          severity: "MEDIUM",
          status: "REMEDIATED",
          title: "Medium remediated",
          description: "d",
          controlCodes: [],
        },
      ],
    });
  });

  it("lists a vendor's findings priority-sorted with vendor/assessment names", async () => {
    const { findings, totalCount } = await listFindings({ vendorId });
    expect(totalCount).toBe(3);
    expect(findings[0].title).toBe("Critical open");
    expect(findings[0].vendorName).toBe(REGISTER_VENDOR);
    expect(findings[0].assessmentTitle).toBe("P66 assessment");
    // Remediated sorts after the open ones.
    expect(findings[findings.length - 1].title).toBe("Medium remediated");
  });

  it("filters by status and severity", async () => {
    const openOnly = await listFindings({ vendorId, status: "OPEN" });
    expect(openOnly.totalCount).toBe(2);

    const criticalOnly = await listFindings({ vendorId, severity: "CRITICAL" });
    expect(criticalOnly.totalCount).toBe(1);
    expect(criticalOnly.findings[0].title).toBe("Critical open");
  });

  it("returns a bounded open-findings preview with severity counts", async () => {
    const preview = await getVendorOpenFindingsPreview(vendorId, 1);
    expect(preview.openCount).toBe(2);
    expect(preview.openBySeverity.CRITICAL).toBe(1);
    expect(preview.openBySeverity.HIGH).toBe(1);
    expect(preview.findings).toHaveLength(1);
    expect(preview.findings[0]?.title).toBe("Critical open");
    expect(preview.findings[0]?.assessmentTitle).toBe("P66 assessment");
    expect(preview.findings[0]?.controlCodes).toEqual(["A.5.1"]);
    expect(preview.findings[0]?.createdAt).toBeInstanceOf(Date);
  });

  it("summarises open findings by severity", async () => {
    const summary = await getFindingSummary();
    expect(summary.open).toBeGreaterThanOrEqual(2);
    expect(summary.openBySeverity.CRITICAL).toBeGreaterThanOrEqual(1);
    expect(summary.remediated).toBeGreaterThanOrEqual(1);
  });

  it("lists all findings for reports with priority ordering and filters", async () => {
    const all = await listAllFindingsForReport({ vendorId });
    expect(all.map((finding) => finding.title)).toEqual([
      "Critical open",
      "High open",
      "Medium remediated",
    ]);
    expect(all[0]?.resolvedByName).toBeNull();

    const openCritical = await listAllFindingsForReport({
      vendorId,
      status: "OPEN",
      severity: "CRITICAL",
    });
    expect(openCritical.map((finding) => finding.title)).toEqual([
      "Critical open",
    ]);

    const otherVendor = await listAllFindingsForReport({
      vendorId: "missing-vendor",
    });
    expect(otherVendor).toEqual([]);
  });

  it("lists per-vendor findings open-first", async () => {
    const vendorFindings = await listVendorFindings(vendorId);
    expect(vendorFindings).toHaveLength(3);
    expect(vendorFindings[0].status).toBe("OPEN");
    expect(vendorFindings[0].severity).toBe("CRITICAL");
  });
});

describe("finding status transitions (integration)", () => {
  it("allows only one concurrent transition from OPEN", async () => {
    await ensureSystemRoles();
    const reviewerRole = await getRoleByName(SYSTEM_ROLE_NAMES.REVIEWER);
    if (!reviewerRole) throw new Error("reviewer role missing");
    const suffix = Date.now();
    const reviewerOne = await createUser({
      name: "P53 Race Reviewer One",
      email: `p53-race-1-${suffix}@example.test`,
      password: "correct-horse-battery-staple",
      roleId: reviewerRole.id,
    });
    const reviewerTwo = await createUser({
      name: "P53 Race Reviewer Two",
      email: `p53-race-2-${suffix}@example.test`,
      password: "correct-horse-battery-staple",
      roleId: reviewerRole.id,
    });
    const vendor = await prisma.vendor.create({
      data: {
        name: `${PAGING_VENDOR} Race ${suffix}`,
        contactEmail: "finding-race@example.test",
      },
    });
    try {
      const assessment = await prisma.assessment.create({
        data: { vendorId: vendor.id, title: "Finding race assessment" },
      });
      const finding = await prisma.finding.create({
        data: {
          assessmentId: assessment.id,
          severity: "HIGH",
          status: "OPEN",
          title: "Race finding",
          description: "Fixture",
          controlCodes: [],
        },
      });

      const results = await Promise.allSettled([
        updateFindingStatusWithOutcome({
          findingId: finding.id,
          status: "REMEDIATED",
          resolutionNote: "First",
          resolvedById: reviewerOne.id,
          expectedStatus: "OPEN",
        }),
        updateFindingStatusWithOutcome({
          findingId: finding.id,
          status: "RISK_ACCEPTED",
          resolutionNote: "Second",
          resolvedById: reviewerTwo.id,
          expectedStatus: "OPEN",
        }),
      ]);
      const fulfilled = results.filter(
        (
          result,
        ): result is PromiseFulfilledResult<
          Awaited<ReturnType<typeof updateFindingStatusWithOutcome>>
        > => result.status === "fulfilled",
      );
      const rejected = results.filter(
        (result): result is PromiseRejectedResult =>
          result.status === "rejected",
      );
      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);
      expect(rejected[0]?.reason).toBeInstanceOf(FindingStatusConflictError);
      const fulfilledOutcome = fulfilled[0]?.value;
      expect(fulfilledOutcome).not.toBeNull();
      if (!fulfilledOutcome) throw new Error("Expected fulfilled outcome");
      expect(fulfilledOutcome.transitionedToResolved).toBe(true);

      const stored = await prisma.finding.findUniqueOrThrow({
        where: { id: finding.id },
      });
      expect(stored.status).toBe(fulfilledOutcome.finding.status);
      expect(stored.resolutionNote).toBe(
        fulfilledOutcome.finding.resolutionNote,
      );
    } finally {
      await prisma.user.deleteMany({
        where: { id: { in: [reviewerOne.id, reviewerTwo.id] } },
      });
      await prisma.vendor.delete({ where: { id: vendor.id } });
    }
  });
});

describe("findings pagination (integration)", () => {
  const TOTAL_FINDINGS = 25;
  let pagingVendorId = "";

  beforeAll(async () => {
    const template = await createTemplate({
      name: PAGING_TEMPLATE,
      description: "",
    });
    const vendor = await createVendor({
      name: PAGING_VENDOR,
      contactName: "",
      contactEmail: "p75@example.test",
      tier: "",
      website: "",
      notes: "",
    });
    pagingVendorId = vendor.id;
    const assessment = await createAssessment(vendor.id, {
      title: "P75 assessment",
      templateId: template.id,
      dueDate: "",
      reviewerId: "",
    });
    await prisma.finding.createMany({
      data: Array.from({ length: TOTAL_FINDINGS }, (_, index) => ({
        assessmentId: assessment.id,
        severity: "HIGH" as const,
        status: "OPEN" as const,
        title: `Paged finding ${index}`,
        description: "d",
        controlCodes: [],
      })),
    });
  });

  it("paginates at the database level with an accurate total count", async () => {
    const firstPage = await listFindings({ vendorId: pagingVendorId, page: 1 });
    expect(firstPage.totalCount).toBe(TOTAL_FINDINGS);
    expect(firstPage.findings).toHaveLength(firstPage.pageSize);

    const secondPage = await listFindings({
      vendorId: pagingVendorId,
      page: 2,
    });
    expect(secondPage.totalCount).toBe(TOTAL_FINDINGS);
    expect(secondPage.findings).toHaveLength(
      TOTAL_FINDINGS - firstPage.pageSize,
    );

    const firstIds = new Set(firstPage.findings.map((finding) => finding.id));
    const overlap = secondPage.findings.filter((finding) =>
      firstIds.has(finding.id),
    );
    expect(overlap).toHaveLength(0);
  });
});
