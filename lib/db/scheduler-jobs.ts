import {
  type Prisma,
  type WebhookEvent,
} from "../../prisma/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { type SchedulerJobFailure } from "@/lib/scheduler-status";

export type NotificationDedupeLookupKey = {
  assessmentId?: string;
  type: string;
  sentTo?: string;
  subject?: string;
  dedupeKey?: string;
  status?: string;
};

export type NotificationDedupeSourceRow = {
  assessmentId: string | null;
  type: string;
  sentTo: string;
  subject: string | null;
  dedupeKey: string | null;
  status: string | null;
};

export function createWebhookTriggerRecord(data: {
  event: WebhookEvent;
  entityId: string;
  windowKey: string;
  createdAt: Date;
}) {
  return prisma.webhookTrigger.create({ data });
}

export async function findNotificationDedupeSourceRows(
  keys: NotificationDedupeLookupKey[],
): Promise<NotificationDedupeSourceRow[]> {
  if (keys.length === 0) return [];
  const dedupeKeys = keys.filter(
    (key): key is NotificationDedupeLookupKey & { assessmentId: string } =>
      typeof key.assessmentId === "string" && key.assessmentId.length > 0,
  );
  const [rows, dedupeRows] = await Promise.all([
    prisma.notificationLog.findMany({
      where: {
        OR: keys.map((key) => ({
          assessmentId: key.assessmentId,
          type: key.type,
          sentTo: key.sentTo,
          subject: key.subject,
          dedupeKey: key.dedupeKey ?? null,
          ...(key.status ? { status: key.status } : {}),
        })),
      },
      select: {
        assessmentId: true,
        type: true,
        sentTo: true,
        subject: true,
        dedupeKey: true,
        status: true,
      },
    }),
    dedupeKeys.length === 0
      ? Promise.resolve([])
      : prisma.notificationDedupe.findMany({
          where: {
            OR: dedupeKeys.map((key) => ({
              assessmentId: key.assessmentId,
              type: key.type,
              sentTo: key.sentTo,
              subject: key.subject,
              dedupeKey: key.dedupeKey ?? "",
              ...(key.status ? { status: key.status } : {}),
            })),
          },
          select: {
            assessmentId: true,
            type: true,
            sentTo: true,
            subject: true,
            dedupeKey: true,
            status: true,
          },
        }),
  ]);
  return [...rows, ...dedupeRows].map((row) => ({
    assessmentId: row.assessmentId,
    type: row.type,
    sentTo: row.sentTo,
    subject: row.subject,
    dedupeKey: row.dedupeKey,
    status: row.status,
  }));
}

export async function deleteNotificationLogsBefore(
  cutoff: Date,
): Promise<number> {
  const { count } = await prisma.notificationLog.deleteMany({
    where: { sentAt: { lt: cutoff } },
  });
  return count;
}

export function listActiveAssessmentIds() {
  return prisma.assessment.findMany({
    where: { status: { in: ["SENT", "IN_PROGRESS"] } },
    select: { id: true },
  });
}

export async function deleteWebhookTriggersBefore(
  cutoff: Date,
  activeAssessmentIds: string[],
): Promise<number> {
  const where: Prisma.WebhookTriggerWhereInput =
    activeAssessmentIds.length > 0
      ? {
          createdAt: { lt: cutoff },
          OR: [
            { event: { not: "ASSESSMENT_OVERDUE" } },
            { entityId: { notIn: activeAssessmentIds } },
          ],
        }
      : { createdAt: { lt: cutoff } };
  const { count } = await prisma.webhookTrigger.deleteMany({ where });
  return count;
}

export function listRecurringAssessmentsForRun(now: Date) {
  return prisma.assessment.findMany({
    where: {
      recurrence: { not: "NONE" },
      nextRunAt: { lte: now },
      status: { not: "DRAFT" },
      templateId: { not: null },
    },
  });
}

export function listOverdueAssessmentsForWebhooks(overdueSince: Date) {
  return prisma.assessment.findMany({
    where: {
      status: { in: ["SENT", "IN_PROGRESS"] },
      dueDate: { lte: overdueSince },
    },
    include: { vendor: { select: { name: true } } },
  });
}

export function listDueAssessmentsForReminders(dayStart: Date, dayEnd: Date) {
  return prisma.assessment.findMany({
    where: {
      status: { in: ["SENT", "IN_PROGRESS"] },
      dueDate: {
        gte: dayStart,
        lte: dayEnd,
      },
    },
    include: { vendor: { select: { name: true, contactEmail: true } } },
  });
}

export function listOverdueAssessmentsForEscalations(overdueSince: Date) {
  return prisma.assessment.findMany({
    where: {
      status: { in: ["SENT", "IN_PROGRESS"] },
      dueDate: { lte: overdueSince },
    },
    include: {
      vendor: { select: { name: true, contactEmail: true } },
      reviewer: { select: { email: true, name: true } },
    },
  });
}

export function listExpiringContracts(dayStart: Date, dayEnd: Date) {
  return prisma.vendor.findMany({
    where: { contractRenewalDate: { gte: dayStart, lte: dayEnd } },
    select: {
      id: true,
      name: true,
      contractRenewalDate: true,
      owner: { select: { email: true } },
    },
  });
}

export async function deleteAuditLogsBefore(cutoff: Date): Promise<number> {
  const { count } = await prisma.auditLog.deleteMany({
    where: { createdAt: { lt: cutoff } },
  });
  return count;
}

export async function listOrphanSweepReferences() {
  const [evidence, attachments, badges, subprocessors] = await Promise.all([
    prisma.evidence.findMany({ select: { storageKey: true } }),
    prisma.attachment.findMany({ select: { storageKey: true } }),
    prisma.trustCenterBadge.findMany({
      where: { imageKey: { not: "" } },
      select: { imageKey: true },
    }),
    prisma.trustCenterSubprocessor.findMany({
      where: { logoKey: { not: "" } },
      select: { logoKey: true },
    }),
  ]);
  return {
    evidenceKeys: evidence.map((row) => row.storageKey),
    attachmentKeys: attachments.map((row) => row.storageKey),
    badgeImageKeys: badges.map((row) => row.imageKey),
    subprocessorLogoKeys: subprocessors.map((row) => row.logoKey),
  };
}

export async function persistSchedulerRunSummary(params: {
  runAt: string;
  failures: SchedulerJobFailure[];
}): Promise<void> {
  const failureSummary = {
    runAt: params.runAt,
    failures: params.failures,
  };
  await prisma.$transaction([
    prisma.appSetting.upsert({
      where: { key: "cron.lastRun" },
      update: { value: params.runAt },
      create: { key: "cron.lastRun", value: params.runAt, category: "cron" },
    }),
    prisma.appSetting.upsert({
      where: { key: "cron.lastFailures" },
      update: { value: failureSummary },
      create: {
        key: "cron.lastFailures",
        value: failureSummary,
        category: "cron",
      },
    }),
  ]);
}
