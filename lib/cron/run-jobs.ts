import {
  Prisma,
  type WebhookEvent,
} from "../../prisma/generated/prisma/client";
import { sendBoardPackEmail, sendEmail } from "@/lib/email/mailer";
import { env } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import {
  createAssessment,
  deleteAssessment,
  sendAssessment,
} from "@/lib/db/assessments";
import {
  addUtcDays,
  addUtcMonthsClamped,
  defaultDueDateInput,
  endOfUtcDay,
  utcDayStartOf,
} from "@/lib/calendar-dates";
import { listCertificationsExpiringOn } from "@/lib/db/certifications";
import { isBoardPackDue, parseEmailList } from "@/lib/report-schedule";
import {
  getAppearanceSettings,
  getAssessmentSettings,
  getBoardPackLastSentOn,
  getBoardPackSettings,
  getEmailSettings,
  getOrganizationSettings,
  getAuditRetention,
  getEmailLogRetention,
  getUpdateSettings,
  setBoardPackLastSentOn,
} from "@/lib/settings";
import { storage } from "@/lib/storage";
import {
  isManagedStorageKey,
  MANAGED_STORAGE_PREFIX,
} from "@/lib/storage/keys";
import { decryptAccessToken } from "@/lib/tokens";
import { findOrphanFileKeys } from "@/lib/storage/orphan-sweep";
import { runUpdateCheck, UPDATE_CHECK_INTERVAL_MS } from "@/lib/updates";
import { dispatchWebhook } from "@/lib/webhooks";

export type ScheduledJobsResult = {
  reminders: number;
  escalations: number;
  recurrences: number;
  expiryNotices: number;
  boardPacks?: number;
  pruned?: number;
  prunedEmails?: number;
  prunedFiles?: number;
  prunedFileKeys?: string[];
  updateChecked?: boolean;
};

type NotificationDedupeKey = {
  assessmentId?: string;
  type: string;
  sentTo?: string;
  subject?: string;
  dedupeKey?: string;
  status?: string;
};

function notificationKeyOf(key: NotificationDedupeKey): string {
  return JSON.stringify([
    key.assessmentId ?? null,
    key.type,
    key.sentTo ?? null,
    key.subject ?? null,
    key.dedupeKey ?? null,
    key.status ?? null,
  ]);
}

async function runIsolatedJob(
  label: string,
  job: () => Promise<void>,
): Promise<void> {
  try {
    await job();
  } catch (error) {
    console.error(
      `[cron] ${label} job failed:`,
      error instanceof Error ? error.message : String(error),
    );
  }
}

async function claimWebhookTrigger(
  event: WebhookEvent,
  entityId: string,
  windowKey: string,
  createdAt: Date,
): Promise<boolean> {
  try {
    await prisma.webhookTrigger.create({
      data: { event, entityId, windowKey, createdAt },
    });
    return true;
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return false;
    }
    console.error(
      `[cron] failed to record ${event} webhook trigger for ${entityId}:`,
      error instanceof Error ? error.message : String(error),
    );
    return false;
  }
}

function dispatchWebhookSafely(
  event: WebhookEvent,
  payload: Record<string, unknown>,
): void {
  void dispatchWebhook(event, payload).catch((error: unknown) => {
    console.error(
      `Failed to dispatch ${event} webhook:`,
      error instanceof Error ? error.message : String(error),
    );
  });
}

// Base identity of a dedupe key: everything except the subject. Subject is
// matched separately only when a caller supplies one; reminder and expiry
// window keys use dedupeKey so the stored email subject stays readable.
function dedupeBaseKeyOf(key: NotificationDedupeKey): string {
  return JSON.stringify([
    key.assessmentId ?? null,
    key.type,
    key.sentTo ?? null,
    key.dedupeKey ?? null,
  ]);
}

// One batched lookup replaces a per-item findFirst across the reminder,
// escalation, and expiry loops.
//
// A key counts as "already sent" when its base fields match a stored row AND:
//   - the key carries no subject (reminders, escalations, expiry windows) ->
//     any stored subject matches, or
//   - the key carries a subject -> only that exact subject matches.
// Windowed reminders and expiry notices distinguish windows via dedupeKey.
// Both sides must be normalised through this same rule; comparing raw
// serialisations silently fails whenever one side omits subject and the
// other stores a real email subject line.
export async function findSentNotificationKeys(
  keys: NotificationDedupeKey[],
): Promise<Set<string>> {
  if (keys.length === 0) return new Set();
  const dedupeKeys = keys.filter(
    (key): key is NotificationDedupeKey & { assessmentId: string } =>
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

  const storedByBaseKey = new Map<
    string,
    { statuses: Set<string>; subjects: Set<string> }
  >();
  for (const row of [...rows, ...dedupeRows]) {
    const baseKey = dedupeBaseKeyOf({
      assessmentId: row.assessmentId ?? undefined,
      type: row.type,
      sentTo: row.sentTo,
      dedupeKey: row.dedupeKey || undefined,
    });
    let entry = storedByBaseKey.get(baseKey);
    if (!entry) {
      entry = { statuses: new Set(), subjects: new Set() };
      storedByBaseKey.set(baseKey, entry);
    }
    if (row.status !== null) entry.statuses.add(row.status);
    if (row.subject !== null) entry.subjects.add(row.subject);
  }

  const sentKeys = new Set<string>();
  for (const key of keys) {
    const stored = storedByBaseKey.get(dedupeBaseKeyOf(key));
    if (!stored) continue;
    const statusMatches =
      key.status === undefined || stored.statuses.has(key.status);
    const subjectMatches =
      key.subject === undefined || stored.subjects.has(key.subject);
    if (statusMatches && subjectMatches) {
      sentKeys.add(notificationKeyOf(key));
    }
  }
  return sentKeys;
}

export function retentionCutoff(now: Date, retentionDays: number): Date {
  return addUtcDays(now, -retentionDays);
}

export async function pruneNotificationLogsBefore(
  cutoff: Date,
): Promise<number> {
  const { count } = await prisma.notificationLog.deleteMany({
    where: { sentAt: { lt: cutoff } },
  });
  return count;
}

const WEBHOOK_TRIGGER_RETENTION_DAYS = 90;

export async function pruneWebhookTriggersBefore(
  cutoff: Date,
): Promise<number> {
  const activeAssessments = await prisma.assessment.findMany({
    where: { status: { in: ["SENT", "IN_PROGRESS"] } },
    select: { id: true },
  });
  const activeAssessmentIds = activeAssessments.map(
    (assessment) => assessment.id,
  );
  const { count } = await prisma.webhookTrigger.deleteMany({
    where: {
      createdAt: { lt: cutoff },
      OR: [
        { event: { not: "ASSESSMENT_OVERDUE" } },
        ...(activeAssessmentIds.length > 0
          ? [{ entityId: { notIn: activeAssessmentIds } }]
          : []),
      ],
    },
  });
  return count;
}

export { addUtcDays, endOfUtcDay, utcDayStartOf };

// Scheduled jobs treat calendar-day fields (dueDate, expiresDate,
// contractRenewalDate) as UTC calendar days - they are entered as YYYY-MM-DD
// and stored as UTC-midnight instants. Building the reminder/escalation/
// expiry windows in server-local time shifted every window a day for
// deployments west of UTC. All window math below therefore runs on UTC.

export async function runBoardPackJob(
  now: Date,
  options: { smtpConfigured?: boolean } = {},
): Promise<number | null> {
  try {
    const [boardPackSettings, boardPackLastSentOn] = await Promise.all([
      getBoardPackSettings(),
      getBoardPackLastSentOn(),
    ]);
    if (!isBoardPackDue(boardPackSettings, now, boardPackLastSentOn)) {
      return null;
    }
    const recipients = parseEmailList(boardPackSettings.recipients);
    if (recipients.length === 0) return null;
    const smtpConfigured =
      options.smtpConfigured ?? Boolean((await getEmailSettings()).smtpHost);
    if (!smtpConfigured) return null;
    const dateLabel = now.toISOString().slice(0, 10);
    const deliveredToday = await prisma.notificationLog.findMany({
      where: {
        type: "BOARD_PACK",
        status: "SENT",
        sentAt: { gte: utcDayStartOf(now) },
      },
      select: { sentTo: true },
    });
    const deliveredRecipients = new Set(
      deliveredToday.map((entry) => entry.sentTo.toLowerCase()),
    );
    const pendingRecipients = recipients.filter(
      (recipient) => !deliveredRecipients.has(recipient.toLowerCase()),
    );
    if (pendingRecipients.length === 0) {
      await setBoardPackLastSentOn(dateLabel);
      return 0;
    }
    const organization = await getOrganizationSettings();
    const { generatePortfolioPdfForLocale } =
      await import("@/lib/portfolio-report");
    const pdfBuffer = await generatePortfolioPdfForLocale(
      organization.defaultLocale,
      { includeAssessmentData: true, includeFailedEmails: false },
    );
    let sentCount = 0;
    for (const recipient of pendingRecipients) {
      const sent = await sendBoardPackEmail(recipient, pdfBuffer, {
        filename: `portfolio-board-pack-${dateLabel}.pdf`,
        date: dateLabel,
      });
      if (sent.ok) sentCount++;
    }
    if (sentCount === pendingRecipients.length) {
      await setBoardPackLastSentOn(dateLabel);
    }
    return sentCount;
  } catch (error) {
    console.error(
      "[cron] board pack job failed:",
      error instanceof Error ? error.message : String(error),
    );
    return null;
  }
}

export async function runRecurringAssessments(options: {
  now: Date;
  defaultDueInDays: number;
  appUrl: string;
  smtpConfigured: boolean;
}): Promise<number> {
  const { now, defaultDueInDays, appUrl, smtpConfigured } = options;
  const recurring = await prisma.assessment.findMany({
    where: {
      recurrence: { not: "NONE" },
      nextRunAt: { lte: now },
      status: { not: "DRAFT" },
      templateId: { not: null },
    },
  });
  const dueDate = defaultDueDateInput(now, defaultDueInDays);
  let recurrenceCount = 0;

  for (const recurringAssessment of recurring) {
    const previousNextRunAt = recurringAssessment.nextRunAt;
    if (!previousNextRunAt) {
      continue;
    }
    const claimed = await prisma.assessment.updateMany({
      where: {
        id: recurringAssessment.id,
        nextRunAt: { lte: now },
      },
      data: { nextRunAt: null },
    });
    if (claimed.count === 0) {
      continue;
    }

    let recurrenceMonths = 0;
    if (recurringAssessment.recurrence === "QUARTERLY") {
      recurrenceMonths = 3;
    } else if (recurringAssessment.recurrence === "ANNUAL") {
      recurrenceMonths = 12;
    }
    const nextRunAt = addUtcMonthsClamped(now, recurrenceMonths);
    let newAssessmentId: string | null = null;
    let accessToken = "";

    try {
      const newAssessment = await createAssessment(
        recurringAssessment.vendorId,
        {
          title: recurringAssessment.title,
          templateId: recurringAssessment.templateId!,
          dueDate,
          reviewerId: recurringAssessment.reviewerId ?? "",
        },
      );
      newAssessmentId = newAssessment.id;
      await prisma.assessment.update({
        where: { id: newAssessment.id },
        data: {
          recurrence: recurringAssessment.recurrence,
          nextRunAt,
        },
      });
      ({ accessToken } = await sendAssessment(newAssessment.id));
    } catch (error: unknown) {
      console.error(
        "Cron: recurring assessment creation failed:",
        recurringAssessment.id,
        error instanceof Error ? error.message : String(error),
      );
      let shouldRestoreSchedule = newAssessmentId === null;
      if (newAssessmentId !== null) {
        try {
          await deleteAssessment(newAssessmentId);
          shouldRestoreSchedule = true;
        } catch (cleanupError: unknown) {
          console.error(
            "Cron: failed to delete incomplete recurring assessment:",
            newAssessmentId,
            cleanupError instanceof Error
              ? cleanupError.message
              : String(cleanupError),
          );
        }
      }
      if (shouldRestoreSchedule) {
        await prisma.assessment
          .updateMany({
            where: { id: recurringAssessment.id, nextRunAt: null },
            data: { nextRunAt: previousNextRunAt },
          })
          .catch((restoreError: unknown) => {
            console.error(
              "Cron: failed to restore recurring assessment schedule:",
              recurringAssessment.id,
              restoreError instanceof Error
                ? restoreError.message
                : String(restoreError),
            );
          });
      }
      continue;
    }

    recurrenceCount++;

    if (smtpConfigured) {
      const vendor = await prisma.vendor.findUnique({
        where: { id: recurringAssessment.vendorId },
        select: { name: true, contactEmail: true },
      });
      if (vendor?.contactEmail) {
        const portalUrl = `${appUrl}/portal/${accessToken}`;
        await sendEmail(
          vendor.contactEmail,
          "invite",
          {
            vendorName: vendor.name,
            assessmentTitle: recurringAssessment.title,
            portalUrl,
            dueDate,
          },
          { assessmentId: newAssessmentId ?? undefined },
        );
      }
    }
  }

  return recurrenceCount;
}

// Runs every scheduled job once: reminders, escalations, expiry notices,
// recurring assessments, log pruning, and the orphaned-file sweep.
// Jobs are idempotent (notification dedupe keys), so calling this more
// often than needed never double-sends.
export async function runScheduledJobs(
  clockNow: Date = new Date(),
): Promise<ScheduledJobsResult> {
  const [emailSettings, assessmentSettings] = await Promise.all([
    getEmailSettings(),
    getAssessmentSettings(),
  ]);

  const smtpConfigured = Boolean(emailSettings.smtpHost);
  const appUrl = env.APP_URL;
  const now = clockNow;
  const today = utcDayStartOf(now);

  const result: ScheduledJobsResult = {
    reminders: 0,
    escalations: 0,
    recurrences: 0,
    expiryNotices: 0,
  };

  const EXPIRY_OFFSET_DAYS = [30, 7];
  const escalationDays = assessmentSettings.escalationAfterDays ?? 3;
  const overdueSince = addUtcDays(today, -escalationDays);

  await runIsolatedJob("assessment overdue webhooks", async () => {
    const overdue = await prisma.assessment.findMany({
      where: {
        status: { in: ["SENT", "IN_PROGRESS"] },
        dueDate: { lte: overdueSince },
      },
      include: { vendor: { select: { name: true } } },
    });
    for (const assessment of overdue) {
      const windowKey = assessment.dueDate
        ? assessment.dueDate.toISOString().slice(0, 10)
        : "";
      if (
        !(await claimWebhookTrigger(
          "ASSESSMENT_OVERDUE",
          assessment.id,
          windowKey,
          now,
        ))
      ) {
        continue;
      }
      dispatchWebhookSafely("ASSESSMENT_OVERDUE", {
        assessmentId: assessment.id,
        assessmentTitle: assessment.title,
        vendorName: assessment.vendor.name,
        dueDate: assessment.dueDate ? assessment.dueDate.toISOString() : null,
      });
    }
  });

  if (smtpConfigured) {
    await runIsolatedJob("reminders", async () => {
      const offsets = assessmentSettings.reminderOffsetDays ?? [7, 1];
      for (const offsetDays of offsets) {
        const targetDay = addUtcDays(today, offsetDays);

        const dueAssessments = await prisma.assessment.findMany({
          where: {
            status: { in: ["SENT", "IN_PROGRESS"] },
            dueDate: {
              gte: targetDay,
              lte: endOfUtcDay(targetDay),
            },
          },
          include: { vendor: { select: { name: true, contactEmail: true } } },
        });

        const offsetTag = `${offsetDays}d`;
        const reminderKeys = dueAssessments.map((dueAssessment) => ({
          assessmentId: dueAssessment.id,
          type: "REMINDER",
          sentTo: dueAssessment.vendor.contactEmail,
          dedupeKey: offsetTag,
          status: "SENT",
        }));
        const sentReminderKeys = await findSentNotificationKeys(reminderKeys);

        for (const [index, dueAssessment] of dueAssessments.entries()) {
          if (sentReminderKeys.has(notificationKeyOf(reminderKeys[index]!))) {
            continue;
          }

          const portalToken = decryptAccessToken(dueAssessment.accessToken);
          if (!portalToken) {
            console.warn(
              `[cron] skipping reminder for assessment ${dueAssessment.id}: the portal link could not be decrypted; regenerate the portal link.`,
            );
            continue;
          }
          const portalUrl = `${appUrl}/portal/${portalToken}`;
          const sent = await sendEmail(
            dueAssessment.vendor.contactEmail,
            "reminder",
            {
              vendorName: dueAssessment.vendor.name,
              assessmentTitle: dueAssessment.title,
              portalUrl,
              dueDate: dueAssessment.dueDate
                ? dueAssessment.dueDate.toISOString().slice(0, 10)
                : "",
            },
            { assessmentId: dueAssessment.id },
          );
          if (sent.notificationLogId) {
            await prisma.notificationLog
              .update({
                where: { id: sent.notificationLogId },
                data: { dedupeKey: offsetTag },
              })
              .catch((updateError: unknown) => {
                console.warn(
                  "Cron: failed to tag notification log (reminder):",
                  updateError instanceof Error
                    ? updateError.message
                    : String(updateError),
                );
              });
          }
          if (!sent.ok) {
            continue;
          }
          result.reminders++;
        }
      }
    });

    await runIsolatedJob("escalations", async () => {
      const overdue = await prisma.assessment.findMany({
        where: {
          status: { in: ["SENT", "IN_PROGRESS"] },
          dueDate: { lte: overdueSince },
        },
        include: {
          vendor: { select: { name: true, contactEmail: true } },
          reviewer: { select: { email: true, name: true } },
        },
      });

      const escalatable = overdue.flatMap((overdueAssessment) =>
        overdueAssessment.reviewer?.email
          ? [
              {
                assessment: overdueAssessment,
                reviewer: overdueAssessment.reviewer,
              },
            ]
          : [],
      );
      const escalationKeys = escalatable.map(({ assessment, reviewer }) => ({
        assessmentId: assessment.id,
        type: "ESCALATION",
        sentTo: reviewer.email,
        status: "SENT",
      }));
      const sentEscalationKeys = await findSentNotificationKeys(escalationKeys);

      for (const [index, { assessment, reviewer }] of escalatable.entries()) {
        if (sentEscalationKeys.has(notificationKeyOf(escalationKeys[index]!))) {
          continue;
        }

        const sent = await sendEmail(
          reviewer.email,
          "escalation",
          {
            reviewerName: reviewer.name ?? "Reviewer",
            vendorName: assessment.vendor.name,
            assessmentTitle: assessment.title,
            assessmentUrl: `${appUrl}/assessments/${assessment.id}`,
          },
          { assessmentId: assessment.id },
        );
        await prisma.notificationDedupe.upsert({
          where: {
            assessmentId_type_sentTo_dedupeKey: {
              assessmentId: assessment.id,
              type: "ESCALATION",
              sentTo: reviewer.email,
              dedupeKey: "",
            },
          },
          update: {
            status: sent.ok ? "SENT" : "FAILED",
            sentAt: now,
          },
          create: {
            assessmentId: assessment.id,
            type: "ESCALATION",
            sentTo: reviewer.email,
            subject: null,
            dedupeKey: "",
            status: sent.ok ? "SENT" : "FAILED",
            sentAt: now,
          },
        });
        if (!sent.ok) {
          continue;
        }
        result.escalations++;
      }
    });
  }

  await runIsolatedJob("expiry notices", async () => {
    for (const offsetDays of EXPIRY_OFFSET_DAYS) {
      const dayStart = addUtcDays(today, offsetDays);
      const dayEnd = endOfUtcDay(dayStart);

      const expiringCerts = await listCertificationsExpiringOn(
        dayStart,
        dayEnd,
      );

      for (const cert of expiringCerts) {
        const windowKey = `${cert.expiresDate
          .toISOString()
          .slice(0, 10)}:${offsetDays}d`;
        if (
          !(await claimWebhookTrigger(
            "CERTIFICATION_EXPIRING",
            cert.id,
            windowKey,
            now,
          ))
        ) {
          continue;
        }
        dispatchWebhookSafely("CERTIFICATION_EXPIRING", {
          vendorId: cert.vendorId,
          vendorName: cert.vendorName,
          certificationName: cert.name,
          expiresDate: cert.expiresDate.toISOString(),
        });
      }

      if (!smtpConfigured) {
        continue;
      }

      const certCandidates = expiringCerts.filter((cert) => cert.ownerEmail);
      const certKeys = certCandidates.map((cert) => {
        const dedupeKey = `cert:${cert.id}:${cert.expiresDate.toISOString().slice(0, 10)}:${offsetDays}d`;
        return {
          type: "EXPIRY",
          sentTo: cert.ownerEmail!,
          dedupeKey,
        };
      });
      const sentCertKeys = await findSentNotificationKeys(certKeys);

      for (const [index, cert] of certCandidates.entries()) {
        const dedupeKey = certKeys[index]!.dedupeKey;
        if (sentCertKeys.has(notificationKeyOf(certKeys[index]!))) {
          continue;
        }
        const sent = await sendEmail(cert.ownerEmail!, "expiry", {
          vendorName: cert.vendorName,
          itemName: cert.name,
          expiresDate: cert.expiresDate.toISOString().slice(0, 10),
          vendorUrl: `${appUrl}/vendors/${cert.vendorId}`,
        });
        if (sent.ok) {
          await prisma.notificationLog
            .update({
              where: { id: sent.notificationLogId },
              data: { dedupeKey },
            })
            .catch((updateError: unknown) => {
              console.warn(
                "Cron: failed to tag notification log (cert expiry):",
                updateError instanceof Error
                  ? updateError.message
                  : String(updateError),
              );
            });
          result.expiryNotices++;
        }
      }

      const expiringContracts = await prisma.vendor.findMany({
        where: { contractRenewalDate: { gte: dayStart, lte: dayEnd } },
        select: {
          id: true,
          name: true,
          contractRenewalDate: true,
          owner: { select: { email: true } },
        },
      });
      const contractCandidates = expiringContracts.flatMap((vendor) =>
        vendor.owner?.email && vendor.contractRenewalDate
          ? [
              {
                vendor,
                ownerEmail: vendor.owner.email,
                renewalDate: vendor.contractRenewalDate,
              },
            ]
          : [],
      );
      const contractKeys = contractCandidates.map(
        ({ vendor, ownerEmail, renewalDate }) => {
          const dedupeKey = `contract:${vendor.id}:${renewalDate
            .toISOString()
            .slice(0, 10)}:${offsetDays}d`;
          return {
            type: "EXPIRY",
            sentTo: ownerEmail,
            dedupeKey,
          };
        },
      );
      const sentContractKeys = await findSentNotificationKeys(contractKeys);

      for (const [
        index,
        { vendor, ownerEmail, renewalDate },
      ] of contractCandidates.entries()) {
        const dedupeKey = contractKeys[index]!.dedupeKey;
        if (sentContractKeys.has(notificationKeyOf(contractKeys[index]!))) {
          continue;
        }
        const sent = await sendEmail(ownerEmail, "expiry", {
          vendorName: vendor.name,
          itemName: "Contract renewal",
          expiresDate: renewalDate.toISOString().slice(0, 10),
          vendorUrl: `${appUrl}/vendors/${vendor.id}`,
        });
        if (sent.ok) {
          await prisma.notificationLog
            .update({
              where: { id: sent.notificationLogId },
              data: { dedupeKey },
            })
            .catch((updateError: unknown) => {
              console.warn(
                "Cron: failed to tag notification log (contract expiry):",
                updateError instanceof Error
                  ? updateError.message
                  : String(updateError),
              );
            });
          result.expiryNotices++;
        }
      }
    }
  });

  await runIsolatedJob("board pack", async () => {
    const boardPackSent = await runBoardPackJob(now, { smtpConfigured });
    if (boardPackSent !== null) {
      result.boardPacks = boardPackSent;
    }
  });

  await runIsolatedJob("recurring assessments", async () => {
    result.recurrences += await runRecurringAssessments({
      now,
      defaultDueInDays: assessmentSettings.defaultDueInDays,
      appUrl,
      smtpConfigured,
    });
  });

  await runIsolatedJob("audit log pruning", async () => {
    const retentionDays = await getAuditRetention();
    if (retentionDays > 0) {
      const cutoff = retentionCutoff(now, retentionDays);
      const { count } = await prisma.auditLog.deleteMany({
        where: { createdAt: { lt: cutoff } },
      });
      if (count > 0) {
        result.pruned = count;
      }
    }
  });

  await runIsolatedJob("email log pruning", async () => {
    const emailLogRetentionDays = await getEmailLogRetention();
    if (emailLogRetentionDays > 0) {
      const emailCutoff = retentionCutoff(now, emailLogRetentionDays);
      const count = await pruneNotificationLogsBefore(emailCutoff);
      if (count > 0) {
        result.prunedEmails = count;
      }
    }
  });

  await runIsolatedJob("webhook trigger pruning", async () => {
    const webhookTriggerCutoff = retentionCutoff(
      now,
      WEBHOOK_TRIGGER_RETENTION_DAYS,
    );
    await pruneWebhookTriggersBefore(webhookTriggerCutoff);
  });

  await runIsolatedJob("orphan file sweep", async () => {
    const [
      storedFiles,
      evidenceRows,
      attachmentRows,
      appearance,
      badgeImageKeys,
      subprocessorLogoKeys,
    ] = await Promise.all([
      storage.list(MANAGED_STORAGE_PREFIX),
      prisma.evidence.findMany({ select: { storageKey: true } }),
      prisma.attachment.findMany({ select: { storageKey: true } }),
      getAppearanceSettings(),
      prisma.trustCenterBadge.findMany({
        where: { imageKey: { not: "" } },
        select: { imageKey: true },
      }),
      prisma.trustCenterSubprocessor.findMany({
        where: { logoKey: { not: "" } },
        select: { logoKey: true },
      }),
    ]);
    const referencedKeys = new Set([
      ...evidenceRows.map((row) => row.storageKey),
      ...attachmentRows.map((row) => row.storageKey),
      ...badgeImageKeys.map((row) => row.imageKey),
      ...subprocessorLogoKeys.map((row) => row.logoKey),
    ]);
    if (appearance.logoKey) {
      referencedKeys.add(appearance.logoKey);
    }
    const orphanKeys = findOrphanFileKeys({
      storedFiles: storedFiles.filter((file) => isManagedStorageKey(file.key)),
      referencedKeys,
      now,
    });
    const deletedFileKeys: string[] = [];
    for (const key of orphanKeys) {
      try {
        await storage.delete(key);
        deletedFileKeys.push(key);
      } catch {
        // Best-effort; will be retried on the next run.
      }
    }
    if (deletedFileKeys.length > 0) {
      result.prunedFiles = deletedFileKeys.length;
      result.prunedFileKeys = deletedFileKeys;
      console.log(
        `[cron] orphan sweep removed ${deletedFileKeys.length} file(s): ${deletedFileKeys.join(", ")}`,
      );
    }
  });

  await runIsolatedJob("update check", async () => {
    const updateSettings = await getUpdateSettings();
    const lastUpdateCheck = updateSettings.checkedAt
      ? Date.parse(updateSettings.checkedAt)
      : 0;
    if (
      updateSettings.enabled &&
      (!Number.isFinite(lastUpdateCheck) ||
        now.getTime() - lastUpdateCheck >= UPDATE_CHECK_INTERVAL_MS)
    ) {
      await runUpdateCheck();
      result.updateChecked = true;
    }
  });

  await prisma.appSetting.upsert({
    where: { key: "cron.lastRun" },
    update: { value: now.toISOString() },
    create: { key: "cron.lastRun", value: now.toISOString(), category: "cron" },
  });

  return result;
}
