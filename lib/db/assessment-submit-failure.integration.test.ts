import { randomUUID } from "node:crypto";

import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const { scoreAssessmentMock } = vi.hoisted(() => ({
  scoreAssessmentMock: vi.fn(),
}));

vi.mock("@/lib/db/scoring", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/scoring")>();
  return {
    ...actual,
    scoreAssessment: scoreAssessmentMock,
  };
});

import {
  saveResponsesForInternalUse,
  submitAssessment,
} from "@/lib/db/assessments";
import { prisma } from "@/lib/prisma";
import { hashToken } from "@/lib/tokens";

const PREFIX = `Submit Failure ${randomUUID()}`;

async function cleanup() {
  await prisma.vendor.deleteMany({ where: { name: { startsWith: PREFIX } } });
}

beforeAll(cleanup);

beforeEach(() => {
  scoreAssessmentMock.mockReset();
});

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

async function createAnsweredAssessment(options?: {
  status?: "SENT" | "IN_PROGRESS";
  submittedAt?: Date | null;
}) {
  const token = randomUUID();
  const vendor = await prisma.vendor.create({
    data: {
      name: `${PREFIX} Vendor ${randomUUID()}`,
      contactEmail: "submit-fail@example.test",
    },
  });
  const assessment = await prisma.assessment.create({
    data: {
      vendorId: vendor.id,
      title: `${PREFIX} Assessment`,
      status: options?.status ?? "IN_PROGRESS",
      tokenHash: hashToken(token),
      tokenExpiresAt: new Date(Date.now() + 86_400_000),
      submittedAt: options?.submittedAt ?? null,
    },
  });
  const question = await prisma.assessmentQuestion.create({
    data: {
      assessmentId: assessment.id,
      sectionTitle: "Access",
      text: "Do you enforce MFA?",
      type: "YES_NO",
      riskWeight: "HIGH",
      required: true,
      order: 0,
    },
  });
  await prisma.response.create({
    data: {
      assessmentId: assessment.id,
      assessmentQuestionId: question.id,
      value: "YES",
      isNotApplicable: false,
    },
  });
  return { token, vendor, assessment, question };
}

describe("submitAssessment transaction and rollback", () => {
  it("restores status and submittedAt when scoring fails", async () => {
    const submittedAt = new Date("2026-01-02T03:04:05.000Z");
    const fixture = await createAnsweredAssessment({
      status: "IN_PROGRESS",
      submittedAt,
    });
    scoreAssessmentMock.mockRejectedValue(new Error("forced scoring failure"));

    await expect(submitAssessment(fixture.token)).rejects.toThrow(
      "Assessment scoring failed, please try submitting again.",
    );

    const restored = await prisma.assessment.findUnique({
      where: { id: fixture.assessment.id },
      select: { status: true, submittedAt: true },
    });
    expect(restored).toEqual({
      status: "IN_PROGRESS",
      submittedAt,
    });
  });

  it("restores SENT status with a null submittedAt when scoring fails", async () => {
    const fixture = await createAnsweredAssessment({
      status: "SENT",
      submittedAt: null,
    });
    scoreAssessmentMock.mockRejectedValue(new Error("forced scoring failure"));

    await expect(submitAssessment(fixture.token)).rejects.toThrow(
      "Assessment scoring failed, please try submitting again.",
    );

    const restored = await prisma.assessment.findUnique({
      where: { id: fixture.assessment.id },
      select: { status: true, submittedAt: true },
    });
    expect(restored).toEqual({
      status: "SENT",
      submittedAt: null,
    });
  });

  it("scores only once when duplicate submits race", async () => {
    const fixture = await createAnsweredAssessment();
    scoreAssessmentMock.mockResolvedValue(undefined);

    const results = await Promise.all([
      submitAssessment(fixture.token),
      submitAssessment(fixture.token),
    ]);

    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results.filter((result) => !result.ok)).toHaveLength(1);
    expect(scoreAssessmentMock).toHaveBeenCalledTimes(1);
    expect(scoreAssessmentMock).toHaveBeenCalledWith(fixture.assessment.id);
  });

  it("serializes a concurrent save and submit without post-submit mutation", async () => {
    const fixture = await createAnsweredAssessment();
    scoreAssessmentMock.mockResolvedValue(undefined);

    const [saveResult, submitResult] = await Promise.all([
      saveResponsesForInternalUse(fixture.token, [
        {
          assessmentQuestionId: fixture.question.id,
          value: "NO",
          isNotApplicable: false,
        },
      ]),
      submitAssessment(fixture.token),
    ]);

    expect(submitResult.ok).toBe(true);
    expect(scoreAssessmentMock).toHaveBeenCalledTimes(1);
    const response = await prisma.response.findUnique({
      where: { assessmentQuestionId: fixture.question.id },
    });
    expect(response?.value).toBe(saveResult.ok ? "NO" : "YES");
  });

  it("rejects a save whose token rotates while waiting on the assessment lock", async () => {
    const fixture = await createAnsweredAssessment();
    const replacementToken = randomUUID();
    let signalLock: () => void = () => {};
    const locked = new Promise<void>((resolve) => {
      signalLock = resolve;
    });

    const rotation = prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "assessments" WHERE id = ${fixture.assessment.id} FOR UPDATE`;
      signalLock();
      await new Promise((resolve) => setTimeout(resolve, 300));
      await tx.assessment.update({
        where: { id: fixture.assessment.id },
        data: { tokenHash: hashToken(replacementToken) },
      });
    });

    await locked;
    const saveResult = await saveResponsesForInternalUse(fixture.token, [
      {
        assessmentQuestionId: fixture.question.id,
        value: "NO",
        isNotApplicable: false,
      },
    ]);
    await rotation;

    expect(saveResult).toEqual({ ok: false });
    const response = await prisma.response.findUnique({
      where: { assessmentQuestionId: fixture.question.id },
    });
    expect(response?.value).toBe("YES");
  });

  it("rejects a submit whose token rotates while waiting on the assessment lock", async () => {
    const fixture = await createAnsweredAssessment();
    const replacementToken = randomUUID();
    scoreAssessmentMock.mockResolvedValue(undefined);
    let signalLock: () => void = () => {};
    const locked = new Promise<void>((resolve) => {
      signalLock = resolve;
    });

    const rotation = prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "assessments" WHERE id = ${fixture.assessment.id} FOR UPDATE`;
      signalLock();
      await new Promise((resolve) => setTimeout(resolve, 300));
      await tx.assessment.update({
        where: { id: fixture.assessment.id },
        data: { tokenHash: hashToken(replacementToken) },
      });
    });

    await locked;
    const submitResult = await submitAssessment(fixture.token);
    await rotation;

    expect(submitResult).toEqual({
      ok: false,
      missing: -1,
      missingQuestionIds: [],
    });
    expect(scoreAssessmentMock).not.toHaveBeenCalled();
    const assessment = await prisma.assessment.findUnique({
      where: { id: fixture.assessment.id },
      select: { status: true, submittedAt: true },
    });
    expect(assessment).toEqual({
      status: "IN_PROGRESS",
      submittedAt: null,
    });
  });
});
