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
import { updateAssessmentAction } from "@/lib/actions/assessments";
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
      message: "invalidInput",
    });
    const unchangedSubmitted = await prisma.assessment.findUniqueOrThrow({
      where: { id: emptySubmitted.id },
    });
    expect(unchangedSubmitted.status).toBe("SUBMITTED");
    expect(workflowMocks.logAudit).not.toHaveBeenCalled();
  });
});
