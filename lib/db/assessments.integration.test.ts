import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  createAssessment,
  deleteAssessment,
  getAssessmentByToken,
  getAssessmentForToken,
  getAssessmentProgressByIds,
  getAssessmentSummary,
  isTokenExpired,
  listAssessments,
  listAssessmentsForExport,
  revokeAssessmentToken,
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
import {
  finalizeAssessment,
  reopenReview,
  sendBackToVendor,
} from "@/lib/db/collaboration";
import { ensureSystemRoles, getRoleByName } from "@/lib/db/roles";
import { createUser } from "@/lib/db/users";
import { createVendor } from "@/lib/db/vendors";
import { SYSTEM_ROLE_NAMES } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { type QuestionInput } from "@/lib/schemas/template";

const VENDOR_NAME = "P3 Integration Vendor";
const TEMPLATE_NAME = "P3 Integration Template";
const REVIEW_VENDOR_NAME = "P3 Review Preservation Vendor";
const REVIEW_TEMPLATE_NAME = "P3 Review Preservation Template";
const SCORE_VENDOR_NAME = "P3 Score Recompute Vendor";
const SCORE_TEMPLATE_NAME = "P3 Score Recompute Template";

function buildQuestion(
  overrides: Partial<QuestionInput> & Pick<QuestionInput, "text" | "type">,
): QuestionInput {
  return {
    helpText: "",
    riskWeight: "MEDIUM",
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
    where: {
      name: {
        in: [
          VENDOR_NAME,
          `${VENDOR_NAME} Concurrent`,
          REVIEW_VENDOR_NAME,
          SCORE_VENDOR_NAME,
        ],
      },
    },
  });
  await prisma.template.deleteMany({
    where: {
      name: {
        in: [
          TEMPLATE_NAME,
          `${TEMPLATE_NAME} Concurrent`,
          REVIEW_TEMPLATE_NAME,
          SCORE_TEMPLATE_NAME,
        ],
      },
    },
  });
}

beforeAll(cleanup);

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

describe("assessment lifecycle (integration)", () => {
  it("snapshots on send, validates the token, autosaves, and submits", async () => {
    const template = await createTemplate({
      name: TEMPLATE_NAME,
      description: "",
    });
    const section = await addSection(template.id, "Access");
    const mfa = await addQuestion(
      section.id,
      buildQuestion({
        text: "Enforce MFA?",
        type: "YES_NO",
        expectedAnswer: "YES",
      }),
    );
    const method = await addQuestion(
      section.id,
      buildQuestion({
        text: "MFA method?",
        type: "FREE_TEXT",
        conditionalLogic: {
          match: "all",
          rules: [{ questionId: mfa.id, operator: "equals", value: "YES" }],
        },
      }),
    );
    await publishTemplate(template.id);

    const vendor = await createVendor({
      name: VENDOR_NAME,
      contactName: "",
      contactEmail: "vendor@example.test",
      tier: "",
      website: "",
      notes: "",
    });

    const assessment = await createAssessment(vendor.id, {
      title: "Annual review",
      templateId: template.id,
      dueDate: "",
      reviewerId: "",
    });
    expect(assessment.status).toBe("DRAFT");

    const { accessToken: token } = await sendAssessment(assessment.id);

    const portal = await getAssessmentByToken(token);
    if (!portal) {
      throw new Error("portal assessment not found");
    }

    expect(portal.status).toBe("SENT");
    expect(portal.questions.length).toBe(2);

    const snapshotMfa = portal.questions.find(
      (question) => question.text === "Enforce MFA?",
    );
    const snapshotMethod = portal.questions.find(
      (question) => question.text === "MFA method?",
    );
    if (!snapshotMfa || !snapshotMethod) {
      throw new Error("snapshot questions missing");
    }

    const snapshotRule = (
      snapshotMethod.conditionalLogic as {
        rules: { questionId: string }[];
      }
    ).rules[0];
    expect(snapshotRule.questionId).toBe(snapshotMfa.id);
    expect(snapshotRule.questionId).not.toBe(mfa.id);
    expect(snapshotMfa.sourceQuestionId).toBe(mfa.id);
    expect(snapshotMethod.sourceQuestionId).toBe(method.id);

    await saveResponsesForInternalUse(token, [
      {
        assessmentQuestionId: snapshotMfa.id,
        value: "YES",
        isNotApplicable: false,
      },
    ]);
    expect((await getAssessmentForToken(token))?.status).toBe("IN_PROGRESS");

    const incomplete = await submitAssessment(token);
    expect(incomplete.ok).toBe(false);
    expect(incomplete.missing).toBe(1);

    await saveResponsesForInternalUse(token, [
      {
        assessmentQuestionId: snapshotMethod.id,
        value: "Authenticator app",
        isNotApplicable: false,
      },
    ]);
    const submitted = await submitAssessment(token);
    expect(submitted.ok).toBe(true);
    expect((await getAssessmentForToken(token))?.status).toBe("SUBMITTED");

    const afterSubmit = await saveResponsesForInternalUse(token, [
      {
        assessmentQuestionId: snapshotMfa.id,
        value: "NO",
        isNotApplicable: false,
      },
    ]);
    expect(afterSubmit.ok).toBe(false);

    expect(await getAssessmentForToken("not-a-real-token")).toBeNull();
    expect(isTokenExpired(new Date(Date.now() - 1000))).toBe(true);

    await revokeAssessmentToken(assessment.id);
    expect(await getAssessmentByToken(token)).toBeNull();
  });

  it("issues only one token when sendAssessment is called concurrently", async () => {
    const template = await createTemplate({
      name: `${TEMPLATE_NAME} Concurrent`,
      description: "",
    });
    const section = await addSection(template.id, "Section");
    await addQuestion(
      section.id,
      buildQuestion({ text: "Concurrent Q1?", type: "YES_NO" }),
    );
    await publishTemplate(template.id);
    const vendor = await createVendor({
      name: `${VENDOR_NAME} Concurrent`,
      contactName: "",
      contactEmail: "concurrent@example.test",
      tier: "",
      website: "",
      notes: "",
    });
    try {
      const assessment = await createAssessment(vendor.id, {
        title: "Concurrent send assessment",
        templateId: template.id,
        dueDate: "",
        reviewerId: "",
      });
      const results = await Promise.allSettled([
        sendAssessment(assessment.id),
        sendAssessment(assessment.id),
      ]);
      const fulfilled = results.filter(
        (result): result is PromiseFulfilledResult<{ accessToken: string }> =>
          result.status === "fulfilled",
      );
      const rejected = results.filter(
        (result): result is PromiseRejectedResult =>
          result.status === "rejected",
      );
      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);
      expect(String(rejected[0]?.reason)).toContain(
        "Assessment has already been sent",
      );

      const token = fulfilled[0]!.value.accessToken;
      expect(await getAssessmentByToken(token)).not.toBeNull();
      const questions = await prisma.assessmentQuestion.count({
        where: { assessmentId: assessment.id },
      });
      expect(questions).toBe(1);
      const stored = await prisma.assessment.findUniqueOrThrow({
        where: { id: assessment.id },
      });
      expect(stored.status).toBe("SENT");
    } finally {
      await prisma.vendor.deleteMany({ where: { id: vendor.id } });
      await prisma.template.deleteMany({ where: { id: template.id } });
    }
  });

  it("preserves reviews for answers the vendor did not change", async () => {
    const template = await createTemplate({
      name: REVIEW_TEMPLATE_NAME,
      description: "",
    });
    const section = await addSection(template.id, "Access");
    await addQuestion(
      section.id,
      buildQuestion({
        text: "First control?",
        type: "YES_NO",
        expectedAnswer: "YES",
      }),
    );
    await addQuestion(
      section.id,
      buildQuestion({
        text: "Second control?",
        type: "YES_NO",
        expectedAnswer: "YES",
      }),
    );
    await publishTemplate(template.id);

    const vendor = await createVendor({
      name: REVIEW_VENDOR_NAME,
      contactName: "",
      contactEmail: "vendor@example.test",
      tier: "",
      website: "",
      notes: "",
    });
    const assessment = await createAssessment(vendor.id, {
      title: "Review preservation",
      templateId: template.id,
      dueDate: "",
      reviewerId: "",
    });
    const { accessToken: token } = await sendAssessment(assessment.id);

    const portal = await getAssessmentByToken(token);
    if (!portal) throw new Error("portal assessment not found");
    const firstQuestion = portal.questions.find(
      (question) => question.text === "First control?",
    );
    const secondQuestion = portal.questions.find(
      (question) => question.text === "Second control?",
    );
    if (!firstQuestion || !secondQuestion) {
      throw new Error("snapshot questions missing");
    }

    await saveResponsesForInternalUse(token, [
      {
        assessmentQuestionId: firstQuestion.id,
        value: "YES",
        isNotApplicable: false,
      },
      {
        assessmentQuestionId: secondQuestion.id,
        value: "YES",
        isNotApplicable: false,
      },
    ]);

    const responses = await prisma.response.findMany({
      where: { assessmentId: assessment.id },
      select: { id: true, assessmentQuestionId: true },
    });
    const firstResponse = responses.find(
      (response) => response.assessmentQuestionId === firstQuestion.id,
    );
    const secondResponse = responses.find(
      (response) => response.assessmentQuestionId === secondQuestion.id,
    );
    if (!firstResponse || !secondResponse) {
      throw new Error("responses missing");
    }

    await prisma.answerReview.createMany({
      data: [
        {
          responseId: firstResponse.id,
          decision: "APPROVED",
          note: "first review",
        },
        {
          responseId: secondResponse.id,
          decision: "APPROVED",
          note: "second review",
        },
      ],
    });

    await saveResponsesForInternalUse(token, [
      {
        assessmentQuestionId: firstQuestion.id,
        value: "YES",
        isNotApplicable: false,
      },
      {
        assessmentQuestionId: secondQuestion.id,
        value: "YES",
        isNotApplicable: false,
      },
    ]);

    const preservedReviews = await prisma.answerReview.findMany({
      where: { responseId: { in: [firstResponse.id, secondResponse.id] } },
      select: { responseId: true },
    });
    expect(preservedReviews).toHaveLength(2);

    await saveResponsesForInternalUse(token, [
      {
        assessmentQuestionId: firstQuestion.id,
        value: "NO",
        isNotApplicable: false,
      },
      {
        assessmentQuestionId: secondQuestion.id,
        value: "YES",
        isNotApplicable: false,
      },
    ]);

    const remainingReviews = await prisma.answerReview.findMany({
      where: { responseId: { in: [firstResponse.id, secondResponse.id] } },
      select: { responseId: true },
    });
    expect(remainingReviews.map((review) => review.responseId)).toEqual([
      secondResponse.id,
    ]);

    await deleteAssessment(assessment.id);
  });

  it("recomputes the vendor score when the scored assessment is deleted", async () => {
    const template = await createTemplate({
      name: SCORE_TEMPLATE_NAME,
      description: "",
    });
    const section = await addSection(template.id, "Encryption");
    await addQuestion(
      section.id,
      buildQuestion({
        text: "Encrypt data at rest?",
        type: "YES_NO",
        expectedAnswer: "YES",
      }),
    );
    await publishTemplate(template.id);

    const vendor = await createVendor({
      name: SCORE_VENDOR_NAME,
      contactName: "",
      contactEmail: "vendor@example.test",
      tier: "",
      website: "",
      notes: "",
    });
    const assessment = await createAssessment(vendor.id, {
      title: "Score recompute",
      templateId: template.id,
      dueDate: "",
      reviewerId: "",
    });
    const { accessToken: token } = await sendAssessment(assessment.id);

    const portal = await getAssessmentByToken(token);
    const question = portal?.questions.find(
      (snapshot) => snapshot.text === "Encrypt data at rest?",
    );
    if (!question) throw new Error("snapshot question missing");

    await saveResponsesForInternalUse(token, [
      {
        assessmentQuestionId: question.id,
        value: "YES",
        isNotApplicable: false,
      },
    ]);
    const submitted = await submitAssessment(token);
    expect(submitted.ok).toBe(true);

    const scoredVendor = await prisma.vendor.findUniqueOrThrow({
      where: { id: vendor.id },
      select: { overallScore: true, lastAssessedAt: true },
    });
    expect(scoredVendor.overallScore).toBe(1);
    expect(scoredVendor.lastAssessedAt).not.toBeNull();

    await deleteAssessment(assessment.id);

    const refreshedVendor = await prisma.vendor.findUniqueOrThrow({
      where: { id: vendor.id },
      select: { overallScore: true, lastAssessedAt: true },
    });
    expect(refreshedVendor.overallScore).toBeNull();
    expect(refreshedVendor.lastAssessedAt).toBeNull();
  });
});

describe("assessment search (integration)", () => {
  it("filters by status", async () => {
    const drafts = await listAssessments({ status: "DRAFT" });
    if (drafts.assessments.length > 0) {
      expect(
        drafts.assessments.every((assessment) => assessment.status === "DRAFT"),
      ).toBe(true);
    }
  });

  it("filters by query matching title or vendor name", async () => {
    const all = await listAssessments();
    if (all.assessments.length > 0) {
      const titleResults = await listAssessments({
        query: all.assessments[0].title.slice(0, 4),
      });
      expect(titleResults.assessments.length).toBeGreaterThanOrEqual(1);
    }
  });

  it("returns empty for nonexistent query", async () => {
    const results = await listAssessments({
      query: "zzz-nonexistent-assessment-98765",
    });
    expect(results.assessments.length).toBe(0);
    expect(results.totalCount).toBe(0);
  });

  it("overdue filter returns only past-due SENT/IN_PROGRESS assessments", async () => {
    const overdue = await listAssessments({ overdue: true });
    const now = new Date();
    for (const assessment of overdue.assessments) {
      expect(["SENT", "IN_PROGRESS"]).toContain(assessment.status);
      expect(assessment.dueDate).not.toBeNull();
      if (assessment.dueDate) {
        expect(assessment.dueDate.getTime()).toBeLessThan(now.getTime());
      }
    }
  });
});

describe("assessment freeze determinism (integration)", () => {
  const FREEZE_VENDOR_NAME = "P3 Freeze Vendor";
  const FREEZE_TEMPLATE_NAME = "P3 Freeze Template";

  function buildFreezeQuestion(text: string): QuestionInput {
    return {
      helpText: "",
      riskWeight: "LOW",
      required: false,
      options: [],
      expectedAnswer: "",
      conditionalLogic: { match: "all", rules: [] },
      controlIds: [],
      text,
      type: "YES_NO",
    };
  }

  async function freezeCleanup() {
    await prisma.vendor.deleteMany({ where: { name: FREEZE_VENDOR_NAME } });
    await prisma.template.deleteMany({
      where: { name: FREEZE_TEMPLATE_NAME },
    });
  }

  beforeAll(freezeCleanup);

  afterAll(async () => {
    await freezeCleanup();
    await prisma.$disconnect();
  });

  it("maps conditional logic to exact snapshot ids on a multi-section template", async () => {
    const template = await createTemplate({
      name: FREEZE_TEMPLATE_NAME,
      description: "",
    });
    const sectionA = await addSection(template.id, "Section A");
    const sectionB = await addSection(template.id, "Section B");
    const sectionC = await addSection(template.id, "Section C");

    const gate = await addQuestion(
      sectionA.id,
      buildFreezeQuestion("GATE question"),
    );
    const fillers = [
      { sectionId: sectionA.id, text: "Filler A2" },
      { sectionId: sectionB.id, text: "Filler B1" },
      { sectionId: sectionB.id, text: "Filler B2" },
      { sectionId: sectionB.id, text: "Filler B3" },
      { sectionId: sectionC.id, text: "Filler C1" },
      { sectionId: sectionC.id, text: "Filler C2" },
    ];
    for (const filler of fillers) {
      await addQuestion(filler.sectionId, buildFreezeQuestion(filler.text));
    }
    await addQuestion(
      sectionC.id,
      buildQuestion({
        text: "GATED TARGET",
        type: "YES_NO",
        conditionalLogic: {
          match: "all",
          rules: [{ questionId: gate.id, operator: "equals", value: "YES" }],
        },
      }),
    );

    await publishTemplate(template.id);
    const vendor = await createVendor({
      name: FREEZE_VENDOR_NAME,
      contactName: "",
      contactEmail: "freeze@example.test",
      tier: "",
      website: "",
      notes: "",
    });
    const assessment = await createAssessment(vendor.id, {
      title: "Freeze determinism",
      templateId: template.id,
      dueDate: "",
      reviewerId: "",
    });

    await sendAssessment(assessment.id);

    const frozen = await prisma.assessmentQuestion.findMany({
      where: { assessmentId: assessment.id },
      orderBy: { order: "asc" },
    });

    expect(frozen.length).toBe(8);
    expect(frozen.map((question) => question.order)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7,
    ]);
    expect(new Set(frozen.map((question) => question.id)).size).toBe(8);

    const frozenGate = frozen.find(
      (question) => question.text === "GATE question",
    );
    const frozenTarget = frozen.find(
      (question) => question.text === "GATED TARGET",
    );
    if (!frozenGate || !frozenTarget) {
      throw new Error("frozen questions missing");
    }

    expect(frozenGate.id).not.toBe(gate.id);
    const rule = (
      frozenTarget.conditionalLogic as {
        rules: { questionId: string }[];
      }
    ).rules[0];
    expect(rule.questionId).toBe(frozenGate.id);
    expect(rule.questionId).not.toBe(gate.id);
  });
});

describe("assessment tracking queries (integration)", () => {
  const TRACKING_VENDOR_NAME = "P3 Tracking Vendor";
  const TRACKING_TEMPLATE_NAME = "P3 Tracking Template";
  const TRACKING_REVIEWER_EMAIL = "p3-tracking-reviewer@example.test";

  let reviewerUserId = "";
  let templateId = "";
  let vendorId = "";

  async function cleanupTracking() {
    await prisma.vendor.deleteMany({
      where: { name: TRACKING_VENDOR_NAME },
    });
    await prisma.template.deleteMany({
      where: { name: TRACKING_TEMPLATE_NAME },
    });
    await prisma.user.deleteMany({
      where: { email: TRACKING_REVIEWER_EMAIL },
    });
  }

  beforeAll(async () => {
    await cleanupTracking();
    await ensureSystemRoles();
    const reviewerRole = await getRoleByName(SYSTEM_ROLE_NAMES.REVIEWER);
    if (!reviewerRole) {
      throw new Error("reviewer role not found");
    }
    const reviewer = await createUser({
      name: "P3 Tracking Reviewer",
      email: TRACKING_REVIEWER_EMAIL,
      password: "tracking-reviewer-password",
      roleId: reviewerRole.id,
    });
    reviewerUserId = reviewer.id;

    const template = await createTemplate({
      name: TRACKING_TEMPLATE_NAME,
      description: "",
    });
    const section = await addSection(template.id, "Tracking");
    const gate = await addQuestion(
      section.id,
      buildQuestion({
        text: "Gate?",
        type: "YES_NO",
        expectedAnswer: "YES",
      }),
    );
    await addQuestion(
      section.id,
      buildQuestion({
        text: "Gated detail?",
        type: "FREE_TEXT",
        conditionalLogic: {
          match: "all",
          rules: [{ questionId: gate.id, operator: "equals", value: "YES" }],
        },
      }),
    );
    await addQuestion(
      section.id,
      buildQuestion({ text: "Other?", type: "FREE_TEXT" }),
    );
    await publishTemplate(template.id);
    templateId = template.id;

    const vendor = await createVendor({
      name: TRACKING_VENDOR_NAME,
      contactName: "",
      contactEmail: "tracking@example.test",
      tier: "",
      website: "",
      notes: "",
    });
    vendorId = vendor.id;
  });

  afterAll(async () => {
    await cleanupTracking();
  });

  it("summarizes workflow counts, oldest sent, flags and completed window", async () => {
    const before = await getAssessmentSummary();
    const base = { templateId, dueDate: "", reviewerId: reviewerUserId };

    const inProgress = await createAssessment(vendorId, {
      ...base,
      title: "Tracking in progress",
    });
    await prisma.assessment.update({
      where: { id: inProgress.id },
      data: { status: "IN_PROGRESS" },
    });

    const awaiting = await createAssessment(vendorId, {
      ...base,
      title: "Tracking awaiting",
      dueDate: "2020-01-01",
    });
    const sixDaysAgo = new Date(Date.now() - 6 * 24 * 60 * 60 * 1000);
    await prisma.assessment.update({
      where: { id: awaiting.id },
      data: { status: "SENT", sentAt: sixDaysAgo },
    });

    const submitted = await createAssessment(vendorId, {
      ...base,
      title: "Tracking submitted",
    });
    await sendAssessment(submitted.id);
    const submittedQuestion = await prisma.assessmentQuestion.findFirst({
      where: { assessmentId: submitted.id, text: "Gate?" },
      select: { id: true },
    });
    if (!submittedQuestion) {
      throw new Error("submitted question missing");
    }
    const response = await prisma.response.create({
      data: {
        assessmentId: submitted.id,
        assessmentQuestionId: submittedQuestion.id,
        value: "YES",
        isNotApplicable: false,
      },
    });
    await prisma.answerReview.create({
      data: {
        responseId: response.id,
        reviewerId: reviewerUserId,
        decision: "CLARIFICATION_REQUESTED",
      },
    });
    await prisma.assessment.update({
      where: { id: submitted.id },
      data: { status: "SUBMITTED" },
    });

    const underReview = await createAssessment(vendorId, {
      ...base,
      title: "Tracking under review",
    });
    await prisma.assessment.update({
      where: { id: underReview.id },
      data: { status: "UNDER_REVIEW" },
    });

    const completedRecent = await createAssessment(vendorId, {
      ...base,
      title: "Tracking completed recent",
    });
    await prisma.assessment.update({
      where: { id: completedRecent.id },
      data: { status: "COMPLETED", completedAt: new Date() },
    });

    const completedOld = await createAssessment(vendorId, {
      ...base,
      title: "Tracking completed old",
    });
    const twoYearsAgo = new Date();
    twoYearsAgo.setFullYear(twoYearsAgo.getFullYear() - 2);
    await prisma.assessment.update({
      where: { id: completedOld.id },
      data: { status: "COMPLETED", completedAt: twoYearsAgo },
    });

    const unassigned = await createAssessment(vendorId, {
      ...base,
      reviewerId: "",
      title: "Tracking unassigned",
    });
    await prisma.assessment.update({
      where: { id: unassigned.id },
      data: { status: "IN_PROGRESS" },
    });

    const globalSummary = await getAssessmentSummary();
    expect(globalSummary.inProgress.count - before.inProgress.count).toBe(2);
    expect(
      globalSummary.inProgress.vendorCount - before.inProgress.vendorCount,
    ).toBe(1);
    expect(
      globalSummary.awaitingVendor.count - before.awaitingVendor.count,
    ).toBe(1);
    expect(globalSummary.underReview.count - before.underReview.count).toBe(2);
    expect(
      globalSummary.underReview.flaggedCount - before.underReview.flaggedCount,
    ).toBe(1);
    expect(globalSummary.completed.count - before.completed.count).toBe(1);

    const mine = await getAssessmentSummary({ reviewerId: reviewerUserId });
    expect(mine.inProgress.count).toBe(1);
    expect(mine.inProgress.vendorCount).toBe(1);
    expect(mine.awaitingVendor.count).toBe(1);
    expect(mine.awaitingVendor.oldestSentAt?.toISOString()).toBe(
      sixDaysAgo.toISOString(),
    );
    expect(mine.awaitingVendor.oldestSentDays).toBe(6);
    expect(mine.underReview.count).toBe(2);
    expect(mine.underReview.flaggedCount).toBe(1);
    expect(mine.completed.count).toBe(1);
  });

  it("computes visible-question progress and ignores empty answers", async () => {
    const assessment = await createAssessment(vendorId, {
      title: "Tracking progress",
      templateId,
      dueDate: "",
      reviewerId: "",
    });
    const { accessToken: token } = await sendAssessment(assessment.id);
    const snapshot = await prisma.assessmentQuestion.findMany({
      where: { assessmentId: assessment.id },
      select: { id: true, text: true },
    });
    const gate = snapshot.find((question) => question.text === "Gate?");
    const gated = snapshot.find(
      (question) => question.text === "Gated detail?",
    );
    const other = snapshot.find((question) => question.text === "Other?");
    if (!gate || !gated || !other) {
      throw new Error("progress questions missing");
    }

    const initial = await getAssessmentProgressByIds([assessment.id]);
    expect(initial.get(assessment.id)).toEqual({
      answered: 0,
      total: 2,
      percent: 0,
    });

    await saveResponsesForInternalUse(token, [
      {
        assessmentQuestionId: gate.id,
        value: "YES",
        isNotApplicable: false,
      },
    ]);
    const gateAnswered = await getAssessmentProgressByIds([assessment.id]);
    expect(gateAnswered.get(assessment.id)).toEqual({
      answered: 1,
      total: 3,
      percent: 33,
    });

    await saveResponsesForInternalUse(token, [
      {
        assessmentQuestionId: gate.id,
        value: "YES",
        isNotApplicable: false,
      },
      {
        assessmentQuestionId: gated.id,
        value: "",
        isNotApplicable: false,
      },
      {
        assessmentQuestionId: other.id,
        value: "   ",
        isNotApplicable: false,
      },
    ]);
    const empty = await getAssessmentProgressByIds([assessment.id]);
    expect(empty.get(assessment.id)).toEqual({
      answered: 1,
      total: 3,
      percent: 33,
    });

    await saveResponsesForInternalUse(token, [
      {
        assessmentQuestionId: gate.id,
        value: "YES",
        isNotApplicable: false,
      },
      {
        assessmentQuestionId: gated.id,
        value: "Detail",
        isNotApplicable: false,
      },
      {
        assessmentQuestionId: other.id,
        value: null,
        isNotApplicable: true,
      },
    ]);
    const complete = await getAssessmentProgressByIds([assessment.id]);
    expect(complete.get(assessment.id)).toEqual({
      answered: 3,
      total: 3,
      percent: 100,
    });
  });

  it("normalizes not-applicable answers to a null stored value", async () => {
    const assessment = await createAssessment(vendorId, {
      title: "Tracking not applicable normalization",
      templateId,
      dueDate: "",
      reviewerId: "",
    });
    const { accessToken: token } = await sendAssessment(assessment.id);
    const question = await prisma.assessmentQuestion.findFirstOrThrow({
      where: { assessmentId: assessment.id, text: "Gate?" },
      select: { id: true },
    });

    await saveResponsesForInternalUse(token, [
      {
        assessmentQuestionId: question.id,
        value: "YES",
        isNotApplicable: true,
      },
    ]);

    const response = await prisma.response.findUniqueOrThrow({
      where: { assessmentQuestionId: question.id },
      select: { value: true, isNotApplicable: true },
    });
    expect(response.isNotApplicable).toBe(true);
    expect(response.value).toBeNull();
  });

  it("tracks completedAt when finalising and clears it when reopening", async () => {
    const assessment = await createAssessment(vendorId, {
      title: "Tracking finalize",
      templateId,
      dueDate: "",
      reviewerId: reviewerUserId,
    });
    await sendAssessment(assessment.id);
    const question = await prisma.assessmentQuestion.findFirstOrThrow({
      where: { assessmentId: assessment.id, text: "Gate?" },
      select: { id: true },
    });
    const response = await prisma.response.create({
      data: {
        assessmentId: assessment.id,
        assessmentQuestionId: question.id,
        value: "YES",
        isNotApplicable: false,
      },
    });
    await prisma.answerReview.create({
      data: {
        responseId: response.id,
        reviewerId: reviewerUserId,
        decision: "APPROVED",
      },
    });
    await prisma.assessment.update({
      where: { id: assessment.id },
      data: { status: "UNDER_REVIEW" },
    });

    const finalized = await finalizeAssessment(assessment.id);
    expect(finalized.ok).toBe(true);
    const completed = await prisma.assessment.findUnique({
      where: { id: assessment.id },
      select: { status: true, completedAt: true },
    });
    expect(completed?.status).toBe("COMPLETED");
    expect(completed?.completedAt).toBeInstanceOf(Date);

    expect(await reopenReview(assessment.id)).toBe(true);
    const reopened = await prisma.assessment.findUnique({
      where: { id: assessment.id },
      select: { status: true, completedAt: true },
    });
    expect(reopened?.status).toBe("UNDER_REVIEW");
    expect(reopened?.completedAt).toBeNull();
    expect(await reopenReview(assessment.id)).toBe(false);

    await prisma.assessment.update({
      where: { id: assessment.id },
      data: { status: "SUBMITTED" },
    });
    const sentBack = await sendBackToVendor(assessment.id);
    expect(sentBack).toBe(true);
    const returned = await prisma.assessment.findUnique({
      where: { id: assessment.id },
      select: { status: true, completedAt: true },
    });
    expect(returned?.status).toBe("IN_PROGRESS");
    expect(returned?.completedAt).toBeNull();
  });

  it("applies reviewer and overdue filters to export queries", async () => {
    const mine = await listAssessmentsForExport({
      query: "Tracking",
      reviewerId: reviewerUserId,
    });
    expect(mine.length).toBeGreaterThan(0);
    expect(
      mine.every((assessment) => assessment.reviewerId === reviewerUserId),
    ).toBe(true);

    const allTracking = await listAssessmentsForExport({ query: "Tracking" });
    expect(
      allTracking.some((assessment) => assessment.reviewerId === null),
    ).toBe(true);

    const overdueSent = await listAssessmentsForExport({
      query: "Tracking awaiting",
      overdue: true,
      status: "SENT",
    });
    expect(overdueSent.map((assessment) => assessment.title)).toEqual([
      "Tracking awaiting",
    ]);

    const overdueCompleted = await listAssessmentsForExport({
      query: "Tracking awaiting",
      overdue: true,
      status: "COMPLETED",
    });
    expect(overdueCompleted).toHaveLength(0);
  });
});

describe("assessment send guards (integration)", () => {
  it("refuses to send an assessment for a published template with no questions", async () => {
    const suffix = Date.now();
    const template = await prisma.template.create({
      data: {
        name: `P3 Empty Send Template ${suffix}`,
        description: "",
        status: "PUBLISHED",
        version: 1,
      },
      select: { id: true },
    });
    const vendor = await createVendor({
      name: `P3 Empty Send Vendor ${suffix}`,
      contactName: "",
      contactEmail: "empty-send@example.test",
      tier: "",
      website: "",
      notes: "",
    });
    try {
      const assessment = await createAssessment(vendor.id, {
        title: "Empty template send",
        templateId: template.id,
        dueDate: "",
        reviewerId: "",
      });

      await expect(sendAssessment(assessment.id)).rejects.toThrow(
        "Template has no questions",
      );
    } finally {
      await prisma.vendor.deleteMany({ where: { id: vendor.id } });
      await prisma.template.deleteMany({ where: { id: template.id } });
    }
  });
});
