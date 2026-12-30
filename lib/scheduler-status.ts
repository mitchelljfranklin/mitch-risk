export type SchedulerLastRunKey =
  | "never"
  | "justNow"
  | "lessThanMinute"
  | "minuteAgo"
  | "minutesAgo"
  | "hourAgo"
  | "hoursAgo"
  | "dayAgo"
  | "daysAgo";

export type SchedulerLastRunDescription = {
  key: SchedulerLastRunKey;
  count?: number;
};

export type SchedulerLastRunTranslator = (
  key: SchedulerLastRunKey,
  values?: { count: number },
) => string;

export const SCHEDULER_HEALTHY_WINDOW_MS = 15 * 60 * 1000;

export type SchedulerJobFailure = {
  job: string;
  message: string;
};

export type SchedulerFailureSummary = {
  runAt: string;
  failures: SchedulerJobFailure[];
};

export function parseSchedulerFailureSummary(
  value: unknown,
): SchedulerFailureSummary | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (typeof record.runAt !== "string" || !Array.isArray(record.failures)) {
    return null;
  }
  const failures: SchedulerJobFailure[] = [];
  for (const entry of record.failures) {
    if (!entry || typeof entry !== "object") return null;
    const failure = entry as Record<string, unknown>;
    if (
      typeof failure.job !== "string" ||
      typeof failure.message !== "string"
    ) {
      return null;
    }
    failures.push({ job: failure.job, message: failure.message });
  }
  return { runAt: record.runAt, failures };
}

export function schedulerFailuresForRun(
  summary: SchedulerFailureSummary | null,
  lastRun: string | null,
): SchedulerJobFailure[] {
  if (!summary || !lastRun || summary.runAt !== lastRun) return [];
  return summary.failures;
}

export function parseSchedulerTimestamp(value: string | null): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function describeSchedulerLastRun(
  lastRun: string | null,
  nowMs = Date.now(),
): SchedulerLastRunDescription {
  const lastRunDate = parseSchedulerTimestamp(lastRun);
  if (!lastRunDate) return { key: "never" };

  const diffMs = nowMs - lastRunDate.getTime();
  if (diffMs < 0) return { key: "justNow" };

  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 1) return { key: "lessThanMinute" };
  if (minutes === 1) return { key: "minuteAgo" };
  if (minutes < 60) return { key: "minutesAgo", count: minutes };

  const hours = Math.floor(minutes / 60);
  if (hours === 1) return { key: "hourAgo" };
  if (hours < 24) return { key: "hoursAgo", count: hours };

  const days = Math.floor(hours / 24);
  if (days === 1) return { key: "dayAgo" };
  return { key: "daysAgo", count: days };
}

export function formatSchedulerLastRun(
  lastRun: string | null,
  translate: SchedulerLastRunTranslator,
  nowMs = Date.now(),
): string {
  const description = describeSchedulerLastRun(lastRun, nowMs);
  if (description.count === undefined) {
    return translate(description.key);
  }
  return translate(description.key, { count: description.count });
}

export function isSchedulerHealthy(
  internalSchedulerEnabled: boolean,
  lastRun: string | null,
  nowMs = Date.now(),
  failures: readonly SchedulerJobFailure[] = [],
): boolean {
  if (!internalSchedulerEnabled) return false;
  if (failures.length > 0) return false;
  const lastRunDate = parseSchedulerTimestamp(lastRun);
  if (!lastRunDate) return false;
  const diffMs = nowMs - lastRunDate.getTime();
  return diffMs <= SCHEDULER_HEALTHY_WINDOW_MS;
}

type SchedulerFailureTranslator = (
  key: string,
  values?: Record<string, string | number>,
) => string;

const SCHEDULER_JOB_NAME_KEYS: Record<string, string> = {
  "assessment overdue webhooks": "assessmentOverdueWebhooks",
  reminders: "reminders",
  escalations: "escalations",
  "expiry notices": "expiryNotices",
  "pending scoring rescore": "pendingScoringRescore",
  "board pack": "boardPack",
  "recurring assessments": "recurringAssessments",
  "audit log pruning": "auditLogPruning",
  "email log pruning": "emailLogPruning",
  "webhook trigger pruning": "webhookTriggerPruning",
  "orphan file sweep": "orphanFileSweep",
  "update check": "updateCheck",
};

export function localizeSchedulerJobName(
  job: string,
  translations: SchedulerFailureTranslator,
): string {
  const key = SCHEDULER_JOB_NAME_KEYS[job];
  return key ? translations(`jobFailuresJobs.${key}`) : job;
}

function localizeFailureDetail(
  detail: string,
  translations: SchedulerFailureTranslator,
): string {
  const transport = /^webhook transport failed \((network|tooLarge)\)$/.exec(
    detail,
  );
  if (transport) {
    return translations("jobFailureMessages.webhookTransportFailed", {
      reason: transport[1] ?? "",
    });
  }
  const target = /^webhook target rejected \(([A-Za-z]+)\)$/.exec(detail);
  if (target) {
    return translations("jobFailureMessages.webhookTargetRejected", {
      code: target[1] ?? "",
    });
  }
  const status = /^webhook delivery returned HTTP (\d+)$/.exec(detail);
  if (status) {
    return translations("jobFailureMessages.webhookDeliveryHttpStatus", {
      status: status[1] ?? "",
    });
  }
  if (detail === "webhook signing secret could not be decrypted") {
    return translations("jobFailureMessages.webhookSecretUnreadable");
  }
  const deliveries = /^(\d+) webhook deliveries failed: ([\s\S]+)$/.exec(
    detail,
  );
  if (deliveries) {
    return translations("jobFailureMessages.webhookDeliveriesFailed", {
      count: Number(deliveries[1]),
      detail: localizeFailureDetail(deliveries[2] ?? "", translations),
    });
  }
  const creation = /^creation failed for ([^:]+): ([\s\S]+)$/.exec(detail);
  if (creation) {
    return translations("jobFailureMessages.recurringCreationFailed", {
      id: creation[1] ?? "",
      detail: creation[2] ?? "",
    });
  }
  const invite = /^invite email failed for assessment (.+)$/.exec(detail);
  if (invite) {
    return translations("jobFailureMessages.recurringInviteFailed", {
      id: invite[1] ?? "",
    });
  }
  return detail;
}

function matchKnownFailureMessage(
  message: string,
  translations: SchedulerFailureTranslator,
): string | null {
  if (message === "Unable to check for updates.") {
    return translations("updatesUnableToCheck");
  }
  const overdue =
    /^(\d+) overdue webhook dispatch\(es\) failed: ([\s\S]+)$/.exec(message);
  if (overdue) {
    return translations("jobFailureMessages.overdueWebhookDispatchFailed", {
      count: Number(overdue[1]),
      detail: localizeFailureDetail(overdue[2] ?? "", translations),
    });
  }
  const certification =
    /^(\d+) certification webhook dispatch\(es\) failed: ([\s\S]+)$/.exec(
      message,
    );
  if (certification) {
    return translations(
      "jobFailureMessages.certificationWebhookDispatchFailed",
      {
        count: Number(certification[1]),
        detail: localizeFailureDetail(certification[2] ?? "", translations),
      },
    );
  }
  const reminder = /^(\d+) reminder email\(s\) failed to send$/.exec(message);
  if (reminder) {
    return translations("jobFailureMessages.reminderFailed", {
      count: Number(reminder[1]),
    });
  }
  const escalation = /^(\d+) escalation email\(s\) failed to send$/.exec(
    message,
  );
  if (escalation) {
    return translations("jobFailureMessages.escalationFailed", {
      count: Number(escalation[1]),
    });
  }
  const expiry = /^(\d+) expiry notice email\(s\) failed to send$/.exec(
    message,
  );
  if (expiry) {
    return translations("jobFailureMessages.expiryNoticeFailed", {
      count: Number(expiry[1]),
    });
  }
  const boardPack = /^(\d+) board pack email\(s\) failed to send$/.exec(
    message,
  );
  if (boardPack) {
    return translations("jobFailureMessages.boardPackFailed", {
      count: Number(boardPack[1]),
    });
  }
  const recurring = /^(\d+) recurring assessment failure\(s\): ([\s\S]+)$/.exec(
    message,
  );
  if (recurring) {
    return translations("jobFailureMessages.recurringAssessmentFailed", {
      count: Number(recurring[1]),
      detail: localizeFailureDetail(recurring[2] ?? "", translations),
    });
  }
  const orphan =
    /^(\d+) orphaned file\(s\) could not be deleted: ([\s\S]+)$/.exec(message);
  if (orphan) {
    return translations("jobFailureMessages.orphanFileDeleteFailed", {
      count: Number(orphan[1]),
      detail: orphan[2] ?? "",
    });
  }
  return null;
}

export function localizeSchedulerFailureMessage(
  message: string,
  translations: SchedulerFailureTranslator,
): string {
  const segments = message.split("; ");
  if (segments.length > 1) {
    const localizedSegments = segments.map((segment) =>
      matchKnownFailureMessage(segment, translations),
    );
    if (
      localizedSegments.every((segment): segment is string => segment !== null)
    ) {
      return localizedSegments.join("; ");
    }
  }
  return (
    matchKnownFailureMessage(message, translations) ??
    translations("jobFailureMessages.unexpectedFailure", {
      detail: message,
    })
  );
}
