import { cache } from "react";

import { Prisma } from "../../prisma/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { parseFilterDate } from "@/lib/filter-values";
import { endOfUtcDay, utcDayStartOf } from "@/lib/calendar-dates";
import { resolveEmailRetryTarget } from "@/lib/email/retry-target";
import {
  NOTIFICATION_RETRY_CLAIM_STALE_MS,
  canRetryEmailLog,
} from "@/lib/email/retry-policy";
import {
  clampPageToTotal,
  normalisePage,
  normalisePageSize,
} from "@/lib/pagination";

import {
  type EmailLogFilters,
  type EmailLogResult,
  type EmailLogEntry,
} from "./notifications-types";

export { type EmailLogFilters, type EmailLogResult, type EmailLogEntry };

export type NotificationCounts = {
  unreviewedSubmissions: number;
  overdueAssessments: number;
  clarificationsAwaitingVendor: number;
  failedEmails: number;
  total: number;
};

export { NOTIFICATION_RETRY_CLAIM_STALE_MS };

export function failedEmailAttentionWhere(
  now: Date = new Date(),
): Prisma.NotificationLogWhereInput {
  const failedSince = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const staleBefore = new Date(
    now.getTime() - NOTIFICATION_RETRY_CLAIM_STALE_MS,
  );
  return {
    AND: [
      { sentAt: { gte: failedSince } },
      {
        OR: [
          { status: "FAILED" },
          { status: "RETRYING", sentAt: { lt: staleBefore } },
        ],
      },
    ],
  };
}

export const getNotificationCounts = cache(
  async (): Promise<NotificationCounts> => {
    const now = new Date();

    const [
      unreviewedSubmissions,
      overdueAssessments,
      clarificationsAwaitingVendor,
      failedEmails,
    ] = await Promise.all([
      prisma.assessment.count({
        where: { status: "SUBMITTED" },
      }),
      prisma.assessment.count({
        where: {
          dueDate: { lt: utcDayStartOf(now) },
          status: { in: ["SENT", "IN_PROGRESS"] },
        },
      }),
      prisma.assessment.count({
        where: {
          status: "IN_PROGRESS",
          responses: {
            some: {
              review: { decision: { not: "APPROVED" } },
            },
          },
        },
      }),
      prisma.notificationLog.count({
        where: failedEmailAttentionWhere(now),
      }),
    ]);

    return {
      unreviewedSubmissions,
      overdueAssessments,
      clarificationsAwaitingVendor,
      failedEmails,
      total:
        unreviewedSubmissions +
        overdueAssessments +
        clarificationsAwaitingVendor +
        failedEmails,
    };
  },
);

export type EmailLogSummary = {
  failedLast24h: number;
  failedTotal: number;
  sentTotal: number;
};

export async function getEmailLogSummary(
  now: Date = new Date(),
): Promise<EmailLogSummary> {
  const [failedLast24h, failedTotal, sentTotal] = await Promise.all([
    prisma.notificationLog.count({
      where: failedEmailAttentionWhere(now),
    }),
    prisma.notificationLog.count({ where: { status: "FAILED" } }),
    prisma.notificationLog.count({ where: { status: "SENT" } }),
  ]);
  return { failedLast24h, failedTotal, sentTotal };
}

const DEFAULT_EMAIL_LOG_PAGE_SIZE = 10;

export async function listEmailLogs(
  filters?: EmailLogFilters,
): Promise<EmailLogResult> {
  const nowMs = Date.now();
  const where: Prisma.NotificationLogWhereInput = {};

  if (filters?.status) {
    where.status = filters.status;
  }

  if (filters?.type) {
    where.type = filters.type;
  }

  if (filters?.recipient) {
    where.sentTo = { contains: filters.recipient, mode: "insensitive" };
  }

  const fromDate = parseFilterDate(filters?.fromDate);
  const toDate = parseFilterDate(filters?.toDate);
  if (fromDate || toDate) {
    const sentAt: Record<string, Date> = {};
    if (fromDate) {
      sentAt.gte = fromDate;
    }
    if (toDate) {
      sentAt.lte = endOfUtcDay(utcDayStartOf(toDate));
    }
    where.sentAt = sentAt;
  }

  let page = normalisePage(filters?.page);
  const pageSize = normalisePageSize(
    filters?.pageSize,
    DEFAULT_EMAIL_LOG_PAGE_SIZE,
    1000,
  );
  const findPage = (pageNumber: number) =>
    prisma.notificationLog
      .findMany({
        where,
        take: pageSize,
        skip: (pageNumber - 1) * pageSize,
        orderBy: [{ sentAt: "desc" }, { id: "desc" }],
        select: {
          id: true,
          type: true,
          sentTo: true,
          subject: true,
          status: true,
          errorMessage: true,
          sentAt: true,
          assessmentId: true,
          assessment: {
            select: {
              title: true,
              accessToken: true,
              tokenHash: true,
              tokenExpiresAt: true,
            },
          },
          sentBy: { select: { name: true } },
        },
      })
      .then((logs) =>
        logs.map(({ assessment, ...log }) => {
          const { target } = resolveEmailRetryTarget(
            log.type,
            assessment,
            nowMs,
          );
          return {
            ...log,
            assessmentTitle: assessment?.title ?? null,
            canRetry: canRetryEmailLog(log, target, nowMs),
          };
        }),
      );

  const [initialEntries, totalCount] = await Promise.all([
    findPage(page),
    prisma.notificationLog.count({ where }),
  ]);
  let entries = initialEntries;

  if (entries.length === 0 && totalCount > 0) {
    page = clampPageToTotal(page, pageSize, totalCount);
    entries = await findPage(page);
  }

  return { entries, totalCount, page, pageSize };
}

export async function claimNotificationLogRetry(
  id: string,
): Promise<Date | null> {
  const now = new Date();
  const staleBefore = new Date(
    now.getTime() - NOTIFICATION_RETRY_CLAIM_STALE_MS,
  );
  const claimed = await prisma.notificationLog.updateMany({
    where: {
      id,
      OR: [
        { status: "FAILED" },
        { status: "RETRYING", sentAt: { lt: staleBefore } },
      ],
    },
    data: { status: "RETRYING", sentAt: now },
  });
  return claimed.count > 0 ? now : null;
}

export async function finishNotificationLogRetry(
  id: string,
  claimedAt: Date,
  succeeded: boolean,
): Promise<void> {
  await prisma.notificationLog.updateMany({
    where: { id, status: "RETRYING", sentAt: claimedAt },
    data: succeeded
      ? { status: "SENT", sentAt: new Date(), errorMessage: null }
      : { status: "FAILED" },
  });
}

export function createNotificationLogForMailer(
  data: Prisma.NotificationLogCreateInput,
): Promise<{ id: string }> {
  return prisma.notificationLog.create({ data });
}

export function updateNotificationLogRecord(
  id: string,
  data: Prisma.NotificationLogUpdateInput,
): Promise<unknown> {
  return prisma.notificationLog.update({
    where: { id },
    data,
  });
}

export async function updateClaimedNotificationLogRecord(
  id: string,
  claimedAt: Date,
  data: Prisma.NotificationLogUpdateInput,
): Promise<number> {
  const updated = await prisma.notificationLog.updateMany({
    where: {
      id,
      status: "RETRYING",
      sentAt: claimedAt,
    },
    data,
  });
  return updated.count;
}

export async function upsertEscalationNotificationDedupe(params: {
  assessmentId: string;
  sentTo: string;
  status: string;
  sentAt: Date;
}): Promise<void> {
  await prisma.notificationDedupe.upsert({
    where: {
      assessmentId_type_sentTo_dedupeKey: {
        assessmentId: params.assessmentId,
        type: "ESCALATION",
        sentTo: params.sentTo,
        dedupeKey: "",
      },
    },
    update: { status: params.status, sentAt: params.sentAt },
    create: {
      assessmentId: params.assessmentId,
      type: "ESCALATION",
      sentTo: params.sentTo,
      subject: null,
      dedupeKey: "",
      status: params.status,
      sentAt: params.sentAt,
    },
  });
}

export async function markClarificationNotificationDedupeSent(params: {
  assessmentId: string;
  sentTo: string;
  dedupeKey: string | null;
}): Promise<void> {
  let cycleKey = params.dedupeKey;
  if (!cycleKey) {
    const latest = await prisma.notificationDedupe.findFirst({
      where: {
        assessmentId: params.assessmentId,
        type: "CLARIFICATION",
        sentTo: params.sentTo,
        status: { in: ["FAILED", "PENDING"] },
      },
      orderBy: { sentAt: "desc" },
      select: { dedupeKey: true },
    });
    cycleKey = latest?.dedupeKey ?? null;
  }
  if (!cycleKey) {
    return;
  }
  await prisma.notificationDedupe.updateMany({
    where: {
      assessmentId: params.assessmentId,
      type: "CLARIFICATION",
      sentTo: params.sentTo,
      dedupeKey: cycleKey,
      status: { in: ["FAILED", "PENDING"] },
    },
    data: { status: "SENT", sentAt: new Date() },
  });
}

export async function updateNotificationLogDedupeKey(
  id: string,
  dedupeKey: string,
): Promise<void> {
  await prisma.notificationLog.updateMany({
    where: { id },
    data: { dedupeKey },
  });
}

export function listDeliveredBoardPackRecipientsSince(sentAt: Date) {
  return prisma.notificationLog.findMany({
    where: {
      type: "BOARD_PACK",
      status: "SENT",
      sentAt: { gte: sentAt },
    },
    select: { sentTo: true },
  });
}

export function getEmailLogById(id: string) {
  return prisma.notificationLog
    .findUnique({
      where: { id },
      select: {
        id: true,
        type: true,
        sentTo: true,
        subject: true,
        status: true,
        errorMessage: true,
        dedupeKey: true,
        sentAt: true,
        assessmentId: true,
        assessment: { select: { title: true } },
        sentBy: { select: { name: true } },
      },
    })
    .then((log) =>
      log
        ? (({ assessment, ...rest }) => ({
            ...rest,
            assessmentTitle: assessment?.title ?? null,
          }))(log)
        : null,
    );
}
