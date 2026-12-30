import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  appendPortalEvidence,
  removePortalEvidence,
  saveResponsesForInternalUse,
  submitAssessment,
} from "@/lib/db/assessments";
import { hasAnswer, MAX_EVIDENCE_FILES_PER_QUESTION } from "@/lib/portal";
import { prisma } from "@/lib/prisma";
import { hashToken } from "@/lib/tokens";

const PREFIX = `Portal Evidence ${randomUUID()}`;

async function cleanup() {
  await prisma.vendor.deleteMany({ where: { name: { startsWith: PREFIX } } });
}

beforeAll(cleanup);

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

async function createFixture(options?: {
  expired?: boolean;
  status?: "SENT" | "SUBMITTED";
}) {
  const token = randomUUID();
  const vendor = await prisma.vendor.create({
    data: {
      name: `${PREFIX} Vendor`,
      contactEmail: "portal-evidence@example.test",
    },
  });
  const assessment = await prisma.assessment.create({
    data: {
      vendorId: vendor.id,
      title: `${PREFIX} Assessment`,
      status: options?.status ?? "SENT",
      tokenHash: hashToken(token),
      tokenExpiresAt: options?.expired
        ? new Date(Date.now() - 60_000)
        : new Date(Date.now() + 86_400_000),
    },
  });
  const question = await prisma.assessmentQuestion.create({
    data: {
      assessmentId: assessment.id,
      sectionTitle: "Policies",
      text: "Upload your policies",
      type: "FILE_UPLOAD",
      riskWeight: "MEDIUM",
      required: true,
      order: 0,
    },
  });
  return { token, vendor, assessment, question };
}

async function append(
  fixture: Awaited<ReturnType<typeof createFixture>>,
  fileName: string,
) {
  return appendPortalEvidence({
    token: fixture.token,
    assessmentQuestionId: fixture.question.id,
    fileName,
    storageKey: `${fixture.assessment.id}/${fileName}`,
    mimeType: "application/pdf",
    sizeBytes: 32,
  });
}

describe("portal evidence mutations", () => {
  it("appends multiple files and synchronizes the response value", async () => {
    const fixture = await createFixture();

    const first = await append(fixture, "policy-1.pdf");
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.fileNames).toEqual(["policy-1.pdf"]);

    const responseAfterFirst = await prisma.response.findUnique({
      where: { assessmentQuestionId: fixture.question.id },
    });
    expect(responseAfterFirst?.value).toEqual(["policy-1.pdf"]);

    await prisma.answerReview.create({
      data: {
        responseId: responseAfterFirst!.id,
        decision: "APPROVED",
      },
    });

    const second = await append(fixture, "policy-2.pdf");
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.fileNames).toEqual(["policy-1.pdf", "policy-2.pdf"]);

    const responseAfterSecond = await prisma.response.findUnique({
      where: { assessmentQuestionId: fixture.question.id },
      include: { review: true },
    });
    expect(responseAfterSecond?.value).toEqual([
      "policy-1.pdf",
      "policy-2.pdf",
    ]);
    expect(responseAfterSecond?.review).toBeNull();
    expect(
      await prisma.evidence.count({
        where: { assessmentQuestionId: fixture.question.id },
      }),
    ).toBe(2);
    expect(
      (
        await prisma.assessment.findUnique({
          where: { id: fixture.assessment.id },
        })
      )?.status,
    ).toBe("IN_PROGRESS");
  });

  it("removes one file at a time and clears the answer only after the last file", async () => {
    const fixture = await createFixture();
    const first = await append(fixture, "policy-1.pdf");
    const second = await append(fixture, "policy-2.pdf");
    if (!first.ok || !second.ok) {
      throw new Error("Failed to create evidence fixture");
    }

    const firstRemoval = await removePortalEvidence({
      token: fixture.token,
      evidenceId: first.evidence.id,
    });
    expect(firstRemoval).toMatchObject({
      ok: true,
      fileNames: ["policy-2.pdf"],
      storageKey: `${fixture.assessment.id}/policy-1.pdf`,
    });

    const responseAfterFirstRemoval = await prisma.response.findUnique({
      where: { assessmentQuestionId: fixture.question.id },
    });
    expect(responseAfterFirstRemoval?.value).toEqual(["policy-2.pdf"]);
    expect(
      hasAnswer({
        value: responseAfterFirstRemoval?.value as string[],
        isNotApplicable: false,
      }),
    ).toBe(true);

    await prisma.answerReview.create({
      data: {
        responseId: responseAfterFirstRemoval!.id,
        decision: "APPROVED",
      },
    });

    const secondRemoval = await removePortalEvidence({
      token: fixture.token,
      evidenceId: second.evidence.id,
    });
    expect(secondRemoval).toMatchObject({
      ok: true,
      fileNames: [],
    });

    const responseAfterSecondRemoval = await prisma.response.findUnique({
      where: { assessmentQuestionId: fixture.question.id },
      include: { review: true },
    });
    expect(responseAfterSecondRemoval?.value).toBeNull();
    expect(responseAfterSecondRemoval?.review).toBeNull();
    expect(
      hasAnswer({
        value: responseAfterSecondRemoval?.value as string[] | null,
        isNotApplicable: false,
      }),
    ).toBe(false);
    expect(
      await prisma.evidence.count({
        where: { assessmentQuestionId: fixture.question.id },
      }),
    ).toBe(0);
  });

  it("enforces the per-question evidence cap", async () => {
    const fixture = await createFixture();
    for (let index = 0; index < MAX_EVIDENCE_FILES_PER_QUESTION; index += 1) {
      const result = await append(fixture, `policy-${index}.pdf`);
      expect(result.ok).toBe(true);
    }

    const overflow = await append(fixture, "policy-overflow.pdf");
    expect(overflow).toEqual({ ok: false, reason: "tooMany" });

    const evidence = await prisma.evidence.findMany({
      where: { assessmentQuestionId: fixture.question.id },
    });
    expect(evidence).toHaveLength(MAX_EVIDENCE_FILES_PER_QUESTION);
  });

  it("preserves a legacy single-string response when appending evidence", async () => {
    const fixture = await createFixture();
    await prisma.evidence.create({
      data: {
        assessmentId: fixture.assessment.id,
        assessmentQuestionId: fixture.question.id,
        fileName: "legacy-policy.pdf",
        storageKey: `${fixture.assessment.id}/legacy-policy.pdf`,
        mimeType: "application/pdf",
        sizeBytes: 32,
      },
    });
    await prisma.response.create({
      data: {
        assessmentId: fixture.assessment.id,
        assessmentQuestionId: fixture.question.id,
        value: "legacy-policy.pdf",
        isNotApplicable: false,
      },
    });

    const result = await append(fixture, "new-policy.pdf");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.fileNames).toEqual(["legacy-policy.pdf", "new-policy.pdf"]);

    const response = await prisma.response.findUnique({
      where: { assessmentQuestionId: fixture.question.id },
    });
    expect(response?.value).toEqual(["legacy-policy.pdf", "new-policy.pdf"]);
  });

  it("does not remove evidence belonging to another assessment", async () => {
    const owner = await createFixture();
    const other = await createFixture();
    const added = await append(owner, "owned-policy.pdf");
    if (!added.ok) {
      throw new Error("Failed to create evidence fixture");
    }

    const removal = await removePortalEvidence({
      token: other.token,
      evidenceId: added.evidence.id,
    });
    expect(removal).toEqual({ ok: false, reason: "notFound" });
    expect(
      await prisma.evidence.count({ where: { id: added.evidence.id } }),
    ).toBe(1);
  });

  it("rejects an evidence append racing with assessment submission", async () => {
    const fixture = await createFixture();
    let signalLock: () => void = () => {};
    const locked = new Promise<void>((resolve) => {
      signalLock = resolve;
    });

    const submission = prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "assessments" WHERE id = ${fixture.assessment.id} FOR UPDATE`;
      signalLock();
      await new Promise((resolve) => setTimeout(resolve, 300));
      await tx.assessment.update({
        where: { id: fixture.assessment.id },
        data: { status: "SUBMITTED", submittedAt: new Date() },
      });
    });

    await locked;
    const result = await append(fixture, "racing-policy.pdf");
    await submission;

    expect(result).toEqual({ ok: false, reason: "locked" });
    expect(
      await prisma.evidence.count({
        where: { assessmentQuestionId: fixture.question.id },
      }),
    ).toBe(0);
    expect(
      await prisma.response.count({
        where: { assessmentQuestionId: fixture.question.id },
      }),
    ).toBe(0);
  });

  it("rejects an evidence removal racing with assessment submission", async () => {
    const fixture = await createFixture();
    const added = await append(fixture, "racing-removal.pdf");
    if (!added.ok) {
      throw new Error("Failed to create evidence fixture");
    }
    let signalLock: () => void = () => {};
    const locked = new Promise<void>((resolve) => {
      signalLock = resolve;
    });

    const submission = prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "assessments" WHERE id = ${fixture.assessment.id} FOR UPDATE`;
      signalLock();
      await new Promise((resolve) => setTimeout(resolve, 300));
      await tx.assessment.update({
        where: { id: fixture.assessment.id },
        data: { status: "SUBMITTED", submittedAt: new Date() },
      });
    });

    await locked;
    const result = await removePortalEvidence({
      token: fixture.token,
      evidenceId: added.evidence.id,
    });
    await submission;

    expect(result).toEqual({ ok: false, reason: "locked" });
    expect(
      await prisma.evidence.count({
        where: { assessmentQuestionId: fixture.question.id },
      }),
    ).toBe(1);
  });

  it("rejects edits for locked assessments and non-file questions", async () => {
    const locked = await createFixture({ status: "SUBMITTED" });
    expect(await append(locked, "locked.pdf")).toEqual({
      ok: false,
      reason: "locked",
    });
    expect(
      await removePortalEvidence({
        token: locked.token,
        evidenceId: "missing",
      }),
    ).toEqual({ ok: false, reason: "locked" });

    const expired = await createFixture({ expired: true });
    expect(await append(expired, "expired.pdf")).toEqual({
      ok: false,
      reason: "locked",
    });

    const fixture = await createFixture();
    const nonFileQuestion = await prisma.assessmentQuestion.create({
      data: {
        assessmentId: fixture.assessment.id,
        sectionTitle: "General",
        text: "Describe access",
        type: "FREE_TEXT",
        riskWeight: "MEDIUM",
        required: false,
        order: 1,
      },
    });
    const result = await appendPortalEvidence({
      token: fixture.token,
      assessmentQuestionId: nonFileQuestion.id,
      fileName: "not-allowed.pdf",
      storageKey: `${fixture.assessment.id}/not-allowed.pdf`,
      mimeType: "application/pdf",
      sizeBytes: 32,
    });
    expect(result).toEqual({ ok: false, reason: "notFound" });
  });

  it("rejects evidence uploads to conditionally hidden file questions", async () => {
    const fixture = await createFixture();
    const controller = await prisma.assessmentQuestion.create({
      data: {
        assessmentId: fixture.assessment.id,
        sectionTitle: "General",
        text: "Do you store customer data?",
        type: "YES_NO",
        riskWeight: "MEDIUM",
        required: true,
        order: 1,
      },
    });
    await prisma.assessmentQuestion.update({
      where: { id: fixture.question.id },
      data: {
        conditionalLogic: {
          match: "all",
          rules: [
            { questionId: controller.id, operator: "equals", value: "YES" },
          ],
        },
      },
    });

    const hidden = await append(fixture, "hidden-policy.pdf");
    expect(hidden).toEqual({ ok: false, reason: "notFound" });
    expect(
      await prisma.evidence.count({
        where: { assessmentQuestionId: fixture.question.id },
      }),
    ).toBe(0);

    await prisma.response.create({
      data: {
        assessmentId: fixture.assessment.id,
        assessmentQuestionId: controller.id,
        value: "YES",
        isNotApplicable: false,
      },
    });
    const visible = await append(fixture, "visible-policy.pdf");
    expect(visible.ok).toBe(true);
  });

  it("rejects forged file-upload answers without stored evidence", async () => {
    const fixture = await createFixture();
    const saved = await saveResponsesForInternalUse(fixture.token, [
      {
        assessmentQuestionId: fixture.question.id,
        value: "forged-policy.pdf",
        isNotApplicable: false,
      },
    ]);
    expect(saved).toEqual({ ok: true });
    const response = await prisma.response.findUnique({
      where: { assessmentQuestionId: fixture.question.id },
    });
    expect(response?.value).toBeNull();

    const submitted = await submitAssessment(fixture.token);
    expect(submitted).toMatchObject({
      ok: false,
      missing: 1,
      missingQuestionIds: [fixture.question.id],
    });

    await prisma.response.update({
      where: { assessmentQuestionId: fixture.question.id },
      data: { value: ["forged-policy.pdf"] },
    });
    const forgedSubmit = await submitAssessment(fixture.token);
    expect(forgedSubmit).toMatchObject({
      ok: false,
      missing: 1,
      missingQuestionIds: [fixture.question.id],
    });
  });
});
