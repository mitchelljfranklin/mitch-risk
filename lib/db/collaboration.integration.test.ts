import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  createAssessment,
  getAssessmentByToken,
  revokeAssessmentToken,
  saveResponsesForInternalUse,
  sendAssessment,
  submitAssessment,
} from "@/lib/db/assessments";
import {
  applyReviewDecision,
  finalizeAssessment,
  markUnderReview,
  reopenReview,
  sendBackToVendor,
  setReviewDecision,
} from "@/lib/db/collaboration";
import {
  addQuestion,
  addSection,
  createTemplate,
  publishTemplate,
} from "@/lib/db/templates";
import { createVendor } from "@/lib/db/vendors";
import { ensureSystemRoles, getRoleByName } from "@/lib/db/roles";
import { prisma } from "@/lib/prisma";
import { SYSTEM_ROLE_NAMES } from "@/lib/permissions";
import { type QuestionInput } from "@/lib/schemas/template";

const VENDOR_NAME = "P18 Collab Vendor";
const TEMPLATE_NAME = "P18 Collab Template";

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

async function getOrCreateReviewer(): Promise<string> {
  const existing = await prisma.user.findFirst({
    where: { email: "p18-test-reviewer@example.test" },
  });
  if (existing) return existing.id;
  await ensureSystemRoles();
  const reviewerRole = await getRoleByName(SYSTEM_ROLE_NAMES.REVIEWER);
  if (!reviewerRole) throw new Error("reviewer role not found");
  const created = await prisma.user.create({
    data: {
      email: "p18-test-reviewer@example.test",
      name: "Test Reviewer",
      passwordHash: "",
      roleId: reviewerRole.id,
    },
  });
  return created.id;
}

async function cleanup() {
  await prisma.vendor.deleteMany({ where: { name: VENDOR_NAME } });
  await prisma.vendor.deleteMany({ where: { name: VENDOR_NAME + " 2" } });
  await prisma.vendor.deleteMany({ where: { name: VENDOR_NAME + " 3" } });
  await prisma.vendor.deleteMany({ where: { name: VENDOR_NAME + " 4" } });
  await prisma.vendor.deleteMany({ where: { name: VENDOR_NAME + " Hidden" } });
  await prisma.vendor.deleteMany({ where: { name: VENDOR_NAME + " Race" } });
  await prisma.vendor.deleteMany({ where: { name: VENDOR_NAME + " Empty" } });
  await prisma.vendor.deleteMany({ where: { name: VENDOR_NAME + " Reopen" } });
  await prisma.vendor.deleteMany({
    where: { name: VENDOR_NAME + " Duplicate" },
  });
  await prisma.vendor.deleteMany({ where: { name: VENDOR_NAME + " N/A" } });
  await prisma.template.deleteMany({ where: { name: TEMPLATE_NAME + " N/A" } });
  await prisma.template.deleteMany({ where: { name: TEMPLATE_NAME } });
  await prisma.template.deleteMany({ where: { name: TEMPLATE_NAME + " 2" } });
  await prisma.template.deleteMany({ where: { name: TEMPLATE_NAME + " 3" } });
  await prisma.template.deleteMany({ where: { name: TEMPLATE_NAME + " 4" } });
  await prisma.template.deleteMany({
    where: { name: TEMPLATE_NAME + " Hidden" },
  });
  await prisma.template.deleteMany({
    where: { name: TEMPLATE_NAME + " Empty" },
  });
  await prisma.user.deleteMany({
    where: { email: "p18-test-reviewer@example.test" },
  });
}

beforeAll(cleanup);

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

describe("collaboration finalize and reopen (integration)", () => {
  it("rejects finalizing an unsent empty assessment", async () => {
    const template = await createTemplate({
      name: TEMPLATE_NAME + " Empty",
      description: "",
    });
    const section = await addSection(template.id, "Section");
    await addQuestion(
      section.id,
      buildQuestion({ text: "Q1?", type: "YES_NO", expectedAnswer: "YES" }),
    );
    await publishTemplate(template.id);
    const vendor = await createVendor({
      name: VENDOR_NAME + " Empty",
      contactName: "",
      contactEmail: "collab-empty@example.test",
      tier: "",
      website: "",
      notes: "",
    });
    try {
      const draft = await createAssessment(vendor.id, {
        title: "Empty draft",
        templateId: template.id,
        dueDate: "",
        reviewerId: "",
      });
      expect(await finalizeAssessment(draft.id)).toEqual({
        ok: false,
        missing: 0,
      });
      expect(await reopenReview(draft.id)).toBe(false);
      const unchanged = await prisma.assessment.findUniqueOrThrow({
        where: { id: draft.id },
      });
      expect(unchanged.status).toBe("DRAFT");

      await prisma.assessment.update({
        where: { id: draft.id },
        data: { status: "UNDER_REVIEW" },
      });
      expect(await finalizeAssessment(draft.id)).toEqual({
        ok: false,
        missing: 0,
        reason: "unanswered",
      });
      const stillUnderReview = await prisma.assessment.findUniqueOrThrow({
        where: { id: draft.id },
      });
      expect(stillUnderReview.status).toBe("UNDER_REVIEW");
    } finally {
      await prisma.vendor.deleteMany({ where: { id: vendor.id } });
      await prisma.template.deleteMany({ where: { id: template.id } });
    }
  });

  it("only reopens completed assessments", async () => {
    const vendor = await createVendor({
      name: VENDOR_NAME + " Reopen",
      contactName: "",
      contactEmail: "collab-reopen@example.test",
      tier: "",
      website: "",
      notes: "",
    });
    try {
      for (const status of [
        "DRAFT",
        "SENT",
        "IN_PROGRESS",
        "SUBMITTED",
        "UNDER_REVIEW",
      ] as const) {
        const assessment = await prisma.assessment.create({
          data: {
            vendorId: vendor.id,
            title: `Status ${status}`,
            status,
          },
          select: { id: true },
        });
        expect(await reopenReview(assessment.id)).toBe(false);
        const unchanged = await prisma.assessment.findUniqueOrThrow({
          where: { id: assessment.id },
        });
        expect(unchanged.status).toBe(status);
      }

      const completed = await prisma.assessment.create({
        data: {
          vendorId: vendor.id,
          title: "Completed assessment",
          status: "COMPLETED",
          completedAt: new Date(),
        },
        select: { id: true },
      });
      expect(await reopenReview(completed.id)).toBe(true);
      const reopened = await prisma.assessment.findUniqueOrThrow({
        where: { id: completed.id },
      });
      expect(reopened.status).toBe("UNDER_REVIEW");
      expect(reopened.completedAt).toBeNull();
    } finally {
      await prisma.vendor.deleteMany({ where: { id: vendor.id } });
    }
  });

  it("blocks finalize when answers are unreviewed", async () => {
    const template = await createTemplate({
      name: TEMPLATE_NAME,
      description: "",
    });
    const section = await addSection(template.id, "Section");
    await addQuestion(
      section.id,
      buildQuestion({ text: "Q1?", type: "YES_NO", expectedAnswer: "YES" }),
    );
    await addQuestion(
      section.id,
      buildQuestion({ text: "Q2?", type: "FREE_TEXT" }),
    );
    await publishTemplate(template.id);

    const vendor = await createVendor({
      name: VENDOR_NAME,
      contactName: "",
      contactEmail: "collab@example.test",
      tier: "",
      website: "",
      notes: "",
    });
    const assessment = await createAssessment(vendor.id, {
      title: "Collab assessment",
      templateId: template.id,
      dueDate: "",
      reviewerId: "",
    });
    const { accessToken: token } = await sendAssessment(assessment.id);

    const portal = await getAssessmentByToken(token);
    if (!portal) throw new Error("portal not found");

    for (const question of portal.questions) {
      await saveResponsesForInternalUse(token, [
        {
          assessmentQuestionId: question.id,
          value: question.type === "YES_NO" ? "YES" : "text",
          isNotApplicable: false,
        },
      ]);
    }
    await submitAssessment(token);

    const result = await finalizeAssessment(assessment.id);
    expect(result.ok).toBe(false);
    expect(result.missing).toBeGreaterThan(0);
  });

  it("serializes finalize and review decisions and rejects decisions after completion", async () => {
    const vendor = await createVendor({
      name: VENDOR_NAME + " Race",
      contactName: "",
      contactEmail: "collab-race@example.test",
      tier: "",
      website: "",
      notes: "",
    });
    const assessment = await prisma.assessment.create({
      data: {
        vendorId: vendor.id,
        title: "Concurrent finalize and review",
        status: "SUBMITTED",
      },
    });
    const question = await prisma.assessmentQuestion.create({
      data: {
        assessmentId: assessment.id,
        sectionTitle: "General",
        text: "Concurrent question?",
        type: "YES_NO",
        riskWeight: "HIGH",
        required: true,
        order: 0,
      },
    });
    const response = await prisma.response.create({
      data: {
        assessmentId: assessment.id,
        assessmentQuestionId: question.id,
        value: "YES",
        isNotApplicable: false,
      },
    });
    const reviewerId = await getOrCreateReviewer();

    const [firstFinalize, applied] = await Promise.all([
      finalizeAssessment(assessment.id),
      applyReviewDecision({
        assessmentId: assessment.id,
        responseId: response.id,
        reviewerId,
        reviewerName: "Test Reviewer",
        decision: "APPROVED",
      }),
    ]);
    expect(applied).toBe(true);
    if (!firstFinalize.ok) {
      expect(await finalizeAssessment(assessment.id)).toEqual({
        ok: true,
        missing: 0,
      });
    }
    const completed = await prisma.assessment.findUniqueOrThrow({
      where: { id: assessment.id },
    });
    expect(completed.status).toBe("COMPLETED");

    const lateDecision = await applyReviewDecision({
      assessmentId: assessment.id,
      responseId: response.id,
      reviewerId,
      reviewerName: "Test Reviewer",
      decision: "CLARIFICATION_REQUESTED",
      note: "Too late",
    });
    expect(lateDecision).toBe(false);
    const review = await prisma.answerReview.findUniqueOrThrow({
      where: { responseId: response.id },
    });
    expect(review.decision).toBe("APPROVED");
  });

  it("does not duplicate vendor-visible comments on repeat review decisions", async () => {
    const vendor = await createVendor({
      name: VENDOR_NAME + " Duplicate",
      contactName: "",
      contactEmail: "collab-duplicate@example.test",
      tier: "",
      website: "",
      notes: "",
    });
    const assessment = await prisma.assessment.create({
      data: {
        vendorId: vendor.id,
        title: "Repeat review comments",
        status: "SUBMITTED",
      },
    });
    const question = await prisma.assessmentQuestion.create({
      data: {
        assessmentId: assessment.id,
        sectionTitle: "General",
        text: "Repeat question?",
        type: "YES_NO",
        riskWeight: "HIGH",
        required: true,
        order: 0,
      },
    });
    const response = await prisma.response.create({
      data: {
        assessmentId: assessment.id,
        assessmentQuestionId: question.id,
        value: "YES",
        isNotApplicable: false,
      },
    });
    const reviewerId = await getOrCreateReviewer();
    const applyDecision = (decision: string, note: string) =>
      applyReviewDecision({
        assessmentId: assessment.id,
        responseId: response.id,
        reviewerId,
        reviewerName: "Test Reviewer",
        decision,
        note,
        previousReviewComment: ({
          decision: previousDecision,
          note: previousNote,
        }) => `Previous ${previousDecision}: ${previousNote}`,
      });
    const vendorCommentBodies = async () => {
      const comments = await prisma.comment.findMany({
        where: { assessmentId: assessment.id, visibility: "VENDOR" },
        orderBy: { createdAt: "asc" },
      });
      return comments.map((comment) => comment.body);
    };

    expect(await applyDecision("CLARIFICATION_REQUESTED", "Need MFA")).toBe(
      true,
    );
    expect(await vendorCommentBodies()).toEqual([]);
    expect(await applyDecision("CLARIFICATION_REQUESTED", "Need MFA")).toBe(
      true,
    );
    expect(await vendorCommentBodies()).toEqual([]);

    expect(
      await applyDecision("CLARIFICATION_REQUESTED", "Need MFA and logs"),
    ).toBe(true);
    expect(await vendorCommentBodies()).toEqual([
      "Previous CLARIFICATION_REQUESTED: Need MFA",
    ]);
    expect(
      await applyDecision("CLARIFICATION_REQUESTED", "Need MFA and logs"),
    ).toBe(true);
    expect(await vendorCommentBodies()).toEqual([
      "Previous CLARIFICATION_REQUESTED: Need MFA",
    ]);

    expect(await applyDecision("APPROVED", "Looks good")).toBe(true);
    expect(await vendorCommentBodies()).toEqual([
      "Previous CLARIFICATION_REQUESTED: Need MFA",
      "Previous CLARIFICATION_REQUESTED: Need MFA and logs",
    ]);
  });

  it("ignores unreviewed hidden conditional responses when finalizing", async () => {
    const template = await createTemplate({
      name: TEMPLATE_NAME + " Hidden",
      description: "",
    });
    const section = await addSection(template.id, "Section");
    const gateQuestion = await addQuestion(
      section.id,
      buildQuestion({ text: "Gate?", type: "YES_NO", expectedAnswer: "YES" }),
    );
    await addQuestion(
      section.id,
      buildQuestion({
        text: "Hidden follow-up?",
        type: "FREE_TEXT",
        required: false,
        conditionalLogic: {
          match: "all",
          rules: [
            { questionId: gateQuestion.id, operator: "equals", value: "YES" },
          ],
        },
      }),
    );
    await publishTemplate(template.id);

    const vendor = await createVendor({
      name: VENDOR_NAME + " Hidden",
      contactName: "",
      contactEmail: "collab-hidden@example.test",
      tier: "",
      website: "",
      notes: "",
    });
    const assessment = await createAssessment(vendor.id, {
      title: "Collab assessment hidden",
      templateId: template.id,
      dueDate: "",
      reviewerId: "",
    });
    const { accessToken: token } = await sendAssessment(assessment.id);
    const portal = await getAssessmentByToken(token);
    if (!portal) throw new Error("portal not found");
    const gate = portal.questions.find((question) => question.text === "Gate?");
    const hidden = portal.questions.find(
      (question) => question.text === "Hidden follow-up?",
    );
    if (!gate || !hidden) throw new Error("questions not found");

    await saveResponsesForInternalUse(token, [
      {
        assessmentQuestionId: gate.id,
        value: "NO",
        isNotApplicable: false,
      },
      {
        assessmentQuestionId: hidden.id,
        value: "Stale answer",
        isNotApplicable: false,
      },
    ]);
    expect((await submitAssessment(token)).ok).toBe(true);

    const gateResponse = await prisma.response.findUniqueOrThrow({
      where: { assessmentQuestionId: gate.id },
    });
    const reviewerId = await getOrCreateReviewer();
    await setReviewDecision({
      responseId: gateResponse.id,
      reviewerId,
      decision: "APPROVED",
    });

    expect(await finalizeAssessment(assessment.id)).toEqual({
      ok: true,
      missing: 0,
    });
    const finalized = await prisma.assessment.findUniqueOrThrow({
      where: { id: assessment.id },
    });
    expect(finalized.status).toBe("COMPLETED");
  });

  it("finalizes successfully when all answers are approved", async () => {
    const template = await createTemplate({
      name: TEMPLATE_NAME + " 2",
      description: "",
    });
    const section = await addSection(template.id, "Section");
    await addQuestion(
      section.id,
      buildQuestion({ text: "Q1?", type: "YES_NO", expectedAnswer: "YES" }),
    );
    await publishTemplate(template.id);

    const vendor = await createVendor({
      name: VENDOR_NAME + " 2",
      contactName: "",
      contactEmail: "collab2@example.test",
      tier: "",
      website: "",
      notes: "",
    });
    const assessment = await createAssessment(vendor.id, {
      title: "Collab assessment 2",
      templateId: template.id,
      dueDate: "",
      reviewerId: "",
    });
    const { accessToken: token } = await sendAssessment(assessment.id);

    const portal = await getAssessmentByToken(token);
    if (!portal) throw new Error("portal not found");

    const q = portal.questions[0];
    await saveResponsesForInternalUse(token, [
      {
        assessmentQuestionId: q.id,
        value: "YES",
        isNotApplicable: false,
      },
    ]);
    await submitAssessment(token);

    const responses = await prisma.response.findMany({
      where: { assessmentId: assessment.id },
    });

    for (const response of responses) {
      const reviewerId = await getOrCreateReviewer();
      await setReviewDecision({
        responseId: response.id,
        reviewerId,
        decision: "APPROVED",
      });
    }

    const result = await finalizeAssessment(assessment.id);
    expect(result.ok).toBe(true);

    const updated = await prisma.assessment.findUniqueOrThrow({
      where: { id: assessment.id },
    });
    expect(updated.status).toBe("COMPLETED");

    await prisma.vendor.deleteMany({ where: { name: VENDOR_NAME + " 2" } });
    await prisma.template.deleteMany({
      where: { name: TEMPLATE_NAME + " 2" },
    });
  });

  it("ignores saved-but-unanswered responses when finalizing", async () => {
    const template = await createTemplate({
      name: TEMPLATE_NAME + " 4",
      description: "",
    });
    const section = await addSection(template.id, "Section");
    await addQuestion(
      section.id,
      buildQuestion({ text: "Q1?", type: "YES_NO", expectedAnswer: "YES" }),
    );
    await addQuestion(
      section.id,
      buildQuestion({ text: "Q2?", type: "FREE_TEXT", required: false }),
    );
    await publishTemplate(template.id);

    const vendor = await createVendor({
      name: VENDOR_NAME + " 4",
      contactName: "",
      contactEmail: "collab4@example.test",
      tier: "",
      website: "",
      notes: "",
    });
    const assessment = await createAssessment(vendor.id, {
      title: "Collab assessment 4",
      templateId: template.id,
      dueDate: "",
      reviewerId: "",
    });
    const { accessToken: token } = await sendAssessment(assessment.id);

    const portal = await getAssessmentByToken(token);
    if (!portal) throw new Error("portal not found");
    const answerableQuestion = portal.questions.find(
      (question) => question.type === "YES_NO",
    );
    const optionalQuestion = portal.questions.find(
      (question) => question.type === "FREE_TEXT",
    );
    if (!answerableQuestion || !optionalQuestion) {
      throw new Error("questions not found");
    }
    await saveResponsesForInternalUse(token, [
      {
        assessmentQuestionId: answerableQuestion.id,
        value: "YES",
        isNotApplicable: false,
      },
      {
        assessmentQuestionId: optionalQuestion.id,
        value: null,
        isNotApplicable: false,
      },
    ]);
    await submitAssessment(token);

    const responses = await prisma.response.findMany({
      where: { assessmentId: assessment.id },
    });
    const savedResponse = responses.find(
      (response) => response.assessmentQuestionId === answerableQuestion.id,
    );
    if (!savedResponse) throw new Error("saved response not found");
    const reviewerId = await getOrCreateReviewer();
    await setReviewDecision({
      responseId: savedResponse.id,
      reviewerId,
      decision: "APPROVED",
    });

    const result = await finalizeAssessment(assessment.id);
    expect(result).toEqual({ ok: true, missing: 0 });
  });

  it("finalizes an assessment whose answers are all not applicable", async () => {
    const template = await createTemplate({
      name: TEMPLATE_NAME + " N/A",
      description: "",
    });
    const section = await addSection(template.id, "Section");
    await addQuestion(
      section.id,
      buildQuestion({
        text: "Q1?",
        type: "YES_NO",
        riskWeight: "MEDIUM",
        required: false,
        expectedAnswer: "YES",
      }),
    );
    await publishTemplate(template.id);
    const vendor = await createVendor({
      name: VENDOR_NAME + " N/A",
      contactName: "",
      contactEmail: "collab-na@example.test",
      tier: "",
      website: "",
      notes: "",
    });
    const assessment = await createAssessment(vendor.id, {
      title: "Collab assessment N/A",
      templateId: template.id,
      dueDate: "",
      reviewerId: "",
    });
    const { accessToken: token } = await sendAssessment(assessment.id);
    const portal = await getAssessmentByToken(token);
    if (!portal) throw new Error("portal not found");

    await saveResponsesForInternalUse(token, [
      {
        assessmentQuestionId: portal.questions[0].id,
        value: null,
        isNotApplicable: true,
      },
    ]);
    const submitted = await submitAssessment(token);
    expect(submitted.ok).toBe(true);

    const result = await finalizeAssessment(assessment.id);
    expect(result).toEqual({ ok: true, missing: 0 });

    const blankAssessment = await createAssessment(vendor.id, {
      title: "Collab assessment blank",
      templateId: template.id,
      dueDate: "",
      reviewerId: "",
    });
    const { accessToken: blankToken } = await sendAssessment(
      blankAssessment.id,
    );
    const blankPortal = await getAssessmentByToken(blankToken);
    if (!blankPortal) throw new Error("portal not found");
    await saveResponsesForInternalUse(blankToken, [
      {
        assessmentQuestionId: blankPortal.questions[0].id,
        value: null,
        isNotApplicable: false,
      },
    ]);
    expect(await submitAssessment(blankToken)).toMatchObject({ ok: true });
    expect(await finalizeAssessment(blankAssessment.id)).toEqual({
      ok: false,
      missing: 0,
      reason: "unanswered",
    });
  });

  it("send back to vendor and reopen review transition correctly", async () => {
    const template = await createTemplate({
      name: TEMPLATE_NAME + " 3",
      description: "",
    });
    const section = await addSection(template.id, "Section");
    await addQuestion(
      section.id,
      buildQuestion({ text: "Q1?", type: "YES_NO", expectedAnswer: "YES" }),
    );
    await publishTemplate(template.id);

    const vendor = await createVendor({
      name: VENDOR_NAME + " 3",
      contactName: "",
      contactEmail: "collab3@example.test",
      tier: "",
      website: "",
      notes: "",
    });
    const assessment = await createAssessment(vendor.id, {
      title: "Collab assessment 3",
      templateId: template.id,
      dueDate: "",
      reviewerId: "",
    });
    const { accessToken: token } = await sendAssessment(assessment.id);

    const portal = await getAssessmentByToken(token);
    if (!portal) throw new Error("portal not found");

    await saveResponsesForInternalUse(token, [
      {
        assessmentQuestionId: portal.questions[0].id,
        value: "YES",
        isNotApplicable: false,
      },
    ]);
    await submitAssessment(token);

    // First review decision moves SUBMITTED -> UNDER_REVIEW.
    await markUnderReview(assessment.id);
    const underReview = await prisma.assessment.findUniqueOrThrow({
      where: { id: assessment.id },
    });
    expect(underReview.status).toBe("UNDER_REVIEW");

    const responses = await prisma.response.findMany({
      where: { assessmentId: assessment.id },
    });
    for (const response of responses) {
      const reviewerId = await getOrCreateReviewer();
      await setReviewDecision({
        responseId: response.id,
        reviewerId,
        decision: "APPROVED",
      });
    }
    await finalizeAssessment(assessment.id);

    // Reopen review returns COMPLETED -> UNDER_REVIEW without touching the portal.
    expect(await reopenReview(assessment.id)).toBe(true);
    const reopened = await prisma.assessment.findUniqueOrThrow({
      where: { id: assessment.id },
    });
    expect(reopened.status).toBe("UNDER_REVIEW");

    // Send back to vendor reopens the portal (IN_PROGRESS) and extends the token.
    await sendBackToVendor(assessment.id);
    const sentBack = await prisma.assessment.findUniqueOrThrow({
      where: { id: assessment.id },
    });
    expect(sentBack.status).toBe("IN_PROGRESS");
    expect(sentBack.tokenExpiresAt).not.toBeNull();

    // A vendor edit invalidates the reviewer approval for that answer.
    await saveResponsesForInternalUse(token, [
      {
        assessmentQuestionId: responses[0].assessmentQuestionId,
        value: "NO",
        isNotApplicable: false,
      },
    ]);
    const invalidatedReview = await prisma.answerReview.findUnique({
      where: { responseId: responses[0].id },
    });
    expect(invalidatedReview).toBeNull();

    // Sending back an assessment that is no longer submitted is a no-op.
    expect(await sendBackToVendor(assessment.id)).toBe(false);

    await prisma.assessment.update({
      where: { id: assessment.id },
      data: { status: "SUBMITTED" },
    });
    await revokeAssessmentToken(assessment.id);
    expect(
      await sendBackToVendor(assessment.id, 30, { requireUsableToken: true }),
    ).toBe(false);
    const notSentBack = await prisma.assessment.findUniqueOrThrow({
      where: { id: assessment.id },
      select: { status: true },
    });
    expect(notSentBack.status).toBe("SUBMITTED");

    await prisma.vendor.deleteMany({ where: { name: VENDOR_NAME + " 3" } });
    await prisma.template.deleteMany({
      where: { name: TEMPLATE_NAME + " 3" },
    });
  });
});
