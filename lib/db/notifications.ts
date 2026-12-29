import { cache } from "react";

import { Prisma } from "../../prisma/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { parseFilterDate } from "@/lib/filter-values";
import { endOfUtcDay, utcDayStartOf } from "@/lib/calendar-dates";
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

export const getNotificationCounts = cache(
  async (): Promise<NotificationCounts> => {
    const now = new Date();
    const twentyFourHoursAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);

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
        where: {
          status: "FAILED",
          sentAt: { gte: twentyFourHoursAgo },
        },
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

const DEFAULT_EMAIL_LOG_PAGE_SIZE = 10;

export async function listEmailLogs(
  filters?: EmailLogFilters,
): Promise<EmailLogResult> {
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
          assessment: { select: { title: true } },
          sentBy: { select: { name: true } },
        },
      })
      .then((logs) =>
        logs.map(({ assessment, ...log }) => ({
          ...log,
          assessmentTitle: assessment?.title ?? null,
        })),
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
