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

import { saveProgressAction, submitPortalAction } from "@/lib/actions/portal";
import {
  createAssessment,
  getAssessmentForToken,
  sendAssessment,
} from "@/lib/db/assessments";
import {
  addQuestion,
  addSection,
  createTemplate,
  publishTemplate,
} from "@/lib/db/templates";
import { prisma } from "@/lib/prisma";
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

async function createTokenizedAssessment(): Promise<{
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
    reviewerId: "",
  });
  const { accessToken } = await sendAssessment(assessment.id);
  return { assessmentId: assessment.id, token: accessToken };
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
    await expect(saveProgressAction("missing-token", [])).resolves.toEqual({
      ok: false,
      reason: "linkInvalid",
    });

    const { assessmentId, token } = await createTokenizedAssessment();
    await expect(saveProgressAction(token, {})).resolves.toEqual({
      ok: false,
      reason: "invalidInput",
    });

    resetRateLimitStore();
    for (let attempt = 0; attempt < 30; attempt += 1) {
      expect(rateLimit("autosave", assessmentId, 30)).toBe(true);
    }
    await expect(saveProgressAction(token, [])).resolves.toEqual({
      ok: false,
      reason: "rateLimited",
    });
    expect(await getAssessmentForToken(token)).not.toBeNull();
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
