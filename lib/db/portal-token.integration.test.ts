import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  createAssessment,
  encryptLegacyAccessTokens,
  extendAssessmentToken,
  getAssessmentByToken,
  getAssessmentForEmail,
  getAssessmentForToken,
  isPortalEditable,
  isTokenExpired,
  regenerateAssessmentToken,
  revokeAssessmentToken,
  saveResponsesForInternalUse,
  sendAssessment,
  submitAssessment,
} from "@/lib/db/assessments";
import { isEncryptedPayload } from "@/lib/crypto";
import { hashToken } from "@/lib/tokens";
import {
  getPortalAccessFromCookie,
  portalGateCookieValue,
} from "@/lib/portal-access";
import {
  addQuestion,
  addSection,
  createTemplate,
  publishTemplate,
} from "@/lib/db/templates";
import { createVendor } from "@/lib/db/vendors";
import { prisma } from "@/lib/prisma";
import { type QuestionInput } from "@/lib/schemas/template";

const VENDOR_NAME = "P18 Token Vendor";
const TEMPLATE_NAME = "P18 Token Template";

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
  await prisma.vendor.deleteMany({ where: { name: VENDOR_NAME } });
  await prisma.template.deleteMany({ where: { name: TEMPLATE_NAME } });
}

beforeAll(cleanup);

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

describe("portal token lifecycle (integration)", () => {
  async function createTokenizedAssessment(portalPassword?: string) {
    const template = await createTemplate({
      name: TEMPLATE_NAME,
      description: "",
    });
    const section = await addSection(template.id, "Section");
    await addQuestion(
      section.id,
      buildQuestion({ text: "Q1?", type: "YES_NO", expectedAnswer: "YES" }),
    );
    await publishTemplate(template.id);

    const vendor = await createVendor({
      name: VENDOR_NAME,
      contactName: "",
      contactEmail: "token@example.test",
      tier: "",
      website: "",
      notes: "",
    });
    const assessment = await createAssessment(vendor.id, {
      title: "Token test",
      templateId: template.id,
      dueDate: "",
      reviewerId: "",
    });
    const { accessToken } = await sendAssessment(assessment.id, portalPassword);

    return { assessment, token: accessToken };
  }

  it("stores the portal token encrypted at rest", async () => {
    const { assessment, token } = await createTokenizedAssessment();
    const stored = await prisma.assessment.findUniqueOrThrow({
      where: { id: assessment.id },
      select: { accessToken: true, tokenHash: true },
    });

    expect(stored.accessToken).not.toBe(token);
    expect(isEncryptedPayload(stored.accessToken ?? "")).toBe(true);
    expect(stored.tokenHash).toBe(hashToken(token));
  });

  it("rejects a portal password longer than bcrypt's 72-byte limit", async () => {
    await expect(createTokenizedAssessment("a".repeat(73))).rejects.toThrow(
      "Portal password is too long",
    );
  });

  it("encrypts legacy plaintext tokens on boot", async () => {
    const { assessment, token } = await createTokenizedAssessment();
    await prisma.assessment.update({
      where: { id: assessment.id },
      data: { accessToken: token },
    });

    const encryptedCount = await encryptLegacyAccessTokens();
    expect(encryptedCount).toBeGreaterThan(0);

    const stored = await prisma.assessment.findUniqueOrThrow({
      where: { id: assessment.id },
      select: { accessToken: true },
    });
    expect(stored.accessToken).not.toBe(token);
    expect(isEncryptedPayload(stored.accessToken ?? "")).toBe(true);

    const emailRecord = await getAssessmentForEmail(assessment.id);
    expect(emailRecord?.accessToken).toBe(token);
  });

  it("revoke invalidates the token immediately", async () => {
    const { assessment, token } = await createTokenizedAssessment();

    expect(await getAssessmentByToken(token)).not.toBeNull();
    await revokeAssessmentToken(assessment.id);
    expect(await getAssessmentByToken(token)).toBeNull();
  });

  it("regenerate produces a new valid token and invalidates the old one", async () => {
    const { assessment, token: oldToken } = await createTokenizedAssessment();

    const { accessToken: newToken } = await regenerateAssessmentToken(
      assessment.id,
    );

    expect(newToken).not.toBe(oldToken);
    expect(await getAssessmentByToken(oldToken)).toBeNull();
    expect(await getAssessmentByToken(newToken)).not.toBeNull();
  });

  it("extend keeps the same token and extends expiry", async () => {
    const { assessment, token } = await createTokenizedAssessment();
    const sent = await prisma.assessment.findUniqueOrThrow({
      where: { id: assessment.id },
      select: { tokenExpiresAt: true },
    });
    if (!sent.tokenExpiresAt) throw new Error("no expiry");

    await extendAssessmentToken(assessment.id, 60);
    const updated = await prisma.assessment.findUniqueOrThrow({
      where: { id: assessment.id },
      select: { tokenExpiresAt: true },
    });

    expect(await getAssessmentByToken(token)).not.toBeNull();
    if (!updated.tokenExpiresAt) throw new Error("no expiry");
    const diffDays =
      (updated.tokenExpiresAt.getTime() - sent.tokenExpiresAt.getTime()) /
      (1000 * 60 * 60 * 24);
    expect(diffDays).toBeCloseTo(30, 0);
  });

  it("expired token returns null", async () => {
    expect(isTokenExpired(new Date(Date.now() - 1000))).toBe(true);
    expect(isTokenExpired(new Date(Date.now() + 86_400_000))).toBe(false);
    expect(isTokenExpired(null)).toBe(true);
  });

  it("treats legacy tokens with null expiry as expired", async () => {
    const { assessment, token } = await createTokenizedAssessment();
    await prisma.assessment.update({
      where: { id: assessment.id },
      data: { tokenExpiresAt: null },
    });

    const record = await getAssessmentForToken(token);
    expect(record?.tokenExpiresAt).toBeNull();
    expect(record).not.toBeNull();
    expect(isPortalEditable(record!.status, record!.tokenExpiresAt)).toBe(
      false,
    );
    expect(await getPortalAccessFromCookie(token, undefined)).toEqual({
      ok: false,
      reason: "expired",
    });
  });

  it("invalid token returns null", async () => {
    expect(
      await getAssessmentByToken("completely-fake-token-xyz-123"),
    ).toBeNull();
    expect(await getAssessmentForToken("another-fake-token")).toBeNull();
  });

  it("locks portal edits once submitted, even while the token is still valid", async () => {
    const { assessment, token } = await createTokenizedAssessment();

    const question = await prisma.assessmentQuestion.findFirstOrThrow({
      where: { assessmentId: assessment.id },
      select: { id: true },
    });
    await saveResponsesForInternalUse(token, [
      {
        assessmentQuestionId: question.id,
        value: "YES",
        isNotApplicable: false,
      },
    ]);
    await submitAssessment(token);

    const submitted = await getAssessmentForToken(token);
    expect(submitted).not.toBeNull();
    expect(submitted?.status).toBe("SUBMITTED");
    expect(isPortalEditable(submitted!.status, submitted!.tokenExpiresAt)).toBe(
      false,
    );
  });

  it("requires a password cookie for a password-protected link", async () => {
    const { token } = await createTokenizedAssessment("portal-password");

    expect(await getPortalAccessFromCookie(token, undefined)).toEqual({
      ok: false,
      reason: "password",
    });

    const record = await getAssessmentForToken(token);
    if (!record?.portalPasswordHash) {
      throw new Error("password hash missing");
    }
    const currentCookie = portalGateCookieValue(
      token,
      record.portalPasswordHash,
    );
    expect(await getPortalAccessFromCookie(token, currentCookie)).toMatchObject(
      { ok: true },
    );

    const staleCookie = portalGateCookieValue(
      token,
      "$2b$12$previously-set-password-hash",
    );
    expect(await getPortalAccessFromCookie(token, staleCookie)).toEqual({
      ok: false,
      reason: "password",
    });
  });

  it("does not require a cookie when the link has no password", async () => {
    const { token } = await createTokenizedAssessment();

    expect(await getPortalAccessFromCookie(token, undefined)).toMatchObject({
      ok: true,
    });
  });

  it("rejects an expired link before checking the password", async () => {
    const { assessment, token } =
      await createTokenizedAssessment("portal-password");
    await prisma.assessment.update({
      where: { id: assessment.id },
      data: { tokenExpiresAt: new Date(Date.now() - 60_000) },
    });

    expect(await getPortalAccessFromCookie(token, "anything")).toEqual({
      ok: false,
      reason: "expired",
    });
  });
});
