import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const workflowMocks = vi.hoisted(() => ({
  logAudit: vi.fn(),
  revalidatePath: vi.fn(),
  actorId: "",
  roleId: "",
}));

vi.mock("@/lib/auth", () => ({
  requirePermission: vi.fn(async () => ({
    id: workflowMocks.actorId,
    roleId: workflowMocks.roleId,
    permissions: [],
  })),
  getCurrentUser: vi.fn(async () => ({ id: workflowMocks.actorId })),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
}));

vi.mock("next/cache", () => ({
  revalidatePath: workflowMocks.revalidatePath,
}));

vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
}));

vi.mock("@/lib/db/audit", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/audit")>();
  return {
    ...actual,
    logAudit: workflowMocks.logAudit,
  };
});

import {
  addCommentAction,
  finalizeWithStateAction,
  reopenReviewAction,
  reviewAction,
} from "@/lib/actions/collaboration";
import {
  deleteAssessmentAction,
  extendAssessmentAction,
  regenerateAssessmentAction,
  revokeAssessmentAction,
  updateAssessmentAction,
} from "@/lib/actions/assessments";
import { AUDIT_ACTIONS } from "@/lib/db/audit";
import { prisma } from "@/lib/prisma";

const PREFIX = "assessment-workflow-actions-test";
let vendorId = "";
let actorId = "";
let roleId = "";

function formDataWith(fields: Record<string, string>) {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    formData.set(key, value);
  }
  return formData;
}

beforeAll(async () => {
  const role = await prisma.role.create({
    data: { name: `${PREFIX} Role`, permissions: [] },
    select: { id: true },
  });
  roleId = role.id;
  const actor = await prisma.user.create({
    data: {
      name: "Workflow Test Actor",
      email: `${PREFIX}@example.test`,
      passwordHash: "not-used-in-this-test",
      roleId,
    },
    select: { id: true },
  });
  actorId = actor.id;
  workflowMocks.actorId = actorId;
  workflowMocks.roleId = roleId;
  const vendor = await prisma.vendor.create({
    data: {
      name: `${PREFIX} Vendor`,
      contactEmail: "assessment-workflow@example.test",
    },
    select: { id: true },
  });
  vendorId = vendor.id;
});

beforeEach(() => {
  workflowMocks.logAudit.mockReset();
  workflowMocks.revalidatePath.mockReset();
});

afterAll(async () => {
  await prisma.vendor.deleteMany({ where: { id: vendorId } });
  await prisma.user.deleteMany({ where: { id: actorId } });
  await prisma.role.deleteMany({ where: { id: roleId } });
  await prisma.$disconnect();
});

describe("assessment workflow actions", () => {
  it("only lets updateAssessmentAction edit draft assessments", async () => {
    const draft = await prisma.assessment.create({
      data: {
        vendorId,
        title: "Draft title",
        status: "DRAFT",
      },
    });
    const updated = await updateAssessmentAction(
      undefined,
      formDataWith({
        assessmentId: draft.id,
        title: "Updated draft title",
        dueDate: "2030-01-15",
      }),
    );
    expect(updated).toEqual({ ok: true, message: "saved" });
    const savedDraft = await prisma.assessment.findUniqueOrThrow({
      where: { id: draft.id },
    });
    expect(savedDraft.title).toBe("Updated draft title");
    expect(savedDraft.dueDate?.toISOString().slice(0, 10)).toBe("2030-01-15");

    const sent = await prisma.assessment.create({
      data: {
        vendorId,
        title: "Sent title",
        status: "SENT",
      },
    });
    const rejected = await updateAssessmentAction(
      undefined,
      formDataWith({
        assessmentId: sent.id,
        title: "Tampered title",
        dueDate: "",
      }),
    );
    expect(rejected).toEqual({ ok: false, message: "invalidInput" });
    const unchangedSent = await prisma.assessment.findUniqueOrThrow({
      where: { id: sent.id },
    });
    expect(unchangedSent.title).toBe("Sent title");

    const missing = await updateAssessmentAction(
      undefined,
      formDataWith({
        assessmentId: "missing-assessment-id",
        title: "Missing",
        dueDate: "",
      }),
    );
    expect(missing).toEqual({ ok: false, message: "invalidInput" });
  });

  it("deletes assessments before recording the delete audit and skips missing ids", async () => {
    await expect(
      deleteAssessmentAction(
        formDataWith({ assessmentId: "missing-assessment-id" }),
      ),
    ).resolves.toBeUndefined();
    expect(workflowMocks.logAudit).not.toHaveBeenCalled();

    const draft = await prisma.assessment.create({
      data: {
        vendorId,
        title: "Assessment to delete",
        status: "DRAFT",
      },
    });
    workflowMocks.logAudit.mockImplementationOnce(async () => {
      const remaining = await prisma.assessment.findUnique({
        where: { id: draft.id },
      });
      expect(remaining).toBeNull();
    });

    await deleteAssessmentAction(formDataWith({ assessmentId: draft.id }));

    expect(workflowMocks.logAudit).toHaveBeenCalledWith(
      actorId,
      AUDIT_ACTIONS.DELETE_ASSESSMENT,
      "Assessment",
      draft.id,
      undefined,
      "Assessment to delete",
    );
    expect(
      await prisma.assessment.findUnique({ where: { id: draft.id } }),
    ).toBeNull();
  });

  it("treats missing assessment token mutations as no-ops without auditing", async () => {
    const form = formDataWith({ assessmentId: "missing-assessment-id" });
    await expect(revokeAssessmentAction(form)).resolves.toBeUndefined();
    await expect(extendAssessmentAction(form)).resolves.toBeUndefined();
    await expect(regenerateAssessmentAction(form)).resolves.toBeUndefined();
    expect(workflowMocks.logAudit).not.toHaveBeenCalled();
    expect(workflowMocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("revokes, extends, and regenerates assessment portal tokens", async () => {
    const revokedAssessment = await prisma.assessment.create({
      data: {
        vendorId,
        title: "Revoke token assessment",
        status: "SENT",
        accessToken: "legacy-access-token",
        tokenHash: "legacy-token-hash",
      },
    });
    await revokeAssessmentAction(
      formDataWith({ assessmentId: revokedAssessment.id }),
    );
    const revoked = await prisma.assessment.findUniqueOrThrow({
      where: { id: revokedAssessment.id },
    });
    expect(revoked.accessToken).toBeNull();
    expect(revoked.tokenHash).toBeNull();
    expect(workflowMocks.logAudit).toHaveBeenCalledWith(
      actorId,
      AUDIT_ACTIONS.REVOKE_ASSESSMENT,
      "Assessment",
      revokedAssessment.id,
    );
    expect(workflowMocks.revalidatePath).toHaveBeenCalledWith(
      `/assessments/${revokedAssessment.id}`,
    );

    const expiredAssessment = await prisma.assessment.create({
      data: {
        vendorId,
        title: "Extend token assessment",
        status: "SENT",
        tokenExpiresAt: new Date(Date.now() - 60_000),
      },
    });
    const beforeExtend = Date.now();
    await extendAssessmentAction(
      formDataWith({ assessmentId: expiredAssessment.id }),
    );
    const extended = await prisma.assessment.findUniqueOrThrow({
      where: { id: expiredAssessment.id },
    });
    expect(extended.tokenExpiresAt!.getTime()).toBeGreaterThan(
      beforeExtend + 29 * 24 * 60 * 60 * 1000,
    );
    expect(workflowMocks.logAudit).toHaveBeenCalledWith(
      actorId,
      AUDIT_ACTIONS.EXTEND_ASSESSMENT,
      "Assessment",
      expiredAssessment.id,
    );
    expect(workflowMocks.revalidatePath).toHaveBeenCalledWith(
      `/assessments/${expiredAssessment.id}`,
    );

    const regeneratedAssessment = await prisma.assessment.create({
      data: {
        vendorId,
        title: "Regenerate token assessment",
        status: "SENT",
        accessToken: "old-access-token",
        tokenHash: "old-token-hash",
        tokenExpiresAt: new Date(Date.now() - 60_000),
      },
    });
    await regenerateAssessmentAction(
      formDataWith({ assessmentId: regeneratedAssessment.id }),
    );
    const regenerated = await prisma.assessment.findUniqueOrThrow({
      where: { id: regeneratedAssessment.id },
    });
    expect(regenerated.accessToken).not.toBe("old-access-token");
    expect(regenerated.accessToken).not.toBeNull();
    expect(regenerated.tokenHash).not.toBe("old-token-hash");
    expect(regenerated.tokenHash).not.toBeNull();
    expect(regenerated.tokenExpiresAt!.getTime()).toBeGreaterThan(Date.now());
    expect(workflowMocks.logAudit).toHaveBeenCalledWith(
      actorId,
      AUDIT_ACTIONS.REGENERATE_ASSESSMENT,
      "Assessment",
      regeneratedAssessment.id,
    );
    expect(workflowMocks.revalidatePath).toHaveBeenCalledWith(
      `/assessments/${regeneratedAssessment.id}`,
    );
  });

  it("only reopens completed assessments and audits the transition", async () => {
    const sent = await prisma.assessment.create({
      data: {
        vendorId,
        title: "Sent assessment",
        status: "SENT",
      },
    });
    await reopenReviewAction(formDataWith({ assessmentId: sent.id }));
    const unchangedSent = await prisma.assessment.findUniqueOrThrow({
      where: { id: sent.id },
    });
    expect(unchangedSent.status).toBe("SENT");
    expect(workflowMocks.logAudit).not.toHaveBeenCalled();

    const completed = await prisma.assessment.create({
      data: {
        vendorId,
        title: "Completed assessment",
        status: "COMPLETED",
        completedAt: new Date(),
      },
    });
    await reopenReviewAction(formDataWith({ assessmentId: completed.id }));
    const reopened = await prisma.assessment.findUniqueOrThrow({
      where: { id: completed.id },
    });
    expect(reopened.status).toBe("UNDER_REVIEW");
    expect(reopened.completedAt).toBeNull();
    expect(workflowMocks.logAudit).toHaveBeenCalledWith(
      actorId,
      AUDIT_ACTIONS.REOPEN_REVIEW,
      "Assessment",
      completed.id,
    );
  });

  it("only reviews responses and comments on questions within submitted assessments", async () => {
    const draft = await prisma.assessment.create({
      data: {
        vendorId,
        title: "Draft for review guard",
        status: "DRAFT",
        questions: {
          create: {
            sectionTitle: "General",
            text: "Draft question",
            type: "YES_NO",
            riskWeight: "MEDIUM",
            required: true,
            controlIds: [],
            order: 0,
          },
        },
      },
      include: { questions: true },
    });
    const submitted = await prisma.assessment.create({
      data: {
        vendorId,
        title: "Submitted for review",
        status: "SUBMITTED",
        questions: {
          create: {
            sectionTitle: "General",
            text: "Submitted question",
            type: "YES_NO",
            riskWeight: "MEDIUM",
            required: true,
            controlIds: [],
            order: 0,
          },
        },
      },
      include: { questions: true },
    });
    const draftQuestion = draft.questions[0]!;
    const submittedQuestion = submitted.questions[0]!;
    const draftResponse = await prisma.response.create({
      data: {
        assessmentId: draft.id,
        assessmentQuestionId: draftQuestion.id,
        value: "YES",
        isNotApplicable: false,
      },
    });
    const submittedResponse = await prisma.response.create({
      data: {
        assessmentId: submitted.id,
        assessmentQuestionId: submittedQuestion.id,
        value: "YES",
        isNotApplicable: false,
      },
    });

    await reviewAction(
      undefined,
      formDataWith({
        assessmentId: draft.id,
        responseId: draftResponse.id,
        decision: "APPROVED",
      }),
    );
    expect(
      await prisma.answerReview.findUnique({
        where: { responseId: draftResponse.id },
      }),
    ).toBeNull();

    await reviewAction(
      undefined,
      formDataWith({
        assessmentId: submitted.id,
        responseId: submittedResponse.id,
        decision: "APPROVED",
      }),
    );
    expect(
      await prisma.answerReview.findUnique({
        where: { responseId: submittedResponse.id },
      }),
    ).toMatchObject({ decision: "APPROVED" });
    const underReview = await prisma.assessment.findUniqueOrThrow({
      where: { id: submitted.id },
    });
    expect(underReview.status).toBe("UNDER_REVIEW");

    await addCommentAction(
      undefined,
      formDataWith({
        assessmentId: draft.id,
        assessmentQuestionId: submittedQuestion.id,
        body: "Cross-assessment comment",
        visibility: "INTERNAL",
      }),
    );
    expect(
      await prisma.comment.count({ where: { assessmentId: draft.id } }),
    ).toBe(0);

    await addCommentAction(
      undefined,
      formDataWith({
        assessmentId: draft.id,
        assessmentQuestionId: draftQuestion.id,
        body: "Scoped comment",
        visibility: "INTERNAL",
      }),
    );
    expect(
      await prisma.comment.count({ where: { assessmentId: draft.id } }),
    ).toBe(1);

    const overLengthComment = await addCommentAction(
      undefined,
      formDataWith({
        assessmentId: draft.id,
        assessmentQuestionId: draftQuestion.id,
        body: "x".repeat(2001),
        visibility: "INTERNAL",
      }),
    );
    expect(overLengthComment).toMatchObject({ ok: false });
    expect(
      await prisma.comment.count({ where: { assessmentId: draft.id } }),
    ).toBe(1);

    const missingAssessmentComment = await addCommentAction(
      undefined,
      formDataWith({
        assessmentId: "missing-assessment-id",
        body: "Comment for deleted assessment",
        visibility: "INTERNAL",
      }),
    );
    expect(missingAssessmentComment).toMatchObject({ ok: false });
    expect(
      await prisma.comment.count({
        where: { assessmentId: "missing-assessment-id" },
      }),
    ).toBe(0);

    const overLengthReview = await reviewAction(
      undefined,
      formDataWith({
        assessmentId: submitted.id,
        responseId: submittedResponse.id,
        decision: "APPROVED",
        note: "x".repeat(2001),
      }),
    );
    expect(overLengthReview).toMatchObject({ ok: false });

    workflowMocks.logAudit.mockClear();
    const repeatedReview = await reviewAction(
      undefined,
      formDataWith({
        assessmentId: submitted.id,
        responseId: submittedResponse.id,
        decision: "APPROVED",
      }),
    );
    expect(repeatedReview).toEqual({
      ok: true,
      savedReview: { decision: "APPROVED", note: "" },
    });
    expect(workflowMocks.logAudit).not.toHaveBeenCalled();

    const changedReview = await reviewAction(
      undefined,
      formDataWith({
        assessmentId: submitted.id,
        responseId: submittedResponse.id,
        decision: "CLARIFICATION_REQUESTED",
        note: "Please update",
      }),
    );
    expect(changedReview).toEqual({
      ok: true,
      savedReview: {
        decision: "CLARIFICATION_REQUESTED",
        note: "Please update",
      },
    });
    expect(workflowMocks.logAudit).toHaveBeenCalledTimes(1);
  });

  it("keeps review updates successful when audit logging fails", async () => {
    const assessment = await prisma.assessment.create({
      data: {
        vendorId,
        title: "Review audit failure",
        status: "SUBMITTED",
        questions: {
          create: {
            sectionTitle: "General",
            text: "Review audit failure question?",
            type: "YES_NO",
            riskWeight: "MEDIUM",
            required: true,
            order: 0,
          },
        },
      },
      include: { questions: true },
    });
    const question = assessment.questions[0]!;
    const response = await prisma.response.create({
      data: {
        assessmentId: assessment.id,
        assessmentQuestionId: question.id,
        value: "YES",
        isNotApplicable: false,
      },
    });
    workflowMocks.logAudit.mockRejectedValueOnce(new Error("audit down"));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const result = await reviewAction(
        undefined,
        formDataWith({
          assessmentId: assessment.id,
          responseId: response.id,
          decision: "APPROVED",
        }),
      );
      expect(result).toEqual({
        ok: true,
        savedReview: { decision: "APPROVED", note: "" },
      });
      expect(
        await prisma.answerReview.findUnique({
          where: { responseId: response.id },
        }),
      ).toMatchObject({ decision: "APPROVED" });
      expect(errorSpy).toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("rejects finalizing draft or empty assessments without auditing", async () => {
    const draft = await prisma.assessment.create({
      data: {
        vendorId,
        title: "Draft assessment",
        status: "DRAFT",
      },
    });
    const draftResult = await finalizeWithStateAction(
      undefined,
      formDataWith({ assessmentId: draft.id }),
    );
    expect(draftResult).toEqual({
      ok: false,
      message: "invalidInput",
    });
    const unchangedDraft = await prisma.assessment.findUniqueOrThrow({
      where: { id: draft.id },
    });
    expect(unchangedDraft.status).toBe("DRAFT");

    const emptySubmitted = await prisma.assessment.create({
      data: {
        vendorId,
        title: "Empty submitted assessment",
        status: "SUBMITTED",
      },
    });
    const emptyResult = await finalizeWithStateAction(
      undefined,
      formDataWith({ assessmentId: emptySubmitted.id }),
    );
    expect(emptyResult).toEqual({
      ok: false,
      message: "noAnsweredResponses",
    });
    const unchangedSubmitted = await prisma.assessment.findUniqueOrThrow({
      where: { id: emptySubmitted.id },
    });
    expect(unchangedSubmitted.status).toBe("SUBMITTED");
    expect(workflowMocks.logAudit).not.toHaveBeenCalled();

    const unanswered = await prisma.assessment.create({
      data: {
        vendorId,
        title: "Unanswered submitted assessment",
        status: "SUBMITTED",
        questions: {
          create: {
            sectionTitle: "General",
            text: "Question?",
            type: "YES_NO",
            riskWeight: "MEDIUM",
            required: true,
            order: 0,
          },
        },
      },
      include: { questions: true },
    });
    const question = unanswered.questions[0]!;
    await prisma.response.create({
      data: {
        assessmentId: unanswered.id,
        assessmentQuestionId: question.id,
        isNotApplicable: false,
      },
    });
    const unansweredResult = await finalizeWithStateAction(
      undefined,
      formDataWith({ assessmentId: unanswered.id }),
    );
    expect(unansweredResult).toEqual({
      ok: false,
      message: "noAnsweredResponses",
    });
  });
});
