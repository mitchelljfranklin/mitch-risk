import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { prisma } from "@/lib/prisma";
import {
  getEmailLogSummary,
  getNotificationCounts,
  listEmailLogs,
} from "@/lib/db/notifications";
import { hashToken } from "@/lib/tokens";

const VENDOR_NAME = "P27 Notif Vendor";
const TEMPLATE_NAME = "P27 Notif Template";

import { createAssessment, sendAssessment } from "@/lib/db/assessments";
import {
  addQuestion,
  addSection,
  createTemplate,
  publishTemplate,
} from "@/lib/db/templates";
import { createVendor } from "@/lib/db/vendors";
import { type QuestionInput } from "@/lib/schemas/template";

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
  // Only remove this test's own fixtures. The assertions check invariants
  // (non-negative counts, total = sum of parts, and >= 1 after submitting),
  // so there is no need to wipe unrelated notification logs.
  await prisma.vendor.deleteMany({ where: { name: VENDOR_NAME } });
  await prisma.template.deleteMany({ where: { name: TEMPLATE_NAME } });
}

beforeAll(cleanup);

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

describe("email log summary (integration)", () => {
  it("counts recent failures, all failures and sent messages", async () => {
    const now = new Date();
    const marker = `summary-${randomUUID()}`;
    const before = await getEmailLogSummary(now);
    const created = await prisma.notificationLog.createManyAndReturn({
      data: [
        {
          type: "TEST",
          sentTo: `${marker}-recent@example.test`,
          subject: "Recent failed",
          status: "FAILED",
          sentAt: new Date(now.getTime() - 60 * 60 * 1000),
        },
        {
          type: "TEST",
          sentTo: `${marker}-old@example.test`,
          subject: "Old failed",
          status: "FAILED",
          sentAt: new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000),
        },
        {
          type: "TEST",
          sentTo: `${marker}-sent@example.test`,
          subject: "Sent",
          status: "SENT",
          sentAt: now,
        },
      ],
      select: { id: true },
    });
    try {
      const after = await getEmailLogSummary(now);
      expect(after.failedLast24h).toBe(before.failedLast24h + 1);
      expect(after.failedTotal).toBe(before.failedTotal + 2);
      expect(after.sentTotal).toBe(before.sentTotal + 1);
    } finally {
      await prisma.notificationLog.deleteMany({
        where: { id: { in: created.map((log) => log.id) } },
      });
    }
  });
});

describe("notification counts (integration)", () => {
  it("returns non-negative counts whose total is the sum of its parts", async () => {
    const counts = await getNotificationCounts();
    expect(counts.unreviewedSubmissions).toBeGreaterThanOrEqual(0);
    expect(counts.overdueAssessments).toBeGreaterThanOrEqual(0);
    expect(counts.clarificationsAwaitingVendor).toBeGreaterThanOrEqual(0);
    expect(counts.failedEmails).toBeGreaterThanOrEqual(0);
    expect(counts.total).toBe(
      counts.unreviewedSubmissions +
        counts.overdueAssessments +
        counts.clarificationsAwaitingVendor +
        counts.failedEmails,
    );
  });

  it("counts stale RETRYING logs as failed attention items but not fresh retries", async () => {
    const before = await getNotificationCounts();
    const staleLog = await prisma.notificationLog.create({
      data: {
        type: "TEST",
        sentTo: "attention-stale-retry@example.test",
        subject: "Stale retry",
        status: "RETRYING",
        sentAt: new Date(Date.now() - 10 * 60 * 1000),
      },
      select: { id: true },
    });
    const freshLog = await prisma.notificationLog.create({
      data: {
        type: "TEST",
        sentTo: "attention-fresh-retry@example.test",
        subject: "Fresh retry",
        status: "RETRYING",
        sentAt: new Date(),
      },
      select: { id: true },
    });
    try {
      const afterBoth = await getNotificationCounts();
      expect(afterBoth.failedEmails).toBe(before.failedEmails + 1);
    } finally {
      await prisma.notificationLog.deleteMany({
        where: { id: { in: [staleLog.id, freshLog.id] } },
      });
    }
  });

  it("computes retry availability from claims, assessment context, and portal-token usability", async () => {
    const recipient = `retry-availability-${Date.now()}@example.test`;
    const vendor = await prisma.vendor.create({
      data: {
        name: `Retry Availability Vendor ${randomUUID()}`,
        contactEmail: recipient,
      },
      select: { id: true },
    });
    const usableAssessment = await prisma.assessment.create({
      data: {
        vendorId: vendor.id,
        title: "Retry availability usable",
        status: "SENT",
        accessToken: `retry-token-${randomUUID()}`,
        tokenHash: `retry-hash-${randomUUID()}`,
        tokenExpiresAt: new Date(Date.now() + 60 * 60 * 1000),
      },
      select: { id: true },
    });
    const expiredAssessment = await prisma.assessment.create({
      data: {
        vendorId: vendor.id,
        title: "Retry availability expired",
        status: "SENT",
        accessToken: `retry-token-${randomUUID()}`,
        tokenHash: `retry-hash-${randomUUID()}`,
        tokenExpiresAt: new Date(Date.now() - 1000),
      },
      select: { id: true },
    });
    const olderSentAt = new Date(Date.now() - 10 * 60 * 1000);
    const logs = await prisma.notificationLog.createManyAndReturn({
      data: [
        {
          type: "REMINDER",
          sentTo: recipient,
          subject: "Failed retryable",
          status: "FAILED",
          assessmentId: usableAssessment.id,
          sentAt: olderSentAt,
        },
        {
          type: "REMINDER",
          sentTo: recipient,
          subject: "Fresh retrying",
          status: "RETRYING",
          assessmentId: usableAssessment.id,
          sentAt: new Date(),
        },
        {
          type: "REMINDER",
          sentTo: recipient,
          subject: "Stale retrying",
          status: "RETRYING",
          assessmentId: usableAssessment.id,
          sentAt: olderSentAt,
        },
        {
          type: "REMINDER",
          sentTo: recipient,
          subject: "Missing assessment",
          status: "FAILED",
          assessmentId: null,
          sentAt: olderSentAt,
        },
        {
          type: "REMINDER",
          sentTo: recipient,
          subject: "Expired portal token",
          status: "FAILED",
          assessmentId: expiredAssessment.id,
          sentAt: olderSentAt,
        },
        {
          type: "ESCALATION",
          sentTo: recipient,
          subject: "Escalation without usable token",
          status: "FAILED",
          assessmentId: expiredAssessment.id,
          sentAt: olderSentAt,
        },
        {
          type: "TEST",
          sentTo: recipient,
          subject: "Test without assessment",
          status: "FAILED",
          assessmentId: null,
          sentAt: olderSentAt,
        },
        {
          type: "EXPIRY",
          sentTo: recipient,
          subject: "Non-retryable failed",
          status: "FAILED",
          assessmentId: usableAssessment.id,
          sentAt: olderSentAt,
        },
      ],
      select: { id: true },
    });
    try {
      const result = await listEmailLogs({ recipient, pageSize: 10 });
      const retryBySubject = Object.fromEntries(
        result.entries.map((entry) => [entry.subject, entry.canRetry]),
      );
      expect(retryBySubject).toEqual({
        "Failed retryable": true,
        "Fresh retrying": false,
        "Stale retrying": true,
        "Missing assessment": false,
        "Expired portal token": false,
        "Escalation without usable token": true,
        "Test without assessment": true,
        "Non-retryable failed": false,
      });
    } finally {
      await prisma.notificationLog.deleteMany({
        where: { id: { in: logs.map((log) => log.id) } },
      });
      await prisma.vendor.delete({ where: { id: vendor.id } });
    }
  });

  it("counts only vendor-pending assessments as overdue", async () => {
    const vendor = await prisma.vendor.create({
      data: {
        name: `${VENDOR_NAME} overdue ${Date.now()}`,
        contactEmail: "notif-overdue@example.test",
      },
    });
    try {
      const assessment = await prisma.assessment.create({
        data: {
          vendorId: vendor.id,
          title: "Overdue notification test",
          status: "SUBMITTED",
          dueDate: new Date(Date.now() - 24 * 60 * 60 * 1000),
        },
      });
      const before = await getNotificationCounts();
      await prisma.assessment.update({
        where: { id: assessment.id },
        data: { status: "SENT" },
      });
      const after = await getNotificationCounts();
      expect(after.overdueAssessments).toBe(before.overdueAssessments + 1);
    } finally {
      await prisma.vendor.delete({ where: { id: vendor.id } });
    }
  });

  it("counts unreviewed submissions", async () => {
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
      contactEmail: "notif@example.test",
      tier: "",
      website: "",
      notes: "",
    });
    const assessment = await createAssessment(vendor.id, {
      title: "Notif test",
      templateId: template.id,
      dueDate: "",
      reviewerId: "",
    });
    const { accessToken: token } = await sendAssessment(assessment.id);

    const portal = await prisma.assessment.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { questions: true },
    });
    if (!portal) throw new Error("portal not found");

    await prisma.response.create({
      data: {
        assessmentId: assessment.id,
        assessmentQuestionId: portal.questions[0].id,
        value: "YES",
      },
    });
    await prisma.assessment.update({
      where: { id: assessment.id },
      data: { status: "SUBMITTED", submittedAt: new Date() },
    });

    const counts = await getNotificationCounts();
    expect(counts.unreviewedSubmissions).toBeGreaterThanOrEqual(1);
  });
});
