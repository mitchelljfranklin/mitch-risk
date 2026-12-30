import { randomUUID } from "node:crypto";

import bcrypt from "bcryptjs";

import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const portalActionState = vi.hoisted(() => ({
  headers: new Headers(),
  cookies: [] as {
    name: string;
    value: string;
    options: Record<string, unknown>;
  }[],
  clientIp: "203.0.113.10",
  passwordLimit: 2,
}));

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => portalActionState.headers),
  cookies: vi.fn(async () => ({
    set: (
      name: string,
      value: string,
      options: Record<string, unknown>,
    ): void => {
      portalActionState.cookies.push({ name, value, options });
    },
  })),
}));

vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
}));

vi.mock("@/lib/client-ip", () => ({
  getClientIp: vi.fn(() => portalActionState.clientIp),
}));

vi.mock("@/lib/settings", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/settings")>();
  return {
    ...actual,
    getAssessmentSettings: vi.fn(async () => ({
      portalPasswordAttemptsPerMin: portalActionState.passwordLimit,
    })),
  };
});

import { validatePortalPassword } from "@/app/portal/[token]/actions";
import { createAssessment, sendAssessment } from "@/lib/db/assessments";
import {
  addQuestion,
  addSection,
  createTemplate,
  publishTemplate,
} from "@/lib/db/templates";
import { prisma } from "@/lib/prisma";
import { resetRateLimitStore } from "@/lib/rate-limit";
import { type QuestionInput } from "@/lib/schemas/template";

const PREFIX = `Portal Password Action Test ${randomUUID()}`;
const PORTAL_PASSWORD = "portal-gate-secret";

let tokenA = "";
let tokenB = "";
let assessmentAId = "";
let assessmentBId = "";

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

beforeAll(async () => {
  const template = await createTemplate({
    name: `${PREFIX} Template`,
    description: "",
  });
  const section = await addSection(template.id, "General");
  await addQuestion(section.id, buildQuestion());
  await publishTemplate(template.id);
  const vendor = await prisma.vendor.create({
    data: {
      name: `${PREFIX} Vendor`,
      contactEmail: "portal-password-action@example.test",
    },
    select: { id: true },
  });
  const assessmentA = await createAssessment(vendor.id, {
    title: `${PREFIX} Assessment A`,
    templateId: template.id,
    dueDate: "",
    reviewerId: "",
  });
  const assessmentB = await createAssessment(vendor.id, {
    title: `${PREFIX} Assessment B`,
    templateId: template.id,
    dueDate: "",
    reviewerId: "",
  });
  assessmentAId = assessmentA.id;
  assessmentBId = assessmentB.id;
  tokenA = (await sendAssessment(assessmentA.id, PORTAL_PASSWORD)).accessToken;
  tokenB = (await sendAssessment(assessmentB.id, PORTAL_PASSWORD)).accessToken;
});

beforeEach(() => {
  resetRateLimitStore();
  portalActionState.headers = new Headers();
  portalActionState.cookies = [];
  portalActionState.clientIp = "203.0.113.10";
  portalActionState.passwordLimit = 2;
});

afterAll(async () => {
  await prisma.vendor.deleteMany({ where: { name: `${PREFIX} Vendor` } });
  await prisma.template.deleteMany({ where: { name: `${PREFIX} Template` } });
  await prisma.$disconnect();
});

describe("validatePortalPassword", () => {
  it("sets the auth cookie Secure only for HTTPS requests", async () => {
    portalActionState.headers = new Headers({ origin: "http://portal.test" });
    const httpResult = await validatePortalPassword(tokenA, PORTAL_PASSWORD);
    expect(httpResult).toEqual({ ok: true });
    expect(portalActionState.cookies[0]?.options.secure).toBe(false);

    resetRateLimitStore();
    portalActionState.headers = new Headers({ origin: "https://portal.test" });
    const httpsResult = await validatePortalPassword(tokenA, PORTAL_PASSWORD);
    expect(httpsResult).toEqual({ ok: true });
    expect(portalActionState.cookies[1]?.options.secure).toBe(true);
  });

  it("rejects an expired link before checking the password", async () => {
    const original = await prisma.assessment.findUniqueOrThrow({
      where: { id: assessmentBId },
      select: { tokenExpiresAt: true },
    });
    await prisma.assessment.update({
      where: { id: assessmentBId },
      data: { tokenExpiresAt: new Date(Date.now() - 1000) },
    });
    try {
      const result = await validatePortalPassword(tokenB, PORTAL_PASSWORD);
      expect(result).toEqual({ ok: false, message: "linkExpiredTitle" });
      expect(portalActionState.cookies).toHaveLength(0);
    } finally {
      await prisma.assessment.update({
        where: { id: assessmentBId },
        data: { tokenExpiresAt: original.tokenExpiresAt },
      });
    }
  });

  it("rejects overlong passwords that do not match the stored hash", async () => {
    const result = await validatePortalPassword(tokenA, "a".repeat(73));
    expect(result).toEqual({ ok: false, message: "incorrect" });
    expect(portalActionState.cookies).toHaveLength(0);
  });

  it("lets a legacy over-72-byte portal password authenticate against its truncated hash", async () => {
    const original = await prisma.assessment.findUniqueOrThrow({
      where: { id: assessmentBId },
      select: { portalPasswordHash: true },
    });
    const legacyPassword = `${"l".repeat(72)}-legacy-suffix`;
    await prisma.assessment.update({
      where: { id: assessmentBId },
      data: {
        portalPasswordHash: bcrypt.hashSync(legacyPassword, 4),
      },
    });
    try {
      const result = await validatePortalPassword(tokenB, legacyPassword);
      expect(result).toEqual({ ok: true });
      expect(portalActionState.cookies).toHaveLength(1);
    } finally {
      await prisma.assessment.update({
        where: { id: assessmentBId },
        data: { portalPasswordHash: original.portalPasswordHash },
      });
    }
  });

  it("does not let one client IP exhaust the shared assessment ceiling and lock out another IP", async () => {
    expect(await validatePortalPassword(tokenA, "wrong-1")).toEqual({
      ok: false,
      message: "incorrect",
    });
    expect(await validatePortalPassword(tokenA, "wrong-2")).toEqual({
      ok: false,
      message: "incorrect",
    });
    expect(await validatePortalPassword(tokenA, "wrong-3")).toEqual({
      ok: false,
      message: "tooMany",
    });

    portalActionState.clientIp = "203.0.113.11";
    expect(await validatePortalPassword(tokenA, PORTAL_PASSWORD)).toEqual({
      ok: true,
    });
    expect(portalActionState.cookies).toHaveLength(1);
  });

  it("rate-limits password attempts per client across assessments", async () => {
    expect(await validatePortalPassword(tokenA, "wrong-1")).toEqual({
      ok: false,
      message: "incorrect",
    });
    expect(await validatePortalPassword(tokenA, "wrong-2")).toEqual({
      ok: false,
      message: "incorrect",
    });
    expect(await validatePortalPassword(tokenB, PORTAL_PASSWORD)).toEqual({
      ok: false,
      message: "tooMany",
    });
    expect(portalActionState.cookies).toHaveLength(0);

    portalActionState.clientIp = "203.0.113.11";
    expect(await validatePortalPassword(tokenB, PORTAL_PASSWORD)).toEqual({
      ok: true,
    });
    expect(portalActionState.cookies).toHaveLength(1);
  });

  it("rate-limits invalid token attempts per client", async () => {
    expect(await validatePortalPassword("invalid-token-1", "whatever")).toEqual(
      { ok: false, message: "notSet" },
    );
    expect(await validatePortalPassword("invalid-token-2", "whatever")).toEqual(
      { ok: false, message: "notSet" },
    );
    expect(await validatePortalPassword(tokenA, PORTAL_PASSWORD)).toEqual({
      ok: false,
      message: "tooMany",
    });
    expect(portalActionState.cookies).toHaveLength(0);
  });
});
