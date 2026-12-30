import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const mocks = vi.hoisted(() => ({
  sendEmail: vi.fn(),
  logAudit: vi.fn(),
  requirePermission: vi.fn(),
  getCurrentUser: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  requirePermission: mocks.requirePermission,
  getCurrentUser: mocks.getCurrentUser,
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
}));

vi.mock("@/lib/email/mailer", () => ({
  sendEmail: mocks.sendEmail,
}));

vi.mock("@/lib/audit-best-effort", () => ({
  logAuditBestEffort: (...args: unknown[]) => mocks.logAudit(...args),
}));

import { sendBackToVendorAction } from "@/lib/actions/collaboration";
import {
  claimSendBackToVendor,
  hasRetryableClarificationEmails,
} from "@/lib/db/collaboration";
import { AUDIT_ACTIONS } from "@/lib/db/audit";
import { prisma } from "@/lib/prisma";
import { COMMENT_MAX_LENGTH } from "@/lib/portal";
import { encryptAccessToken, hashToken } from "@/lib/tokens";

const PREFIX = `send-back-action-${Date.now()}`;
const ACTOR_ID = "send-back-actor";
const VENDOR_EMAIL = "vendor-send-back@example.test";
const createdVendorIds: string[] = [];

function sendBackForm(assessmentId: string, message = "Please clarify") {
  const formData = new FormData();
  formData.set("assessmentId", assessmentId);
  formData.set("message", message);
  return formData;
}

async function createSubmittedAssessment(
  options: {
    portalRecipients?: string[];
    accessToken?: string | null;
    title?: string;
  } = {},
) {
  const vendor = await prisma.vendor.create({
    data: {
      name: `${PREFIX} Vendor ${createdVendorIds.length}`,
      contactEmail: VENDOR_EMAIL,
    },
  });
  createdVendorIds.push(vendor.id);
  const token =
    options.accessToken === undefined
      ? `token-${createdVendorIds.length}-${Date.now()}`
      : options.accessToken;
  const assessment = await prisma.assessment.create({
    data: {
      vendorId: vendor.id,
      title: options.title ?? "Send back assessment",
      status: "SUBMITTED",
      submittedAt: new Date("2030-01-01T00:00:00.000Z"),
      dueDate: new Date("2030-01-15T00:00:00.000Z"),
      portalRecipients: options.portalRecipients ?? [],
      accessToken: token ? encryptAccessToken(token) : null,
      tokenHash: token ? hashToken(token) : null,
      tokenExpiresAt: new Date(Date.now() - 60 * 60 * 1000),
    },
  });
  return { assessment, token };
}

function dedupeRowsFor(assessmentId: string) {
  return prisma.notificationDedupe.findMany({
    where: { assessmentId, type: "CLARIFICATION" },
    orderBy: { sentTo: "asc" },
  });
}

beforeAll(() => {
  return prisma.vendor.deleteMany({ where: { name: { startsWith: PREFIX } } });
});

beforeEach(() => {
  mocks.sendEmail.mockReset();
  mocks.sendEmail.mockResolvedValue({
    ok: true,
    subject: "Clarification",
    notificationLogId: "log-1",
  });
  mocks.logAudit.mockReset();
  mocks.logAudit.mockResolvedValue(undefined);
  mocks.requirePermission.mockReset();
  mocks.requirePermission.mockResolvedValue({
    id: ACTOR_ID,
    permissions: ["assessments:review"],
  });
  mocks.getCurrentUser.mockReset();
  mocks.getCurrentUser.mockResolvedValue({
    id: ACTOR_ID,
    name: "Reviewer",
    email: "reviewer@example.test",
  });
});

afterEach(async () => {
  const ids = createdVendorIds.splice(0);
  if (ids.length > 0) {
    await prisma.vendor.deleteMany({ where: { id: { in: ids } } });
  }
});

afterAll(async () => {
  await prisma.vendor.deleteMany({ where: { name: { startsWith: PREFIX } } });
  await prisma.$disconnect();
});

describe("sendBackToVendorAction (integration)", () => {
  it("atomically transitions and emails each portal recipient once", async () => {
    const { assessment, token } = await createSubmittedAssessment({
      portalRecipients: ["first@example.test", "second@example.test"],
      title: "Atomic send back",
    });

    const result = await sendBackToVendorAction(
      undefined,
      sendBackForm(assessment.id, "Explain the gap"),
    );

    expect(result).toEqual({ ok: true });
    expect(mocks.sendEmail).toHaveBeenCalledTimes(2);
    expect(mocks.sendEmail).toHaveBeenCalledWith(
      "first@example.test",
      "clarification",
      {
        vendorName: expect.stringContaining(PREFIX),
        assessmentTitle: "Atomic send back",
        portalUrl: expect.stringContaining(`/portal/${token}`),
        dueDate: "2030-01-15",
        message: "Explain the gap",
      },
      {
        assessmentId: assessment.id,
        sentById: ACTOR_ID,
        dedupeKey: expect.any(String),
      },
    );
    expect(mocks.sendEmail).toHaveBeenCalledWith(
      "second@example.test",
      "clarification",
      expect.objectContaining({ message: "Explain the gap" }),
      {
        assessmentId: assessment.id,
        sentById: ACTOR_ID,
        dedupeKey: expect.any(String),
      },
    );
    const updated = await prisma.assessment.findUniqueOrThrow({
      where: { id: assessment.id },
      select: { status: true, tokenExpiresAt: true },
    });
    expect(updated.status).toBe("IN_PROGRESS");
    expect(updated.tokenExpiresAt?.getTime()).toBeGreaterThan(Date.now());
    const dedupeRows = await dedupeRowsFor(assessment.id);
    expect(dedupeRows).toHaveLength(2);
    expect(dedupeRows.every((row) => row.status === "SENT")).toBe(true);
    expect(mocks.logAudit).toHaveBeenCalledTimes(1);
    expect(mocks.logAudit).toHaveBeenCalledWith(
      ACTOR_ID,
      AUDIT_ACTIONS.SEND_BACK_TO_VENDOR,
      "Assessment",
      assessment.id,
    );
  });

  it("falls back to the vendor contact email and fallback message", async () => {
    const { assessment } = await createSubmittedAssessment();

    const result = await sendBackToVendorAction(
      undefined,
      sendBackForm(assessment.id, ""),
    );

    expect(result).toEqual({ ok: true });
    expect(mocks.sendEmail).toHaveBeenCalledWith(
      VENDOR_EMAIL,
      "clarification",
      expect.objectContaining({ message: "emailFallback" }),
      {
        assessmentId: assessment.id,
        sentById: ACTOR_ID,
        dedupeKey: expect.any(String),
      },
    );
  });

  it("serializes concurrent requests so only the winner sends email", async () => {
    const { assessment } = await createSubmittedAssessment({
      portalRecipients: ["winner@example.test"],
    });
    let releaseEmail: (() => void) | undefined;
    let signalEmailStarted: (() => void) | undefined;
    const emailStarted = new Promise<void>((resolve) => {
      signalEmailStarted = resolve;
    });
    mocks.sendEmail.mockImplementationOnce(async () => {
      signalEmailStarted?.();
      await new Promise<void>((resolve) => {
        releaseEmail = resolve;
      });
      return {
        ok: true,
        subject: "Clarification",
        notificationLogId: "log-winner",
      };
    });

    const firstPromise = sendBackToVendorAction(
      undefined,
      sendBackForm(assessment.id),
    );
    await emailStarted;
    const secondResult = await sendBackToVendorAction(
      undefined,
      sendBackForm(assessment.id),
    );

    expect(secondResult).toEqual({ ok: false, message: "invalidInput" });
    expect(mocks.sendEmail).toHaveBeenCalledTimes(1);
    releaseEmail?.();
    await expect(firstPromise).resolves.toEqual({ ok: true });
    expect(mocks.sendEmail).toHaveBeenCalledTimes(1);
    expect(mocks.logAudit).toHaveBeenCalledTimes(1);
  });

  it("retries only failed recipients without re-sending to succeeded recipients", async () => {
    const { assessment } = await createSubmittedAssessment({
      portalRecipients: ["ok@example.test", "failed@example.test"],
    });
    mocks.sendEmail
      .mockResolvedValueOnce({
        ok: true,
        subject: "Clarification",
        notificationLogId: "log-ok",
      })
      .mockResolvedValueOnce({
        ok: false,
        subject: "Clarification",
        notificationLogId: "log-failed",
      });

    const firstResult = await sendBackToVendorAction(
      undefined,
      sendBackForm(assessment.id, "First pass"),
    );

    expect(firstResult).toEqual({
      ok: false,
      message: "emailFailedRetry",
      refresh: true,
    });
    const assessmentAfterFailure = await prisma.assessment.findUniqueOrThrow({
      where: { id: assessment.id },
      select: { status: true },
    });
    expect(assessmentAfterFailure.status).toBe("IN_PROGRESS");
    expect(await hasRetryableClarificationEmails(assessment.id)).toBe(true);
    expect(
      (await dedupeRowsFor(assessment.id)).map((row) => [
        row.sentTo,
        row.status,
      ]),
    ).toEqual([
      ["failed@example.test", "FAILED"],
      ["ok@example.test", "SENT"],
    ]);
    expect(mocks.logAudit).toHaveBeenCalledTimes(1);

    mocks.sendEmail.mockReset();
    mocks.sendEmail.mockResolvedValue({
      ok: true,
      subject: "Clarification",
      notificationLogId: "log-retry",
    });
    const retryResult = await sendBackToVendorAction(
      undefined,
      sendBackForm(assessment.id, "Retry pass"),
    );

    expect(retryResult).toEqual({ ok: true });
    expect(await hasRetryableClarificationEmails(assessment.id)).toBe(false);
    expect(mocks.sendEmail).toHaveBeenCalledTimes(1);
    expect(mocks.sendEmail).toHaveBeenCalledWith(
      "failed@example.test",
      "clarification",
      expect.objectContaining({ message: "Retry pass" }),
      {
        assessmentId: assessment.id,
        sentById: ACTOR_ID,
        dedupeKey: expect.any(String),
      },
    );
    expect(
      (await dedupeRowsFor(assessment.id)).map((row) => [
        row.sentTo,
        row.status,
      ]),
    ).toEqual([
      ["failed@example.test", "SENT"],
      ["ok@example.test", "SENT"],
    ]);
    expect(mocks.logAudit).toHaveBeenCalledTimes(1);
  });

  it("marks thrown email errors as failed and recovers on retry", async () => {
    const { assessment } = await createSubmittedAssessment({
      portalRecipients: ["explode@example.test"],
    });
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    mocks.sendEmail.mockRejectedValueOnce(new Error("smtp exploded"));
    try {
      const result = await sendBackToVendorAction(
        undefined,
        sendBackForm(assessment.id),
      );
      expect(result).toEqual({
        ok: false,
        message: "emailFailedRetry",
        refresh: true,
      });
      expect(consoleError).toHaveBeenCalledWith(
        "Failed to send clarification email:",
        "smtp exploded",
      );
    } finally {
      consoleError.mockRestore();
    }
    const afterThrow = await dedupeRowsFor(assessment.id);
    expect(afterThrow[0]?.status).toBe("FAILED");

    mocks.sendEmail.mockReset();
    mocks.sendEmail.mockResolvedValue({
      ok: true,
      subject: "Clarification",
      notificationLogId: "log-recovered",
    });
    await expect(
      sendBackToVendorAction(undefined, sendBackForm(assessment.id)),
    ).resolves.toEqual({ ok: true });
    expect((await dedupeRowsFor(assessment.id))[0]?.status).toBe("SENT");
  });

  it("recovers a stale PENDING recipient claim", async () => {
    const { assessment } = await createSubmittedAssessment({
      portalRecipients: ["stale@example.test"],
    });
    const claim = await claimSendBackToVendor(assessment.id);
    expect(claim?.mode).toBe("started");
    await prisma.notificationDedupe.updateMany({
      where: {
        assessmentId: assessment.id,
        type: "CLARIFICATION",
      },
      data: {
        status: "PENDING",
        sentAt: new Date(Date.now() - 10 * 60 * 1000),
      },
    });

    const result = await sendBackToVendorAction(
      undefined,
      sendBackForm(assessment.id),
    );

    expect(result).toEqual({ ok: true });
    expect(mocks.sendEmail).toHaveBeenCalledTimes(1);
    expect((await dedupeRowsFor(assessment.id))[0]?.status).toBe("SENT");
  });

  it("rejects unusable tokens and over-length messages without transitioning", async () => {
    const revoked = await createSubmittedAssessment({
      portalRecipients: ["revoked@example.test"],
      accessToken: null,
    });
    const revokedResult = await sendBackToVendorAction(
      undefined,
      sendBackForm(revoked.assessment.id),
    );
    expect(revokedResult).toEqual({
      ok: false,
      message: "invalidInput",
    });
    expect(mocks.sendEmail).not.toHaveBeenCalled();
    expect(mocks.logAudit).not.toHaveBeenCalled();
    expect(
      (
        await prisma.assessment.findUniqueOrThrow({
          where: { id: revoked.assessment.id },
          select: { status: true },
        })
      ).status,
    ).toBe("SUBMITTED");

    const normal = await createSubmittedAssessment();
    const tooLongResult = await sendBackToVendorAction(
      undefined,
      sendBackForm(normal.assessment.id, "x".repeat(COMMENT_MAX_LENGTH + 1)),
    );
    expect(tooLongResult).toEqual({
      ok: false,
      message: "invalidInput",
    });
    expect(mocks.sendEmail).not.toHaveBeenCalled();
    expect(
      (
        await prisma.assessment.findUniqueOrThrow({
          where: { id: normal.assessment.id },
          select: { status: true },
        })
      ).status,
    ).toBe("SUBMITTED");
    expect(await dedupeRowsFor(normal.assessment.id)).toHaveLength(0);
  });

  it("only reports retryable clarification rows for the current send-back cycle", async () => {
    const { assessment } = await createSubmittedAssessment({
      portalRecipients: ["current-cycle@example.test"],
    });
    const currentCycle = (
      assessment.submittedAt ?? assessment.createdAt
    ).toISOString();
    await prisma.notificationDedupe.createMany({
      data: [
        {
          assessmentId: assessment.id,
          type: "CLARIFICATION",
          sentTo: "old-cycle@example.test",
          dedupeKey: "older-cycle",
          status: "FAILED",
        },
        {
          assessmentId: assessment.id,
          type: "CLARIFICATION",
          sentTo: "old-pending@example.test",
          dedupeKey: "older-pending-cycle",
          status: "PENDING",
          sentAt: new Date(Date.now() - 10 * 60 * 1000),
        },
      ],
    });
    expect(await hasRetryableClarificationEmails(assessment.id)).toBe(false);

    await prisma.notificationDedupe.create({
      data: {
        assessmentId: assessment.id,
        type: "CLARIFICATION",
        sentTo: "current-cycle@example.test",
        dedupeKey: currentCycle,
        status: "FAILED",
      },
    });
    expect(await hasRetryableClarificationEmails(assessment.id)).toBe(true);
  });

  it("requires review permission", async () => {
    const { assessment } = await createSubmittedAssessment();
    mocks.requirePermission.mockRejectedValueOnce(new Error("forbidden"));

    await expect(
      sendBackToVendorAction(undefined, sendBackForm(assessment.id)),
    ).rejects.toThrow("forbidden");
    expect(mocks.sendEmail).not.toHaveBeenCalled();
    expect(
      (
        await prisma.assessment.findUniqueOrThrow({
          where: { id: assessment.id },
          select: { status: true },
        })
      ).status,
    ).toBe("SUBMITTED");
  });
});
