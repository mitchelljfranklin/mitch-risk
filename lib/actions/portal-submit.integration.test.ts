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

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers()),
  cookies: vi.fn(async () => ({
    get: () => undefined,
    set: () => undefined,
  })),
}));

vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
}));

vi.mock("@/lib/email/mailer", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/email/mailer")>();
  return { ...actual, sendEmail: vi.fn(actual.sendEmail) };
});

vi.mock("@/lib/db/scoring", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/scoring")>();
  return { ...actual, scoreAssessment: vi.fn(actual.scoreAssessment) };
});

import { saveProgressAction, submitPortalAction } from "@/lib/actions/portal";
import { sendEmail } from "@/lib/email/mailer";
import { scoreAssessment } from "@/lib/db/scoring";
import { hashToken } from "@/lib/tokens";
import {
  createAssessment,
  getAssessmentForToken,
  saveResponses,
  saveResponsesForInternalUse,
  sendAssessment,
} from "@/lib/db/assessments";
import {
  addQuestion,
  addSection,
  createTemplate,
  publishTemplate,
} from "@/lib/db/templates";
import { prisma } from "@/lib/prisma";
import { MAX_PORTAL_SAVE_REVISION } from "@/lib/portal-save-revision";
import { rateLimit, resetRateLimitStore } from "@/lib/rate-limit";
import { type QuestionInput } from "@/lib/schemas/template";
import { getAssessmentSettings } from "@/lib/settings";

const PREFIX = `Portal Submit Action ${randomUUID()}`;

function buildQuestion(): QuestionInput {
  return {
    text: "Do you enforce MFA?",
    type: "YES_NO",
    helpText: "",
    riskWeight: "MEDIUM",
    required: true,
    options: [],
    expectedAnswer: "YES",
    conditionalLogic: { match: "all", rules: [] },
    controlIds: [],
  };
}

async function createTokenizedAssessment(reviewerId = ""): Promise<{
  assessmentId: string;
  token: string;
}> {
  const template = await createTemplate({
    name: `${PREFIX} Template ${randomUUID()}`,
    description: "",
  });
  const section = await addSection(template.id, "General");
  await addQuestion(section.id, buildQuestion());
  await publishTemplate(template.id);
  const vendor = await prisma.vendor.create({
    data: {
      name: `${PREFIX} Vendor ${randomUUID()}`,
      contactEmail: "portal-submit@example.test",
    },
    select: { id: true },
  });
  const assessment = await createAssessment(vendor.id, {
    title: `${PREFIX} Assessment`,
    templateId: template.id,
    dueDate: "",
    reviewerId,
  });
  const { accessToken } = await sendAssessment(assessment.id);
  return { assessmentId: assessment.id, token: accessToken };
}

async function deleteVendorByAssessment(assessmentId: string) {
  const assessment = await prisma.assessment.findUnique({
    where: { id: assessmentId },
    select: { vendorId: true },
  });
  if (!assessment) return;
  await prisma.vendor.deleteMany({ where: { id: assessment.vendorId } });
}

beforeEach(() => {
  resetRateLimitStore();
});

afterAll(async () => {
  await prisma.vendor.deleteMany({ where: { name: { startsWith: PREFIX } } });
  await prisma.template.deleteMany({ where: { name: { startsWith: PREFIX } } });
  await prisma.$disconnect();
});

describe("portal save and submit action results", () => {
  it("distinguishes invalid links, rate limits, and invalid save payloads", async () => {
    await expect(saveProgressAction("missing-token", [], 1)).resolves.toEqual({
      ok: false,
      reason: "linkInvalid",
    });

    const { assessmentId, token } = await createTokenizedAssessment();
    await expect(saveProgressAction(token, {}, 1)).resolves.toEqual({
      ok: false,
      reason: "invalidInput",
    });

    resetRateLimitStore();
    for (let attempt = 0; attempt < 30; attempt += 1) {
      expect(rateLimit("autosave", assessmentId, 30)).toBe(true);
    }
    await expect(saveProgressAction(token, [], 1)).resolves.toEqual({
      ok: false,
      reason: "rateLimited",
    });
    expect(await getAssessmentForToken(token)).not.toBeNull();
  });

  it("rejects stale save revisions and accepts newer revisions", async () => {
    const { assessmentId, token } = await createTokenizedAssessment();
    const question = await prisma.assessmentQuestion.findFirstOrThrow({
      where: { assessmentId },
      select: { id: true },
    });

    await expect(
      saveProgressAction(
        token,
        [
          {
            assessmentQuestionId: question.id,
            value: "NO",
            isNotApplicable: false,
          },
        ],
        2,
      ),
    ).resolves.toEqual({ ok: true });
    await expect(
      saveProgressAction(
        token,
        [
          {
            assessmentQuestionId: question.id,
            value: "YES",
            isNotApplicable: false,
          },
        ],
        1,
      ),
    ).resolves.toEqual({ ok: false, reason: "stale" });
    const saved = await prisma.response.findUniqueOrThrow({
      where: { assessmentQuestionId: question.id },
      select: { value: true },
    });
    expect(saved.value).toBe("NO");

    await expect(
      saveProgressAction(
        token,
        [
          {
            assessmentQuestionId: question.id,
            value: "YES",
            isNotApplicable: false,
          },
        ],
        2,
      ),
    ).resolves.toEqual({ ok: false, reason: "stale" });
    const stillNewer = await prisma.response.findUniqueOrThrow({
      where: { assessmentQuestionId: question.id },
      select: { value: true },
    });
    expect(stillNewer.value).toBe("NO");

    await expect(
      saveProgressAction(
        token,
        [
          {
            assessmentQuestionId: question.id,
            value: "NO",
            isNotApplicable: false,
          },
        ],
        3,
      ),
    ).resolves.toEqual({ ok: true });

    const concurrent = await Promise.all([
      saveProgressAction(
        token,
        [
          {
            assessmentQuestionId: question.id,
            value: "YES",
            isNotApplicable: false,
          },
        ],
        4,
      ),
      saveProgressAction(
        token,
        [
          {
            assessmentQuestionId: question.id,
            value: "NO",
            isNotApplicable: false,
          },
        ],
        4,
      ),
    ]);
    expect(concurrent.filter((result) => result.ok)).toHaveLength(1);
    expect(
      concurrent.filter((result) => !result.ok && result.reason === "stale"),
    ).toHaveLength(1);

    const assessment = await prisma.assessment.findUniqueOrThrow({
      where: { id: assessmentId },
      select: { saveRevision: true },
    });
    expect(assessment.saveRevision).toBe(4);
    await expect(saveProgressAction(token, [], 0)).resolves.toEqual({
      ok: false,
      reason: "invalidInput",
    });
  });

  it("rejects portal saves that omit or supply an invalid revision", async () => {
    const { assessmentId, token } = await createTokenizedAssessment();
    const question = await prisma.assessmentQuestion.findFirstOrThrow({
      where: { assessmentId },
      select: { id: true },
    });
    await expect(
      saveProgressAction(
        token,
        [
          {
            assessmentQuestionId: question.id,
            value: "NO",
            isNotApplicable: false,
          },
        ],
        2,
      ),
    ).resolves.toEqual({ ok: true });

    const untypedSaveProgress = saveProgressAction as (
      token: string,
      answers: unknown,
      revision?: number,
    ) => Promise<{ ok: boolean; reason?: string }>;

    for (const revision of [
      undefined,
      1.5,
      Number.NaN,
      MAX_PORTAL_SAVE_REVISION + 1,
      Number.MAX_SAFE_INTEGER,
    ]) {
      await expect(
        untypedSaveProgress(
          token,
          [
            {
              assessmentQuestionId: question.id,
              value: "YES",
              isNotApplicable: false,
            },
          ],
          revision,
        ),
      ).resolves.toEqual({ ok: false, reason: "invalidInput" });
    }
    await expect(
      saveResponses(
        token,
        [
          {
            assessmentQuestionId: question.id,
            value: "YES",
            isNotApplicable: false,
          },
        ],
        {} as { revision: number },
      ),
    ).resolves.toEqual({ ok: false });

    const saved = await prisma.response.findUniqueOrThrow({
      where: { assessmentQuestionId: question.id },
      select: { value: true },
    });
    expect(saved.value).toBe("NO");
    const assessment = await prisma.assessment.findUniqueOrThrow({
      where: { id: assessmentId },
      select: { saveRevision: true },
    });
    expect(assessment.saveRevision).toBe(2);
  });

  it("bounds portal save revisions to the PostgreSQL INT4 max", async () => {
    const { assessmentId, token } = await createTokenizedAssessment();
    const question = await prisma.assessmentQuestion.findFirstOrThrow({
      where: { assessmentId },
      select: { id: true },
    });
    const answers = [
      {
        assessmentQuestionId: question.id,
        value: "YES",
        isNotApplicable: false,
      },
    ];

    await expect(
      saveProgressAction(token, answers, MAX_PORTAL_SAVE_REVISION + 1),
    ).resolves.toEqual({ ok: false, reason: "invalidInput" });
    await expect(
      saveResponses(token, answers, {
        revision: MAX_PORTAL_SAVE_REVISION + 1,
      }),
    ).resolves.toEqual({ ok: false });
    await expect(
      saveProgressAction(token, answers, MAX_PORTAL_SAVE_REVISION),
    ).resolves.toEqual({ ok: true });

    const assessment = await prisma.assessment.findUniqueOrThrow({
      where: { id: assessmentId },
      select: { saveRevision: true },
    });
    expect(assessment.saveRevision).toBe(MAX_PORTAL_SAVE_REVISION);

    await expect(
      saveProgressAction(token, answers, MAX_PORTAL_SAVE_REVISION),
    ).resolves.toEqual({ ok: false, reason: "stale" });
    await expect(saveResponsesForInternalUse(token, answers)).resolves.toEqual({
      ok: false,
    });
  });

  it("bumps the server revision monotonically on internal saves", async () => {
    const { assessmentId, token } = await createTokenizedAssessment();
    const question = await prisma.assessmentQuestion.findFirstOrThrow({
      where: { assessmentId },
      select: { id: true },
    });
    const answers = [
      {
        assessmentQuestionId: question.id,
        value: "NO",
        isNotApplicable: false,
      },
    ];

    await expect(saveResponsesForInternalUse(token, answers)).resolves.toEqual({
      ok: true,
    });
    let assessment = await prisma.assessment.findUniqueOrThrow({
      where: { id: assessmentId },
      select: { saveRevision: true },
    });
    expect(assessment.saveRevision).toBe(1);

    await expect(saveResponsesForInternalUse(token, answers)).resolves.toEqual({
      ok: true,
    });
    assessment = await prisma.assessment.findUniqueOrThrow({
      where: { id: assessmentId },
      select: { saveRevision: true },
    });
    expect(assessment.saveRevision).toBe(2);

    await expect(saveProgressAction(token, answers, 2)).resolves.toEqual({
      ok: false,
      reason: "stale",
    });
    await expect(saveProgressAction(token, answers, 3)).resolves.toEqual({
      ok: true,
    });
  });

  it("records a SUBMIT_ASSESSMENT audit entry for vendor submissions", async () => {
    const { assessmentId, token } = await createTokenizedAssessment();
    const question = await prisma.assessmentQuestion.findFirstOrThrow({
      where: { assessmentId },
      select: { id: true },
    });
    await expect(
      saveProgressAction(
        token,
        [
          {
            assessmentQuestionId: question.id,
            value: "YES",
            isNotApplicable: false,
          },
        ],
        1,
      ),
    ).resolves.toEqual({ ok: true });
    await expect(submitPortalAction(token)).resolves.toMatchObject({
      ok: true,
    });
    try {
      const entry = await prisma.auditLog.findFirst({
        where: {
          action: "SUBMIT_ASSESSMENT",
          entityType: "Assessment",
          entityId: assessmentId,
        },
      });
      expect(entry).toMatchObject({
        userId: null,
        action: "SUBMIT_ASSESSMENT",
        entityType: "Assessment",
        entityId: assessmentId,
        entityName: `${PREFIX} Assessment`,
      });
    } finally {
      await prisma.auditLog.deleteMany({
        where: { entityType: "Assessment", entityId: assessmentId },
      });
    }
  });

  it("completes submission audit and reviewer notification after token rotation", async () => {
    const role = await prisma.role.create({
      data: {
        name: `${PREFIX} Reviewer Role ${randomUUID()}`,
        permissions: [],
      },
    });
    const reviewerEmail = `reviewer-${randomUUID()}@example.test`;
    const reviewer = await prisma.user.create({
      data: {
        email: reviewerEmail,
        name: "Race Reviewer",
        passwordHash: "not-used",
        roleId: role.id,
      },
    });
    const { assessmentId, token } = await createTokenizedAssessment(
      reviewer.id,
    );
    try {
      const question = await prisma.assessmentQuestion.findFirstOrThrow({
        where: { assessmentId },
        select: { id: true },
      });
      await expect(
        saveProgressAction(
          token,
          [
            {
              assessmentQuestionId: question.id,
              value: "YES",
              isNotApplicable: false,
            },
          ],
          1,
        ),
      ).resolves.toEqual({ ok: true });

      const actualScoring =
        await vi.importActual<typeof import("@/lib/db/scoring")>(
          "@/lib/db/scoring",
        );
      vi.mocked(scoreAssessment).mockImplementationOnce(async (id) => {
        await actualScoring.scoreAssessment(id);
        await prisma.assessment.update({
          where: { id },
          data: { tokenHash: hashToken(randomUUID()) },
        });
      });
      vi.mocked(sendEmail).mockResolvedValueOnce({
        ok: true,
        subject: "submission",
        notificationLogId: "race-log",
      });

      await expect(submitPortalAction(token)).resolves.toMatchObject({
        ok: true,
      });
      const auditEntry = await prisma.auditLog.findFirst({
        where: {
          action: "SUBMIT_ASSESSMENT",
          entityType: "Assessment",
          entityId: assessmentId,
        },
      });
      expect(auditEntry).not.toBeNull();
      expect(sendEmail).toHaveBeenCalledWith(
        reviewerEmail,
        "submission",
        expect.objectContaining({
          assessmentTitle: `${PREFIX} Assessment`,
        }),
        { assessmentId },
      );
    } finally {
      await prisma.auditLog.deleteMany({
        where: { entityType: "Assessment", entityId: assessmentId },
      });
      await deleteVendorByAssessment(assessmentId);
      await prisma.user.deleteMany({ where: { id: reviewer.id } });
      await prisma.role.deleteMany({ where: { id: role.id } });
    }
  });

  it("reports missing answers and separate submit rate-limit failures", async () => {
    await expect(submitPortalAction("missing-token")).resolves.toEqual({
      ok: false,
      missing: -1,
      missingQuestionIds: [],
      reason: "linkInvalid",
    });

    const { token } = await createTokenizedAssessment();
    const { portalSubmitPerMin } = await getAssessmentSettings();
    for (let attempt = 0; attempt < portalSubmitPerMin; attempt += 1) {
      const result = await submitPortalAction(token);
      expect(result).toMatchObject({
        ok: false,
        reason: "missingRequired",
      });
      expect(result.missing).toBeGreaterThan(0);
    }
    await expect(submitPortalAction(token)).resolves.toEqual({
      ok: false,
      missing: -1,
      missingQuestionIds: [],
      reason: "rateLimited",
    });
  });
});
