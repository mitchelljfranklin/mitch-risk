import { type WebhookEvent } from "../../prisma/generated/prisma/client";
import { sendBoardPackEmail, sendEmail } from "@/lib/email/mailer";
import { env } from "@/lib/env";
import { createRecurringAssessmentInstance } from "@/lib/db/assessments";
import {
  listDeliveredBoardPackRecipientsSince,
  upsertEscalationNotificationDedupe,
} from "@/lib/db/notifications";
import {
  createWebhookTriggerRecord,
  deleteAuditLogsBefore,
  deleteNotificationLogsBefore,
  deleteWebhookTriggersBefore,
  findNotificationDedupeSourceRows,
  listActiveAssessmentIds,
  listDueAssessmentsForReminders,
  listExpiringContracts,
  listOrphanSweepReferences,
  listOverdueAssessmentsForEscalations,
  listOverdueAssessmentsForWebhooks,
  listRecurringAssessmentsForRun,
  persistSchedulerRunSummary,
} from "@/lib/db/scheduler-jobs";
import { getVendorContactDetails } from "@/lib/db/vendors";
import { isPrismaUniqueConstraintError } from "@/lib/prisma-errors";
import {
  addUtcDays,
  addUtcMonthsClamped,
  defaultDueDateInput,
  endOfUtcDay,
  utcDayStartOf,
} from "@/lib/calendar-dates";
import { listCertificationsExpiringOn } from "@/lib/db/certifications";
import { retryPendingScoringRescore } from "@/lib/scoring-recovery";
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
import { type SchedulerJobFailure } from "@/lib/scheduler-status";

export type ScheduledJobsResult = {
  reminders: number;
  escalations: number;
  recurrences: number;
  expiryNotices: number;
  boardPacks?: number;
  rescoredAssessments?: number;
  pruned?: number;
  prunedEmails?: number;
  prunedFiles?: number;
  prunedFileKeys?: string[];
  updateChecked?: boolean;
  failures?: SchedulerJobFailure[];
};

export type RunScheduledJobsOptions = {
  shouldContinue?: () => boolean;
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

const MAX_JOB_FAILURE_MESSAGE_LENGTH = 500;

async function runIsolatedJob(
  label: string,
  job: () => Promise<void>,
): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    await job();
    return { ok: true };
  } catch (error) {
    const rawMessage = error instanceof Error ? error.message : String(error);
    const message =
      rawMessage.length > MAX_JOB_FAILURE_MESSAGE_LENGTH
        ? `${rawMessage.slice(0, MAX_JOB_FAILURE_MESSAGE_LENGTH)}...`
        : rawMessage;
    console.error(`[cron] ${label} job failed:`, message);
    return { ok: false, message };
  }
}

async function claimWebhookTrigger(
  event: WebhookEvent,
  entityId: string,
  windowKey: string,
  createdAt: Date,
): Promise<boolean> {
  try {
    await createWebhookTriggerRecord({
      event,
      entityId,
      windowKey,
      createdAt,
    });
    return true;
  } catch (error) {
    if (isPrismaUniqueConstraintError(error)) {
      return false;
    }
    console.error(
      `[cron] failed to record ${event} webhook trigger for ${entityId}:`,
      error instanceof Error ? error.message : String(error),
    );
    return false;
  }
}

async function dispatchWebhookSafely(
  event: WebhookEvent,
  payload: Record<string, unknown>,
): Promise<string | null> {
  try {
    const result = await dispatchWebhook(event, payload);
    if (!result || result.failed === 0) {
      return null;
    }
    const firstError = result.firstError ?? "webhook delivery failed";
    return result.failed === 1
      ? firstError
      : `${result.failed} webhook deliveries failed: ${firstError}`;
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Failed to dispatch ${event} webhook:`, message);
    return message;
  }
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
  const rows = await findNotificationDedupeSourceRows(keys);

  const storedByBaseKey = new Map<
    string,
    { statuses: Set<string>; subjects: Set<string> }
  >();
  for (const row of rows) {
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
  return deleteNotificationLogsBefore(cutoff);
}

const WEBHOOK_TRIGGER_RETENTION_DAYS = 90;

export async function pruneWebhookTriggersBefore(
  cutoff: Date,
  shouldContinue?: () => boolean,
): Promise<number> {
  const activeAssessments = await listActiveAssessmentIds();
  if (shouldContinue && !shouldContinue()) return 0;
  const activeAssessmentIds = activeAssessments.map(
    (assessment) => assessment.id,
  );
  return deleteWebhookTriggersBefore(cutoff, activeAssessmentIds);
}

export { addUtcDays, endOfUtcDay, utcDayStartOf };

// Scheduled jobs treat calendar-day fields (dueDate, expiresDate,
// contractRenewalDate) as UTC calendar days - they are entered as YYYY-MM-DD
// and stored as UTC-midnight instants. Building the reminder/escalation/
// expiry windows in server-local time shifted every window a day for
// deployments west of UTC. All window math below therefore runs on UTC.

export async function runBoardPackJob(
  now: Date,
  options: {
    smtpConfigured?: boolean;
    shouldContinue?: () => boolean;
  } = {},
): Promise<number | null> {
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
  const deliveredToday = await listDeliveredBoardPackRecipientsSince(
    utcDayStartOf(now),
  );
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
  let failedCount = 0;
  for (const recipient of pendingRecipients) {
    if (options.shouldContinue && !options.shouldContinue()) {
      return sentCount;
    }
    const sent = await sendBoardPackEmail(recipient, pdfBuffer, {
      filename: `portfolio-board-pack-${dateLabel}.pdf`,
      date: dateLabel,
    });
    if (sent.ok) {
      sentCount++;
    } else {
      failedCount++;
    }
  }
  if (sentCount === pendingRecipients.length) {
    await setBoardPackLastSentOn(dateLabel);
  }
  if (failedCount > 0) {
    throw new Error(`${failedCount} board pack email(s) failed to send`);
  }
  return sentCount;
}

export async function runRecurringAssessments(options: {
  now: Date;
  defaultDueInDays: number;
  appUrl: string;
  smtpConfigured: boolean;
  shouldContinue?: () => boolean;
  onFailure?: (message: string) => void;
}): Promise<number> {
  const {
    now,
    defaultDueInDays,
    appUrl,
    smtpConfigured,
    shouldContinue,
    onFailure,
  } = options;
  const recurring = await listRecurringAssessmentsForRun(now);
  const dueDate = defaultDueDateInput(now, defaultDueInDays);
  let recurrenceCount = 0;

  for (const recurringAssessment of recurring) {
    if (shouldContinue && !shouldContinue()) {
      break;
    }
    if (!recurringAssessment.nextRunAt) {
      continue;
    }
    let recurrenceMonths = 0;
    if (recurringAssessment.recurrence === "QUARTERLY") {
      recurrenceMonths = 3;
    } else if (recurringAssessment.recurrence === "ANNUAL") {
      recurrenceMonths = 12;
    }
    const nextRunAt = addUtcMonthsClamped(now, recurrenceMonths);
    let instance: Awaited<ReturnType<typeof createRecurringAssessmentInstance>>;
    try {
      instance = await createRecurringAssessmentInstance({
        sourceAssessmentId: recurringAssessment.id,
        now,
        dueDate,
        nextRunAt,
      });
    } catch (error: unknown) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      console.error(
        "Cron: recurring assessment creation failed:",
        recurringAssessment.id,
        errorMessage,
      );
      onFailure?.(
        `creation failed for ${recurringAssessment.id}: ${errorMessage}`,
      );
      continue;
    }
    if (!instance) {
      continue;
    }

    recurrenceCount++;

    if (smtpConfigured) {
      const vendor = await getVendorContactDetails(
        recurringAssessment.vendorId,
      );
      if (vendor?.contactEmail) {
        const portalUrl = `${appUrl}/portal/${instance.accessToken}`;
        const sent = await sendEmail(
          vendor.contactEmail,
          "invite",
          {
            vendorName: vendor.name,
            assessmentTitle: recurringAssessment.title,
            portalUrl,
            dueDate,
          },
          { assessmentId: instance.assessmentId },
        );
        if (!sent.ok) {
          const errorMessage = `invite email failed for assessment ${instance.assessmentId}`;
          console.error(
            "Cron: recurring assessment invite failed:",
            errorMessage,
          );
          onFailure?.(errorMessage);
        }
      }
    }
  }

  return recurrenceCount;
}

// Runs every scheduled job once: reminders, escalations, expiry notices,
// pending scoring rescore, board pack, recurring assessments, log pruning,
// and the orphaned-file sweep.
// Jobs are idempotent (notification dedupe keys), so calling this more
// often than needed never double-sends.
export async function runScheduledJobs(
  clockNow: Date = new Date(),
  options: RunScheduledJobsOptions = {},
): Promise<ScheduledJobsResult> {
  const shouldContinue = options.shouldContinue ?? (() => true);
  const failures: SchedulerJobFailure[] = [];
  const runScheduledJob = async (
    label: string,
    job: () => Promise<void>,
  ): Promise<void> => {
    if (!shouldContinue()) return;
    const outcome = await runIsolatedJob(label, async () => {
      if (!shouldContinue()) return;
      await job();
    });
    if (!outcome.ok) {
      failures.push({ job: label, message: outcome.message });
    }
  };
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

  await runScheduledJob("assessment overdue webhooks", async () => {
    const overdue = await listOverdueAssessmentsForWebhooks(overdueSince);
    const dispatches: Promise<string | null>[] = [];
    for (const assessment of overdue) {
      if (!shouldContinue()) return;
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
      dispatches.push(
        dispatchWebhookSafely("ASSESSMENT_OVERDUE", {
          assessmentId: assessment.id,
          assessmentTitle: assessment.title,
          vendorName: assessment.vendor.name,
          dueDate: assessment.dueDate ? assessment.dueDate.toISOString() : null,
        }),
      );
    }
    const dispatchErrors = (await Promise.all(dispatches)).filter(
      (error): error is string => error !== null,
    );
    if (dispatchErrors.length > 0) {
      throw new Error(
        `${dispatchErrors.length} overdue webhook dispatch(es) failed: ${dispatchErrors[0]}`,
      );
    }
  });

  if (smtpConfigured) {
    await runScheduledJob("reminders", async () => {
      const offsets = assessmentSettings.reminderOffsetDays ?? [7, 1];
      let reminderFailures = 0;
      for (const offsetDays of offsets) {
        if (!shouldContinue()) return;
        const targetDay = addUtcDays(today, offsetDays);

        const dueAssessments = await listDueAssessmentsForReminders(
          targetDay,
          endOfUtcDay(targetDay),
        );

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
          if (!shouldContinue()) return;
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
          if (!shouldContinue()) return;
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
            {
              assessmentId: dueAssessment.id,
              dedupeKey: offsetTag,
              reserveDedupe: true,
            },
          );
          if (!sent.ok) {
            reminderFailures++;
            continue;
          }
          result.reminders++;
        }
      }
      if (reminderFailures > 0) {
        throw new Error(`${reminderFailures} reminder email(s) failed to send`);
      }
    });

    await runScheduledJob("escalations", async () => {
      const overdue = await listOverdueAssessmentsForEscalations(overdueSince);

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
      }));
      const sentEscalationKeys = await findSentNotificationKeys(escalationKeys);
      let escalationFailures = 0;

      for (const [index, { assessment, reviewer }] of escalatable.entries()) {
        if (!shouldContinue()) return;
        if (sentEscalationKeys.has(notificationKeyOf(escalationKeys[index]!))) {
          continue;
        }
        if (!shouldContinue()) return;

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
        await upsertEscalationNotificationDedupe({
          assessmentId: assessment.id,
          sentTo: reviewer.email,
          status: sent.ok ? "SENT" : "FAILED",
          sentAt: now,
        });
        if (!sent.ok) {
          escalationFailures++;
          continue;
        }
        result.escalations++;
      }
      if (escalationFailures > 0) {
        throw new Error(
          `${escalationFailures} escalation email(s) failed to send`,
        );
      }
    });
  }

  await runScheduledJob("expiry notices", async () => {
    const webhookDispatches: Promise<string | null>[] = [];
    let expiryFailures = 0;
    for (const offsetDays of EXPIRY_OFFSET_DAYS) {
      if (!shouldContinue()) return;
      const dayStart = addUtcDays(today, offsetDays);
      const dayEnd = endOfUtcDay(dayStart);

      const expiringCerts = await listCertificationsExpiringOn(
        dayStart,
        dayEnd,
      );

      for (const cert of expiringCerts) {
        if (!shouldContinue()) return;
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
        webhookDispatches.push(
          dispatchWebhookSafely("CERTIFICATION_EXPIRING", {
            vendorId: cert.vendorId,
            vendorName: cert.vendorName,
            certificationName: cert.name,
            expiresDate: cert.expiresDate.toISOString(),
          }),
        );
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
          status: "SENT",
        };
      });
      const sentCertKeys = await findSentNotificationKeys(certKeys);

      for (const [index, cert] of certCandidates.entries()) {
        if (!shouldContinue()) return;
        const dedupeKey = certKeys[index]!.dedupeKey;
        if (sentCertKeys.has(notificationKeyOf(certKeys[index]!))) {
          continue;
        }
        if (!shouldContinue()) return;
        const sent = await sendEmail(
          cert.ownerEmail!,
          "expiry",
          {
            vendorName: cert.vendorName,
            itemName: cert.name,
            expiresDate: cert.expiresDate.toISOString().slice(0, 10),
            vendorUrl: `${appUrl}/vendors/${cert.vendorId}`,
          },
          { dedupeKey, reserveDedupe: true },
        );
        if (sent.ok) {
          result.expiryNotices++;
        } else {
          expiryFailures++;
        }
      }

      const expiringContracts = await listExpiringContracts(dayStart, dayEnd);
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
            status: "SENT",
          };
        },
      );
      const sentContractKeys = await findSentNotificationKeys(contractKeys);

      for (const [
        index,
        { vendor, ownerEmail, renewalDate },
      ] of contractCandidates.entries()) {
        if (!shouldContinue()) return;
        const dedupeKey = contractKeys[index]!.dedupeKey;
        if (sentContractKeys.has(notificationKeyOf(contractKeys[index]!))) {
          continue;
        }
        if (!shouldContinue()) return;
        const sent = await sendEmail(
          ownerEmail,
          "expiry",
          {
            vendorName: vendor.name,
            itemName: "Contract renewal",
            expiresDate: renewalDate.toISOString().slice(0, 10),
            vendorUrl: `${appUrl}/vendors/${vendor.id}`,
          },
          { dedupeKey, reserveDedupe: true },
        );
        if (sent.ok) {
          result.expiryNotices++;
        } else {
          expiryFailures++;
        }
      }
    }
    const webhookErrors = (await Promise.all(webhookDispatches)).filter(
      (error): error is string => error !== null,
    );
    const problems: string[] = [];
    if (webhookErrors.length > 0) {
      problems.push(
        `${webhookErrors.length} certification webhook dispatch(es) failed: ${webhookErrors[0]}`,
      );
    }
    if (expiryFailures > 0) {
      problems.push(`${expiryFailures} expiry notice email(s) failed to send`);
    }
    if (problems.length > 0) {
      throw new Error(problems.join("; "));
    }
  });

  await runScheduledJob("pending scoring rescore", async () => {
    const retry = await retryPendingScoringRescore({ shouldContinue });
    if (retry.status === "retried") {
      result.rescoredAssessments = retry.rescoredAssessments;
    }
  });

  await runScheduledJob("board pack", async () => {
    const boardPackSent = await runBoardPackJob(now, {
      smtpConfigured,
      shouldContinue,
    });
    if (boardPackSent !== null) {
      result.boardPacks = boardPackSent;
    }
  });

  await runScheduledJob("recurring assessments", async () => {
    const recurringFailures: string[] = [];
    result.recurrences += await runRecurringAssessments({
      now,
      defaultDueInDays: assessmentSettings.defaultDueInDays,
      appUrl,
      smtpConfigured,
      shouldContinue,
      onFailure: (message) => recurringFailures.push(message),
    });
    if (recurringFailures.length > 0) {
      throw new Error(
        `${recurringFailures.length} recurring assessment failure(s): ${recurringFailures[0]}`,
      );
    }
  });

  await runScheduledJob("audit log pruning", async () => {
    const retentionDays = await getAuditRetention();
    if (retentionDays > 0) {
      if (!shouldContinue()) return;
      const cutoff = retentionCutoff(now, retentionDays);
      const count = await deleteAuditLogsBefore(cutoff);
      if (count > 0) {
        result.pruned = count;
      }
    }
  });

  await runScheduledJob("email log pruning", async () => {
    const emailLogRetentionDays = await getEmailLogRetention();
    if (emailLogRetentionDays > 0) {
      if (!shouldContinue()) return;
      const emailCutoff = retentionCutoff(now, emailLogRetentionDays);
      const count = await pruneNotificationLogsBefore(emailCutoff);
      if (count > 0) {
        result.prunedEmails = count;
      }
    }
  });

  await runScheduledJob("webhook trigger pruning", async () => {
    if (!shouldContinue()) return;
    const webhookTriggerCutoff = retentionCutoff(
      now,
      WEBHOOK_TRIGGER_RETENTION_DAYS,
    );
    await pruneWebhookTriggersBefore(webhookTriggerCutoff, shouldContinue);
  });

  await runScheduledJob("orphan file sweep", async () => {
    const [storedFiles, referenceRows, appearance] = await Promise.all([
      storage.list(MANAGED_STORAGE_PREFIX),
      listOrphanSweepReferences(),
      getAppearanceSettings(),
    ]);
    const referencedKeys = new Set([
      ...referenceRows.evidenceKeys,
      ...referenceRows.attachmentKeys,
      ...referenceRows.badgeImageKeys,
      ...referenceRows.subprocessorLogoKeys,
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
    let deleteFailures = 0;
    let firstDeleteError = "";
    for (const key of orphanKeys) {
      if (!shouldContinue()) break;
      try {
        await storage.delete(key);
        deletedFileKeys.push(key);
      } catch (error: unknown) {
        deleteFailures++;
        if (!firstDeleteError) {
          firstDeleteError =
            error instanceof Error ? error.message : String(error);
        }
      }
    }
    if (deletedFileKeys.length > 0) {
      result.prunedFiles = deletedFileKeys.length;
      result.prunedFileKeys = deletedFileKeys;
      console.log(
        `[cron] orphan sweep removed ${deletedFileKeys.length} file(s): ${deletedFileKeys.join(", ")}`,
      );
    }
    if (deleteFailures > 0 && shouldContinue()) {
      throw new Error(
        `${deleteFailures} orphaned file(s) could not be deleted: ${firstDeleteError}`,
      );
    }
  });

  await runScheduledJob("update check", async () => {
    const updateSettings = await getUpdateSettings();
    const lastUpdateCheck = updateSettings.checkedAt
      ? Date.parse(updateSettings.checkedAt)
      : 0;
    if (
      updateSettings.enabled &&
      (!Number.isFinite(lastUpdateCheck) ||
        now.getTime() - lastUpdateCheck >= UPDATE_CHECK_INTERVAL_MS)
    ) {
      if (!shouldContinue()) return;
      const updateState = await runUpdateCheck({ shouldContinue });
      if (!shouldContinue()) return;
      result.updateChecked = true;
      if (updateState.lastError) {
        throw new Error(updateState.lastError);
      }
    }
  });

  if (failures.length > 0) {
    result.failures = failures;
  }
  if (shouldContinue()) {
    const runAt = now.toISOString();
    await persistSchedulerRunSummary({ runAt, failures });
  }

  return result;
}
