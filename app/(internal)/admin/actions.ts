"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { requirePermission, getCurrentUser } from "@/lib/auth";
import {
  PERMISSIONS,
  arePermissionsSubset,
  hasPermission,
} from "@/lib/permissions";
import {
  canManageApiKey,
  normalizeApiKeyAllowedIps,
  parseApiKeyExpiry,
  parseApiKeyRateLimit,
  resolveApiKeyPermissions,
} from "@/lib/api-key-policy";
import { buildBreakGlassUrl } from "@/lib/auth-token-fragment";
import { getRole } from "@/lib/db/roles";
import { AUDIT_ACTIONS, listAuditLogs } from "@/lib/db/audit";
import { logAuditBestEffort } from "@/lib/audit-best-effort";
import {
  isEmailRetryable,
  isEmailRetryTargetEligible,
} from "@/lib/email/retry-policy";
import { resolveEmailRetryTarget } from "@/lib/email/retry-target";
import {
  listEmailLogs,
  markClarificationNotificationDedupeSent,
  updateNotificationLogDedupeKey,
  upsertEscalationNotificationDedupe,
} from "@/lib/db/notifications";
import {
  createApiKey,
  deleteApiKeyRecord,
  getApiKeyDeletionContext,
  getApiKeyPermissionsContext,
  setApiKeyDisabled,
} from "@/lib/db/api-keys";
import { getAssessmentForEmailRetry } from "@/lib/db/assessments";
import { auditChangesMeta, changedAuditFields } from "@/lib/audit-changes";
import {
  parseAuditLogFilters,
  parseEmailLogFilters,
} from "@/lib/schemas/list-filters";
import { getField } from "@/lib/utils";
import { isPrismaNotFoundOrReferenceError } from "@/lib/prisma-errors";
import { utcDayStartOf } from "@/lib/calendar-dates";
import { invalidEmailList, parseEmailList } from "@/lib/report-schedule";
import {
  MAX_RETENTION_DAYS,
  MAX_SCHEDULING_DAYS,
  type AppearanceSettings,
  type BoardPackSettings,
  type OrganizationSettings,
} from "@/lib/settings/schema";
import {
  BORDER_RADIUS_MAX,
  BORDER_RADIUS_MIN,
  DEFAULT_BORDER_RADIUS,
} from "@/lib/appearance-defaults";
import { isPageWidth } from "@/lib/page-width";
import { HEX_COLOR_PATTERN } from "@/lib/theme-colors";
import {
  isUploadExtension,
  MAX_UPLOAD_MB,
  type UploadExtension,
} from "@/lib/upload-limits";
import type {
  WebhookEvent,
  WebhookPlatform,
} from "../../../prisma/generated/prisma/client";
import {
  getAppearanceSettings,
  getAssessmentSettings,
  getAuditRetention,
  getCronSettings,
  getEmailSettings,
  getEmailTemplateSettings,
  completeScoringRescore,
  getFileSettings,
  getOrganizationSettings,
  getApiEnabled,
  getSsoSecretConfigured,
  getSsoSettings,
  getStorageSettings,
  getUpdateSettings,
  setApiEnabled,
  updateEmailSettings,
  updateEmailTemplateFields,
  updateOrganizationSettings,
  updateScoringSettingsWithRescoreState,
  updateSsoSettingsWithSecrets,
  updateUpdateSettings,
  updateAppearanceSettings,
  updateStorageSettings,
  saveStorageTestResult,
} from "@/lib/settings";
import { runUpdateCheck } from "@/lib/updates";
import {
  buildSampleEmailTokens,
  getEmailTemplateDefaults,
  getEmailTemplateDefinition,
} from "@/lib/settings/email-templates";
import {
  appearanceSettingsSchema,
  emailSettingsSchema,
  organizationSettingsSchema,
  scoringSettingsSchema,
  ssoSettingsSchema,
  storageSettingsSchema,
} from "@/lib/settings/schema";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import {
  WEBHOOK_EVENT_VALUES,
  WEBHOOK_PLATFORM_VALUES,
  canManageWebhookData,
  validateWebhookTargetWithDns,
} from "@/lib/webhooks";
import { webhookEndpointDisplayName } from "@/lib/webhook-redaction";
import {
  NO_AUTO_PROVISION_ROLE_VALUE,
  PRESERVE_AUTO_PROVISION_ROLE_VALUE,
  countConfiguredSsoProviders,
  getEntraIdTenantIssuerFromEnv,
  isValidOidcIssuer,
  isValidSsoAllowedDomain,
  validateOidcIssuerWithDns,
} from "@/lib/sso-policy";
import { storage } from "@/lib/storage";
import { toManagedStorageKey } from "@/lib/storage/keys";
import { getUploadExtension } from "@/lib/upload-filename";
import {
  isDangerousUploadMime,
  validateMagicBytes,
} from "@/lib/upload-validation";

const ALLOWED_LOGO_EXTENSIONS = new Set(["png", "jpg", "jpeg", "gif", "webp"]);
import {
  createWebhookEndpoint,
  deleteWebhookEndpoint,
  toggleWebhookEndpoint,
} from "@/lib/db/webhooks";

export type SettingsActionState =
  | {
      ok: boolean;
      message: string;
      field?: string;
      reminderOffsetDays?: number[];
      refresh?: boolean;
      savedOrganization?: OrganizationSettings;
      savedAppearance?: AppearanceSettings;
    }
  | undefined;

const testRecipientSchema = z.email("Enter a valid recipient email address.");

function readFormString(
  formData: FormData,
  name: string,
  fallback = "",
): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : fallback;
}

function parseRetentionDaysInput(rawValue: string): number | null {
  const trimmed = rawValue.trim();
  if (!/^\d+$/.test(trimmed)) {
    return null;
  }
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed > MAX_RETENTION_DAYS) {
    return null;
  }
  return parsed;
}

async function logSettingsChanges(
  userId: string,
  settingKey: string,
  before: object,
  after: object,
  fields: readonly string[],
  extraChangedFields: readonly string[] = [],
): Promise<void> {
  const changes = changedAuditFields(
    before as Record<string, unknown>,
    after as Record<string, unknown>,
    fields,
  );
  for (const field of extraChangedFields) {
    if (!changes.includes(field)) {
      changes.push(field);
    }
  }
  if (changes.length === 0) {
    return;
  }
  await logAuditBestEffort(
    userId,
    AUDIT_ACTIONS.UPDATE_SETTINGS,
    "Setting",
    settingKey,
    auditChangesMeta(changes),
  );
}

export async function saveOrganizationSettings(
  previousState: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  await requirePermission(PERMISSIONS.SETTINGS_MANAGE);
  const translations = await getTranslations("Admin.general");

  const parsed = organizationSettingsSchema.safeParse({
    name: formData.get("name"),
    supportEmail: formData.get("supportEmail") ?? "",
    defaultLocale: formData.get("defaultLocale") ?? undefined,
  });
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    let message = translations("errors.invalidInput");
    if (field === "name") {
      message = translations("errors.nameRequired");
    } else if (field === "supportEmail") {
      message = translations("errors.invalidEmail");
    }
    return {
      ok: false,
      message,
      field: typeof field === "string" ? field : undefined,
    };
  }

  const before = await getOrganizationSettings();
  await updateOrganizationSettings(parsed.data);
  const user = await getCurrentUser();
  if (user) {
    await logSettingsChanges(user.id, "organization", before, parsed.data, [
      "name",
      "supportEmail",
      "defaultLocale",
    ]);
  }
  return {
    ok: true,
    message: translations("success"),
    savedOrganization: parsed.data,
  };
}

export async function saveEmailSettings(
  previousState: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  await requirePermission(PERMISSIONS.SECURITY_MANAGE);
  const translations = await getTranslations("Admin.email");

  const rawSmtpPassword = formData.get("smtpPassword");
  const smtpPassword =
    typeof rawSmtpPassword === "string" ? rawSmtpPassword.trim() : "";
  const parsed = emailSettingsSchema.safeParse({
    smtpHost: formData.get("smtpHost") ?? "",
    smtpPort: formData.get("smtpPort") ?? 587,
    smtpUser: formData.get("smtpUser") ?? "",
    fromAddress: formData.get("fromAddress") ?? "",
    fromName: formData.get("fromName") ?? "",
    smtpPassword,
  });
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    let message = translations("errors.invalidInput");
    if (field === "fromAddress") {
      message = translations("errors.invalidEmail");
    } else if (field === "smtpPort") {
      message = translations("errors.invalidPort");
    }
    return {
      ok: false,
      message,
      field: typeof field === "string" ? field : undefined,
    };
  }

  const before = await getEmailSettings();
  await updateEmailSettings(parsed.data);
  const user = await getCurrentUser();
  if (user) {
    const beforeFields = {
      smtpHost: before.smtpHost,
      smtpPort: before.smtpPort,
      smtpUser: before.smtpUser,
      fromAddress: before.fromAddress,
      fromName: before.fromName,
    };
    const afterFields = {
      smtpHost: parsed.data.smtpHost,
      smtpPort: parsed.data.smtpPort,
      smtpUser: parsed.data.smtpUser,
      fromAddress: parsed.data.fromAddress,
      fromName: parsed.data.fromName,
    };
    await logSettingsChanges(
      user.id,
      "email",
      beforeFields,
      afterFields,
      Object.keys(afterFields),
      parsed.data.smtpPassword ? ["smtpPassword"] : [],
    );
  }
  return { ok: true, message: translations("success") };
}

export async function sendSmtpTestAction(
  previousState: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  await requirePermission(PERMISSIONS.SECURITY_MANAGE);
  const translations = await getTranslations("Admin.email");

  const parsed = testRecipientSchema.safeParse(
    getField(formData, "recipient")?.trim() ?? "",
  );
  if (!parsed.success) {
    return {
      ok: false,
      message: translations("errors.invalidRecipient"),
      field: "recipient",
    };
  }

  const { getEmailSettings } = await import("@/lib/settings");
  const { smtpHost } = await getEmailSettings();
  if (!smtpHost) {
    return {
      ok: false,
      message: translations("errors.smtpNotConfigured"),
    };
  }

  const { sendTestEmail } = await import("@/lib/email/mailer");
  const user = await getCurrentUser();
  const result = await sendTestEmail(parsed.data, user?.id);

  if (result.ok) {
    if (user)
      await logAuditBestEffort(
        user.id,
        AUDIT_ACTIONS.UPDATE_SETTINGS,
        "Setting",
        "email.test",
      );
    return {
      ok: true,
      message: translations("testSuccess", { email: parsed.data }),
    };
  }

  return { ok: false, message: result.message };
}

const emailTemplateFieldSchema = z.object({
  subject: z.string().trim().min(1, "Subject is required."),
  body: z.string().trim().min(1, "Body is required."),
});

export async function saveEmailTemplateAction(
  previousState: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  await requirePermission(PERMISSIONS.SECURITY_MANAGE);
  const translations = await getTranslations("Admin.templates");

  const type = getField(formData, "type") ?? "";
  const definition = getEmailTemplateDefinition(type);
  if (!definition) {
    return { ok: false, message: translations("errors.unknownTemplate") };
  }

  const parsed = emailTemplateFieldSchema.safeParse({
    subject: formData.get("subject") ?? "",
    body: formData.get("body") ?? "",
  });
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    const message =
      field === "body"
        ? translations("errors.bodyRequired")
        : translations("errors.subjectRequired");
    return {
      ok: false,
      message,
      field: field === "body" ? "body" : "subject",
    };
  }

  const before = await getEmailTemplateSettings();
  const after = {
    [definition.subjectField]: parsed.data.subject,
    [definition.bodyField]: parsed.data.body,
  };
  await updateEmailTemplateFields(after);
  const user = await getCurrentUser();
  if (user) {
    await logSettingsChanges(user.id, `email.template.${type}`, before, after, [
      definition.subjectField,
      definition.bodyField,
    ]);
  }
  const templateLabel = translations.has(`templateTypes.${type}.label`)
    ? translations(`templateTypes.${type}.label`)
    : definition.label;
  return {
    ok: true,
    message: translations("templateSaved", { name: templateLabel }),
  };
}

export async function resetEmailTemplateAction(
  previousState: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  await requirePermission(PERMISSIONS.SECURITY_MANAGE);
  const translations = await getTranslations("Admin.templates");

  const type = getField(formData, "type") ?? "";
  const definition = getEmailTemplateDefinition(type);
  if (!definition) {
    return { ok: false, message: translations("errors.unknownTemplate") };
  }

  const defaults = getEmailTemplateDefaults();
  const before = await getEmailTemplateSettings();
  const after = {
    [definition.subjectField]: defaults[definition.subjectField],
    [definition.bodyField]: defaults[definition.bodyField],
  };
  await updateEmailTemplateFields(after);
  const user = await getCurrentUser();
  if (user) {
    await logSettingsChanges(user.id, `email.template.${type}`, before, after, [
      definition.subjectField,
      definition.bodyField,
    ]);
  }
  const templateLabel = translations.has(`templateTypes.${type}.label`)
    ? translations(`templateTypes.${type}.label`)
    : definition.label;
  return {
    ok: true,
    message: translations("templateReset", { name: templateLabel }),
  };
}

export async function sendEmailTemplateSampleAction(
  previousState: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  await requirePermission(PERMISSIONS.SECURITY_MANAGE);
  const translations = await getTranslations("Admin.templates");

  const parsedRecipient = testRecipientSchema.safeParse(
    getField(formData, "recipient")?.trim() ?? "",
  );
  if (!parsedRecipient.success) {
    return {
      ok: false,
      message: translations("errors.invalidRecipient"),
      field: "recipient",
    };
  }

  const type = getField(formData, "type") ?? "";
  const definition = getEmailTemplateDefinition(type);
  if (!definition) {
    return { ok: false, message: translations("errors.unknownTemplate") };
  }

  const sampleTokens = Object.fromEntries(
    Object.entries(buildSampleEmailTokens()).filter(
      ([token]) => token !== "appName",
    ),
  );
  const { sendEmail } = await import("@/lib/email/mailer");
  const user = await getCurrentUser();
  const result = await sendEmail(
    parsedRecipient.data,
    definition.type,
    sampleTokens,
    { sentById: user?.id },
  );

  if (!result.ok) {
    return { ok: false, message: translations("errors.sampleFailed") };
  }

  if (user) {
    await logAuditBestEffort(
      user.id,
      AUDIT_ACTIONS.UPDATE_SETTINGS,
      "Setting",
      `email.template.sample.${definition.type}`,
    );
  }
  return { ok: true, message: translations("sampleSent") };
}

export async function saveScoringSettings(
  previousState: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  await requirePermission(PERMISSIONS.SETTINGS_MANAGE);
  const translations = await getTranslations("Admin.scoring");

  const weightEntries = [
    ["criticalWeight", "CRITICAL", 10],
    ["highWeight", "HIGH", 6],
    ["mediumWeight", "MEDIUM", 3],
    ["lowWeight", "LOW", 1],
  ] as const;
  const riskWeights: Record<string, number> = {};
  for (const [fieldName, key, fallback] of weightEntries) {
    const value = Number(formData.get(fieldName) ?? fallback);
    if (!Number.isFinite(value) || value < 0) {
      return {
        ok: false,
        message: translations("errors.invalidInput"),
        field: fieldName,
      };
    }
    riskWeights[key] = value;
  }
  const amber = Number(formData.get("ragAmber") ?? 0.6);
  const green = Number(formData.get("ragGreen") ?? 0.85);
  if (!Number.isFinite(amber) || amber < 0 || amber > 1) {
    return {
      ok: false,
      message: translations("errors.invalidInput"),
      field: "ragAmber",
    };
  }
  if (!Number.isFinite(green) || green < 0 || green > 1) {
    return {
      ok: false,
      message: translations("errors.invalidInput"),
      field: "ragGreen",
    };
  }
  if (amber >= green) {
    return {
      ok: false,
      message: translations("errors.thresholdOrder"),
      field: "ragAmber",
    };
  }

  const parsed = scoringSettingsSchema.safeParse({
    riskWeights,
    ragThresholds: { amber, green },
  });
  if (!parsed.success) {
    return {
      ok: false,
      message: translations("errors.invalidInput"),
    };
  }

  const { before, needsRescore } = await updateScoringSettingsWithRescoreState(
    parsed.data,
  );
  const user = await getCurrentUser();
  if (user) {
    const beforeFields = {
      criticalWeight: before.riskWeights.CRITICAL,
      highWeight: before.riskWeights.HIGH,
      mediumWeight: before.riskWeights.MEDIUM,
      lowWeight: before.riskWeights.LOW,
      ragAmber: before.ragThresholds.amber,
      ragGreen: before.ragThresholds.green,
    };
    const afterFields = {
      criticalWeight: parsed.data.riskWeights.CRITICAL,
      highWeight: parsed.data.riskWeights.HIGH,
      mediumWeight: parsed.data.riskWeights.MEDIUM,
      lowWeight: parsed.data.riskWeights.LOW,
      ragAmber: parsed.data.ragThresholds.amber,
      ragGreen: parsed.data.ragThresholds.green,
    };
    await logSettingsChanges(
      user.id,
      "scoring",
      beforeFields,
      afterFields,
      Object.keys(afterFields),
    );
  }
  if (needsRescore) {
    try {
      const { rescoreScoredAssessments } = await import("@/lib/db/scoring");
      const rescoreResult = await rescoreScoredAssessments(
        parsed.data.riskWeights,
      );
      await completeScoringRescore(
        parsed.data.riskWeights,
        rescoreResult.completed === true,
      );
    } catch (error: unknown) {
      await completeScoringRescore(parsed.data.riskWeights, false).catch(
        () => undefined,
      );
      console.error(
        "[scoring] failed to rescore assessments after weight change:",
        error instanceof Error ? error.message : String(error),
      );
      return {
        ok: false,
        message: translations("errors.rescoreFailed"),
        refresh: true,
      };
    }
  }
  return { ok: true, message: translations("success") };
}

export async function retryScoringRescoreAction(): Promise<void> {
  await requirePermission(PERMISSIONS.SETTINGS_MANAGE);
  let outcome: "idle" | "completed" | "pending" | "failed";
  try {
    const { retryPendingScoringRescore } =
      await import("@/lib/scoring-recovery");
    const result = await retryPendingScoringRescore();
    if (result.status === "idle") {
      outcome = "idle";
    } else if (result.status === "aborted") {
      outcome = "pending";
    } else {
      outcome = result.pending ? "pending" : "completed";
    }
  } catch (error: unknown) {
    console.error(
      "[scoring] manual rescore retry failed:",
      error instanceof Error ? error.message : String(error),
    );
    outcome = "failed";
  }
  revalidatePath("/admin/scoring");
  revalidatePath("/admin/health");
  if (outcome === "completed") {
    redirect("/admin/scoring?rescore=completed");
  }
  if (outcome === "pending") {
    redirect("/admin/scoring?rescore=pending");
  }
  if (outcome === "failed") {
    redirect("/admin/scoring?rescore=failed");
  }
}

export async function saveSsoSettings(
  previousState: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  const user = await requirePermission(PERMISSIONS.SECURITY_MANAGE);
  const translations = await getTranslations("Admin.signIn");

  const before = await getSsoSettings();
  const beforeSecrets = await getSsoSecretConfigured();
  const entraIdEnabled = formData.get("entraIdEnabled") === "on";
  const googleEnabled = formData.get("googleEnabled") === "on";
  const oidcEnabled = formData.get("oidcEnabled") === "on";
  const readProviderValue = (
    name: string,
    enabled: boolean,
    fallback: string,
  ) =>
    enabled && formData.has(name)
      ? readFormString(formData, name, fallback)
      : fallback;
  const rawAutoProvisionRoleId = formData.get("autoProvisionRoleId");
  let autoProvisionRoleId = before.autoProvisionRoleId;
  let preserveAutoProvisionRole = rawAutoProvisionRoleId === null;
  if (rawAutoProvisionRoleId !== null) {
    if (typeof rawAutoProvisionRoleId !== "string") {
      return {
        ok: false,
        message: translations("errors.invalidInput"),
        field: "autoProvisionRoleId",
      };
    }
    const submittedRoleId = rawAutoProvisionRoleId;
    if (submittedRoleId === PRESERVE_AUTO_PROVISION_ROLE_VALUE) {
      autoProvisionRoleId = before.autoProvisionRoleId;
      preserveAutoProvisionRole = true;
    } else if (submittedRoleId === NO_AUTO_PROVISION_ROLE_VALUE) {
      autoProvisionRoleId = "";
    } else {
      autoProvisionRoleId = submittedRoleId;
    }
  }
  const parsed = ssoSettingsSchema.safeParse({
    entraIdEnabled,
    entraIdClientId: readProviderValue(
      "entraIdClientId",
      entraIdEnabled,
      before.entraIdClientId,
    ),
    googleEnabled,
    googleClientId: readProviderValue(
      "googleClientId",
      googleEnabled,
      before.googleClientId,
    ),
    oidcEnabled,
    oidcName: readProviderValue("oidcName", oidcEnabled, before.oidcName),
    oidcIssuer: readProviderValue("oidcIssuer", oidcEnabled, before.oidcIssuer),
    oidcClientId: readProviderValue(
      "oidcClientId",
      oidcEnabled,
      before.oidcClientId,
    ),
    autoProvisionRoleId,
    allowedDomain: formData.get("allowedDomain") ?? "",
    disableLocalAuth: formData.get("disableLocalAuth") === "on",
  });
  if (!parsed.success) {
    return {
      ok: false,
      message: translations("errors.invalidInput"),
    };
  }

  if (
    parsed.data.allowedDomain.trim().length > 0 &&
    !isValidSsoAllowedDomain(parsed.data.allowedDomain)
  ) {
    return {
      ok: false,
      message: translations("errors.invalidInput"),
      field: "allowedDomain",
    };
  }

  const oidcIssuer = parsed.data.oidcIssuer.trim();
  if (parsed.data.oidcEnabled) {
    if (!isValidOidcIssuer(oidcIssuer)) {
      return {
        ok: false,
        message: translations("errors.oidcIssuerInvalid"),
        field: "oidcIssuer",
      };
    }
    if (!(await validateOidcIssuerWithDns(oidcIssuer))) {
      return {
        ok: false,
        message: translations("errors.oidcIssuerInvalid"),
        field: "oidcIssuer",
      };
    }
  }
  const nextSsoSettings = { ...parsed.data, oidcIssuer };

  const entraIdIssuer = getEntraIdTenantIssuerFromEnv();
  if (parsed.data.entraIdEnabled && !entraIdIssuer) {
    return {
      ok: false,
      message: translations("errors.entraTenantIssuerRequired"),
    };
  }

  const readSubmittedSecret = (name: string, enabled: boolean): string => {
    if (!enabled) return "";
    const rawValue = formData.get(name);
    return typeof rawValue === "string" ? rawValue.trim() : "";
  };
  const entraIdClientSecret = readSubmittedSecret(
    "entraIdClientSecret",
    entraIdEnabled,
  );
  const googleClientSecret = readSubmittedSecret(
    "googleClientSecret",
    googleEnabled,
  );
  const oidcClientSecret = readSubmittedSecret("oidcClientSecret", oidcEnabled);
  const nextSecretStatus = {
    entraId: Boolean(entraIdClientSecret) || beforeSecrets.entraId,
    google: Boolean(googleClientSecret) || beforeSecrets.google,
    oidc: Boolean(oidcClientSecret) || beforeSecrets.oidc,
  };
  const configuredSsoProviderCount = countConfiguredSsoProviders(
    nextSsoSettings,
    nextSecretStatus,
    { entraIdTenantPinned: Boolean(entraIdIssuer) },
  );
  const canProvisionUnknownUsers =
    configuredSsoProviderCount > 0 &&
    isValidSsoAllowedDomain(nextSsoSettings.allowedDomain);

  if (
    parsed.data.autoProvisionRoleId &&
    (!preserveAutoProvisionRole || canProvisionUnknownUsers)
  ) {
    const provisionRole = await getRole(parsed.data.autoProvisionRoleId);
    if (
      !provisionRole ||
      !arePermissionsSubset(provisionRole.permissions, user.permissions)
    ) {
      return {
        ok: false,
        message: translations("errors.invalidInput"),
        field: "autoProvisionRoleId",
      };
    }
  }

  if (nextSsoSettings.disableLocalAuth && configuredSsoProviderCount === 0) {
    return {
      ok: false,
      message: translations("errors.disableLocalAuthRequiresSso"),
      field: "disableLocalAuth",
    };
  }
  if (nextSsoSettings.entraIdEnabled) {
    if (nextSsoSettings.entraIdClientId.trim().length === 0) {
      return {
        ok: false,
        message: translations("errors.invalidInput"),
        field: "entraIdClientId",
      };
    }
    if (!nextSecretStatus.entraId) {
      return {
        ok: false,
        message: translations("errors.invalidInput"),
        field: "entraIdClientSecret",
      };
    }
    if (!isValidSsoAllowedDomain(nextSsoSettings.allowedDomain)) {
      return {
        ok: false,
        message: translations("errors.invalidInput"),
        field: "allowedDomain",
      };
    }
  }
  if (nextSsoSettings.googleEnabled) {
    if (nextSsoSettings.googleClientId.trim().length === 0) {
      return {
        ok: false,
        message: translations("errors.invalidInput"),
        field: "googleClientId",
      };
    }
    if (!nextSecretStatus.google) {
      return {
        ok: false,
        message: translations("errors.invalidInput"),
        field: "googleClientSecret",
      };
    }
  }
  if (nextSsoSettings.oidcEnabled) {
    if (nextSsoSettings.oidcClientId.trim().length === 0) {
      return {
        ok: false,
        message: translations("errors.invalidInput"),
        field: "oidcClientId",
      };
    }
    if (!nextSecretStatus.oidc) {
      return {
        ok: false,
        message: translations("errors.invalidInput"),
        field: "oidcClientSecret",
      };
    }
  }

  await updateSsoSettingsWithSecrets(nextSsoSettings, {
    entraIdClientSecret: entraIdClientSecret || undefined,
    googleClientSecret: googleClientSecret || undefined,
    oidcClientSecret: oidcClientSecret || undefined,
  });

  const extraChangedFields: string[] = [];
  if (entraIdClientSecret) extraChangedFields.push("entraIdClientSecret");
  if (googleClientSecret) extraChangedFields.push("googleClientSecret");
  if (oidcClientSecret) extraChangedFields.push("oidcClientSecret");

  await logSettingsChanges(
    user.id,
    "sso",
    before,
    nextSsoSettings,
    Object.keys(nextSsoSettings),
    extraChangedFields,
  );
  return { ok: true, message: translations("success") };
}

export async function checkForUpdateAction(): Promise<void> {
  await requirePermission(PERMISSIONS.SETTINGS_MANAGE);
  await runUpdateCheck({ force: true });
  revalidatePath("/admin/health");
}

export async function saveUpdateSettingsAction(
  formData: FormData,
): Promise<void> {
  const user = await requirePermission(PERMISSIONS.SETTINGS_MANAGE);
  const enabled = getField(formData, "enabled") === "true";
  const current = await getUpdateSettings();
  const updated = { ...current, enabled };
  await updateUpdateSettings({ enabled });
  if (enabled) {
    await runUpdateCheck({ force: true });
  }
  await logSettingsChanges(user.id, "updates", current, updated, ["enabled"]);
  revalidatePath("/admin/health");
}

export async function generateBreakGlassUrlAction(
  previousState: { ok: boolean; message: string; url?: string } | undefined,
  formData: FormData,
): Promise<{ ok: boolean; message: string; url?: string }> {
  void formData;
  await requirePermission(PERMISSIONS.SECURITY_MANAGE);
  const translations = await getTranslations("Admin.signIn");

  const { generateBreakGlassToken, hashBreakGlassToken } =
    await import("@/lib/break-glass");
  const { setBreakGlassHash } = await import("@/lib/settings");
  const { env } = await import("@/lib/env");

  const token = generateBreakGlassToken();
  await setBreakGlassHash(await hashBreakGlassToken(token));

  const user = await getCurrentUser();
  if (user)
    await logAuditBestEffort(
      user.id,
      AUDIT_ACTIONS.UPDATE_SETTINGS,
      "Setting",
      "sso.breakGlass",
      { change: "break_glass_generated" },
    );
  return {
    ok: true,
    message: translations("breakGlass.success"),
    url: buildBreakGlassUrl(env.APP_URL, token),
  };
}

const APPEARANCE_AUDIT_FIELDS = [
  "primaryHex",
  "secondaryHex",
  "logo",
  "borderRadius",
  "pageWidth",
];

function appearanceAuditFields(appearance: AppearanceSettings) {
  return {
    primaryHex: appearance.primaryHex,
    secondaryHex: appearance.secondaryHex,
    logo: appearance.logoKey,
    borderRadius: appearance.borderRadius,
    pageWidth: appearance.pageWidth,
  };
}

async function logAppearanceSettingsChange(
  userId: string,
  before: AppearanceSettings,
  after: AppearanceSettings,
): Promise<void> {
  try {
    await logSettingsChanges(
      userId,
      "appearance",
      appearanceAuditFields(before),
      appearanceAuditFields(after),
      APPEARANCE_AUDIT_FIELDS,
    );
  } catch (error: unknown) {
    console.error(
      "Failed to audit appearance settings update:",
      error instanceof Error ? error.message : String(error),
    );
  }
}

export async function saveAppearanceSettings(
  previousState: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  await requirePermission(PERMISSIONS.SETTINGS_MANAGE);
  const translations = await getTranslations("Admin.appearance");

  if (formData.get("resetToDefaults") === "true") {
    const before = await getAppearanceSettings();
    const defaults = appearanceSettingsSchema.parse({});
    try {
      await updateAppearanceSettings(defaults);
    } catch (error: unknown) {
      console.error(
        "Failed to reset appearance settings:",
        error instanceof Error ? error.message : String(error),
      );
      return {
        ok: false,
        message: translations("errors.invalidInput"),
      };
    }
    if (before.logoKey) {
      try {
        await storage.delete(before.logoKey);
      } catch {
        // Best-effort; orphan-sweep cron cleans any leftovers.
      }
    }
    const user = await getCurrentUser();
    if (user) {
      await logAppearanceSettingsChange(user.id, before, defaults);
    }
    return {
      ok: true,
      message: translations("resetSuccess"),
      savedAppearance: defaults,
    };
  }

  const primaryHex = getField(formData, "primaryHex") || "";
  const secondaryHex = getField(formData, "secondaryHex") || "";
  const borderRadius = parseInt(
    getField(formData, "borderRadius") || String(DEFAULT_BORDER_RADIUS),
    10,
  );
  const pageWidth = getField(formData, "pageWidth") || "constrained";

  if (primaryHex && !HEX_COLOR_PATTERN.test(primaryHex)) {
    return {
      ok: false,
      message: translations("errors.primaryHex"),
      field: "primaryHex",
    };
  }
  if (secondaryHex && !HEX_COLOR_PATTERN.test(secondaryHex)) {
    return {
      ok: false,
      message: translations("errors.secondaryHex"),
      field: "secondaryHex",
    };
  }

  const before = await getAppearanceSettings();
  const previousLogoKey = before.logoKey;
  let logoKey = previousLogoKey;
  let uploadedLogoKey: string | null = null;
  const logoFile = formData.get("logoFile") as File | null;
  const hasLogoFile = Boolean(logoFile && logoFile.size > 0);
  const removeLogo = formData.get("removeLogo") === "true";

  if (removeLogo && !hasLogoFile) {
    logoKey = "";
  } else if (logoFile && logoFile.size > 0) {
    if (logoFile.size > 2 * 1024 * 1024) {
      return {
        ok: false,
        message: translations("errors.logoTooLarge"),
        field: "logoFile",
      };
    }
    if (
      !logoFile.type.startsWith("image/") ||
      isDangerousUploadMime(logoFile.type)
    ) {
      return {
        ok: false,
        message: translations("errors.logoImage"),
        field: "logoFile",
      };
    }

    // The declared MIME type is client-controlled, so the extension
    // allowlist and magic bytes are the real gate. SVG is excluded outright:
    // it is scriptable and is served inline from this origin.
    const ext = getUploadExtension(logoFile.name);
    if (!ALLOWED_LOGO_EXTENSIONS.has(ext)) {
      return {
        ok: false,
        message: translations("errors.logoFormat"),
        field: "logoFile",
      };
    }
    const buffer = Buffer.from(await logoFile.arrayBuffer());
    if (!validateMagicBytes(ext, buffer)) {
      return {
        ok: false,
        message: translations("errors.logoContent"),
        field: "logoFile",
      };
    }

    const fileName = toManagedStorageKey(
      `logo-${randomBytes(8).toString("hex")}.${ext}`,
    );
    try {
      await storage.save(fileName, buffer);
    } catch (error: unknown) {
      console.error(
        "Failed to store appearance logo:",
        error instanceof Error ? error.message : String(error),
      );
      return {
        ok: false,
        message: translations("errors.invalidInput"),
        field: "logoFile",
      };
    }
    uploadedLogoKey = fileName;
    logoKey = fileName;
  }

  const normalizedPageWidth = isPageWidth(pageWidth)
    ? pageWidth
    : "constrained";
  const updated = {
    primaryHex: primaryHex || "",
    secondaryHex: secondaryHex || "",
    logoKey,
    borderRadius:
      isNaN(borderRadius) ||
      borderRadius < BORDER_RADIUS_MIN ||
      borderRadius > BORDER_RADIUS_MAX
        ? DEFAULT_BORDER_RADIUS
        : borderRadius,
    pageWidth: normalizedPageWidth,
  };
  try {
    await updateAppearanceSettings(updated);
  } catch (error: unknown) {
    console.error(
      "Failed to update appearance settings:",
      error instanceof Error ? error.message : String(error),
    );
    if (uploadedLogoKey) {
      try {
        await storage.delete(uploadedLogoKey);
      } catch (cleanupError: unknown) {
        console.error(
          "Failed to clean up uploaded appearance logo:",
          cleanupError instanceof Error
            ? cleanupError.message
            : String(cleanupError),
        );
      }
    }
    return {
      ok: false,
      message: translations("errors.invalidInput"),
    };
  }

  if (previousLogoKey && previousLogoKey !== logoKey) {
    try {
      await storage.delete(previousLogoKey);
    } catch {
      // Best-effort; orphan-sweep cron cleans any leftovers.
    }
  }

  const user = await getCurrentUser();
  if (user) {
    await logAppearanceSettingsChange(user.id, before, updated);
  }
  return {
    ok: true,
    message: translations("success"),
    savedAppearance: updated,
  };
}

export async function createApiKeyAction(
  previousState: SettingsActionState,
  formData: FormData,
): Promise<{ ok: boolean; message: string; key?: string; field?: string }> {
  const user = await requirePermission(PERMISSIONS.API_MANAGE);
  const translations = await getTranslations("Admin.api");

  const rawName = formData.get("name");
  const name = typeof rawName === "string" ? rawName.trim() : "";
  if (!name) {
    return {
      ok: false,
      message: translations("errors.nameRequired"),
      field: "name",
    };
  }
  if (name.length > 100) {
    return {
      ok: false,
      message: translations("errors.invalidInput"),
      field: "name",
    };
  }

  const rawExpiresIn = formData.get("expiresIn");
  const expiryResult = parseApiKeyExpiry(
    typeof rawExpiresIn === "string" ? rawExpiresIn : "",
  );
  if (!expiryResult.ok) {
    return {
      ok: false,
      message: translations("errors.invalidInput"),
      field: "expiresIn",
    };
  }
  const rawAllowedIps = formData.get("allowedIps");
  const allowedIpsResult = normalizeApiKeyAllowedIps(
    typeof rawAllowedIps === "string" ? rawAllowedIps : "",
  );
  if (!allowedIpsResult.ok) {
    return {
      ok: false,
      message: translations("errors.invalidInput"),
      field: "allowedIps",
    };
  }
  const allowedIps = allowedIpsResult.allowedIps;

  const rawRateLimit = formData.get("rateLimit");
  const rateLimitResult = parseApiKeyRateLimit(
    typeof rawRateLimit === "string" ? rawRateLimit : "",
  );
  if (!rateLimitResult.ok) {
    return {
      ok: false,
      message: translations("errors.invalidInput"),
      field: "rateLimit",
    };
  }
  const rateLimitPerMin = rateLimitResult.rateLimitPerMin;

  const rawPermissions = formData
    .getAll("permissions")
    .filter((value): value is string => typeof value === "string");
  const hasFullAccess = formData.get("fullAccess") !== null;
  const resolvedPermissions = resolveApiKeyPermissions({
    requestedPermissions: rawPermissions,
    fullAccess: hasFullAccess,
    actorPermissions: user.permissions,
  });
  if (!resolvedPermissions.ok) {
    return {
      ok: false,
      message: hasFullAccess
        ? translations("errors.permissionsRequired")
        : translations("errors.invalidInput"),
      field: "permissions",
    };
  }
  const permissions = resolvedPermissions.permissions;

  const { generateApiKey, hashApiKey } = await import("@/lib/api-keys");

  const { fullKey, keyPrefix, displayPrefix } = generateApiKey();

  let expiresAt: Date | null = null;
  if (expiryResult.days !== null) {
    expiresAt = new Date();
    expiresAt.setUTCDate(expiresAt.getUTCDate() + expiryResult.days);
  }

  const created = await createApiKey({
    name,
    keyHash: await hashApiKey(fullKey),
    keyPrefix,
    prefix: displayPrefix,
    createdBy: user.id,
    expiresAt,
    allowedIps,
    rateLimitPerMin,
    permissions,
  });

  await logAuditBestEffort(
    user.id,
    AUDIT_ACTIONS.API_KEY_CREATED,
    "ApiKey",
    created.id,
  );

  // Result (incl. the one-time key) is consumed by useActionState; the client
  // refreshes the list after (see useActionFeedback) instead of revalidating
  // the current route, which would drop the returned state in production.
  return {
    ok: true,
    message: translations("keyCreatedMessage", { prefix: displayPrefix }),
    key: fullKey,
  };
}

export async function toggleApiKeyAction(formData: FormData): Promise<void> {
  const actor = await requirePermission(PERMISSIONS.API_MANAGE);
  const { getCurrentUser } = await import("@/lib/auth");

  const keyId = getField(formData, "keyId");
  const disabled = formData.get("disabled") === "true";
  if (!keyId) return;
  const existing = await getApiKeyPermissionsContext(keyId);
  if (
    !existing ||
    !canManageApiKey({
      actorPermissions: actor.permissions,
      key: existing,
    })
  ) {
    return;
  }

  const updatedCount = await setApiKeyDisabled(keyId, disabled);
  if (updatedCount === 0) return;

  const user = await getCurrentUser();
  if (user) {
    await logAuditBestEffort(
      user.id,
      disabled ? AUDIT_ACTIONS.API_KEY_REVOKED : AUDIT_ACTIONS.API_KEY_ENABLED,
      "ApiKey",
      keyId,
    );
  }

  revalidatePath("/admin/api");
}

export async function deleteApiKeyAction(formData: FormData): Promise<void> {
  const actor = await requirePermission(PERMISSIONS.API_MANAGE);
  const { getCurrentUser } = await import("@/lib/auth");

  const keyId = getField(formData, "keyId");
  if (!keyId) return;
  const existing = await getApiKeyDeletionContext(keyId);
  if (
    !existing ||
    !canManageApiKey({
      actorPermissions: actor.permissions,
      key: existing,
    })
  ) {
    return;
  }
  const deletedCount = await deleteApiKeyRecord(keyId);
  if (deletedCount === 0) return;

  const user = await getCurrentUser();
  if (user) {
    await logAuditBestEffort(
      user.id,
      AUDIT_ACTIONS.API_KEY_DELETED,
      "ApiKey",
      keyId,
      undefined,
      existing.name || keyId,
    );
  }

  revalidatePath("/admin/api");
}

export async function saveApiSettingsAction(
  previousState: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  await requirePermission(PERMISSIONS.API_MANAGE);
  const translations = await getTranslations("Admin.api");

  const enabled = formData.get("enabled") === "on";
  const currentlyEnabled = await getApiEnabled();

  await setApiEnabled(enabled);

  const user = await getCurrentUser();
  if (user) {
    await logSettingsChanges(
      user.id,
      "api",
      { enabled: currentlyEnabled },
      { enabled },
      ["enabled"],
    );
  }

  // No revalidatePath: this result is consumed by useActionState. Revalidating
  // the current route races with the returned state in production builds and can
  // drop the success toast. The client refreshes after handling the result.
  return { ok: true, message: translations("success") };
}

export async function saveSchedulingSettings(
  previousState: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  const actor = await requirePermission(PERMISSIONS.SETTINGS_MANAGE);
  const translations = await getTranslations("Admin.scheduling");

  const escalationDays = parseInt(
    getField(formData, "escalationDays") || "3",
    10,
  );
  const defaultDueDays = parseInt(
    getField(formData, "defaultDueDays") || "21",
    10,
  );
  const reminderStr = getField(formData, "reminderDays") || "";

  if (
    isNaN(escalationDays) ||
    escalationDays < 1 ||
    escalationDays > MAX_SCHEDULING_DAYS
  ) {
    return {
      ok: false,
      message: translations("errors.escalationInvalid"),
      field: "escalationDays",
    };
  }
  if (
    isNaN(defaultDueDays) ||
    defaultDueDays < 1 ||
    defaultDueDays > MAX_SCHEDULING_DAYS
  ) {
    return {
      ok: false,
      message: translations("errors.defaultDueInvalid"),
      field: "defaultDueDays",
    };
  }

  const reminderEntries = reminderStr
    .split(",")
    .map((day) => day.trim())
    .filter(Boolean);
  const hasInvalidReminder = reminderEntries.some(
    (entry) =>
      !/^(0|[1-9]\d*)$/.test(entry) ||
      !Number.isSafeInteger(Number(entry)) ||
      Number(entry) > MAX_SCHEDULING_DAYS,
  );
  if (hasInvalidReminder) {
    return {
      ok: false,
      message: translations("errors.remindersInvalid"),
      field: "reminderDays",
    };
  }
  const reminders = reminderEntries.map((entry) => Number(entry));

  let boardPackUpdate: BoardPackSettings | null = null;
  if (formData.has("boardPackConfigured")) {
    if (
      !hasPermission(actor.permissions, PERMISSIONS.ASSESSMENTS_VIEW) ||
      !hasPermission(actor.permissions, PERMISSIONS.VENDORS_VIEW)
    ) {
      return {
        ok: false,
        message: translations("errors.boardPackPermission"),
      };
    }
    const boardPackEnabled = formData.get("boardPackEnabled") === "on";
    const recipients = parseEmailList(
      readFormString(formData, "boardPackRecipients"),
    );
    const invalidRecipients = invalidEmailList(recipients);
    if (boardPackEnabled && recipients.length === 0) {
      return {
        ok: false,
        message: translations("errors.boardPackRecipientsRequired"),
        field: "boardPackRecipients",
      };
    }
    if (invalidRecipients.length > 0) {
      return {
        ok: false,
        message: translations("errors.boardPackRecipientsInvalid", {
          emails: invalidRecipients.join(", "),
        }),
        field: "boardPackRecipients",
      };
    }
    const frequency =
      formData.get("boardPackFrequency") === "weekly" ? "weekly" : "monthly";
    const dayOfWeek = parseInt(
      readFormString(formData, "boardPackDayOfWeek", "1"),
      10,
    );
    const dayOfMonth = parseInt(
      readFormString(formData, "boardPackDayOfMonth", "1"),
      10,
    );
    if (Number.isNaN(dayOfWeek) || dayOfWeek < 0 || dayOfWeek > 6) {
      return {
        ok: false,
        message: translations("errors.boardPackDayInvalid"),
        field: "boardPackDayOfWeek",
      };
    }
    if (Number.isNaN(dayOfMonth) || dayOfMonth < 1 || dayOfMonth > 31) {
      return {
        ok: false,
        message: translations("errors.boardPackDayInvalid"),
        field: "boardPackDayOfMonth",
      };
    }
    boardPackUpdate = {
      enabled: boardPackEnabled,
      recipients: recipients.join(", "),
      frequency,
      dayOfWeek,
      dayOfMonth,
    };
  }

  const { getBoardPackSettings, updateSchedulingSettings } =
    await import("@/lib/settings");

  // Persist only what this tab's form submits. Absent form fields must never
  // fall back to defaults here — each settings tab owns its own save action,
  // so defaults for other tabs' fields would silently reset their values.
  const [currentCron, currentAssessment, currentBoardPack] = await Promise.all([
    getCronSettings(),
    getAssessmentSettings(),
    boardPackUpdate ? getBoardPackSettings() : Promise.resolve(null),
  ]);
  const internalSchedulerEnabled =
    formData.get("internalSchedulerEnabled") === "on";
  const normalizedReminders = reminders.length > 0 ? reminders : [7, 1];
  await updateSchedulingSettings({
    cron: { internalSchedulerEnabled },
    assessment: {
      reminderOffsetDays: normalizedReminders,
      escalationAfterDays: escalationDays,
      defaultDueInDays: defaultDueDays,
    },
    boardPack: boardPackUpdate,
  });

  const user = await getCurrentUser();
  if (user) {
    const before = {
      internalSchedulerEnabled: currentCron.internalSchedulerEnabled,
      reminderOffsetDays: currentAssessment.reminderOffsetDays,
      escalationAfterDays: currentAssessment.escalationAfterDays,
      defaultDueInDays: currentAssessment.defaultDueInDays,
      boardPackEnabled: currentBoardPack?.enabled,
      boardPackRecipients: currentBoardPack?.recipients,
      boardPackFrequency: currentBoardPack?.frequency,
      boardPackDayOfWeek: currentBoardPack?.dayOfWeek,
      boardPackDayOfMonth: currentBoardPack?.dayOfMonth,
    };
    const after = {
      internalSchedulerEnabled,
      reminderOffsetDays: normalizedReminders,
      escalationAfterDays: escalationDays,
      defaultDueInDays: defaultDueDays,
      ...(boardPackUpdate
        ? {
            boardPackEnabled: boardPackUpdate.enabled,
            boardPackRecipients: boardPackUpdate.recipients,
            boardPackFrequency: boardPackUpdate.frequency,
            boardPackDayOfWeek: boardPackUpdate.dayOfWeek,
            boardPackDayOfMonth: boardPackUpdate.dayOfMonth,
          }
        : {}),
    };
    await logSettingsChanges(
      user.id,
      "scheduling",
      before,
      after,
      Object.keys(after),
    );
  }

  return {
    ok: true,
    message: translations("success"),
    reminderOffsetDays: normalizedReminders,
  };
}

export async function saveSignInSecuritySettings(
  previousState: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  await requirePermission(PERMISSIONS.SECURITY_MANAGE);
  const translations = await getTranslations("Admin.signIn");

  const loginRateLimit = parseInt(
    getField(formData, "loginRateLimit") || "10",
    10,
  );
  const sessionTimeoutMinutes = parseInt(
    getField(formData, "sessionTimeoutMinutes") || "30",
    10,
  );

  if (isNaN(loginRateLimit) || loginRateLimit < 1) {
    return {
      ok: false,
      message: translations("errors.loginRateInvalid"),
      field: "loginRateLimit",
    };
  }
  if (
    isNaN(sessionTimeoutMinutes) ||
    (sessionTimeoutMinutes > 0 && sessionTimeoutMinutes < 5) ||
    sessionTimeoutMinutes < 0
  ) {
    return {
      ok: false,
      message: translations("errors.autoLogoutInvalid"),
      field: "sessionTimeoutMinutes",
    };
  }

  const { updateAssessmentSettings } = await import("@/lib/settings");
  const before = await getAssessmentSettings();
  await updateAssessmentSettings({
    loginRateLimitPerMin: loginRateLimit,
    sessionTimeoutMinutes,
  });

  const user = await getCurrentUser();
  if (user) {
    const after = {
      loginRateLimitPerMin: loginRateLimit,
      sessionTimeoutMinutes,
    };
    await logSettingsChanges(
      user.id,
      "sign-in",
      before,
      after,
      Object.keys(after),
    );
  }

  return { ok: true, message: translations("securitySuccess") };
}

export async function saveRateLimitSettings(
  previousState: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  await requirePermission(PERMISSIONS.SETTINGS_MANAGE);
  const translations = await getTranslations("Admin.rateLimits");

  const rateLimitFields = {
    portalPageLoadsPerMin: { default: 30 },
    portalUploadsPerMin: { default: 10 },
    portalSubmitPerMin: { default: 5 },
    portalCommentPerMin: { default: 10 },
    portalPasswordAttemptsPerMin: { default: 5 },
    passwordResetPerMin: { default: 1 },
    breakGlassPerMin: { default: 10 },
  } as const;

  const rateLimits: Record<string, number> = {};
  for (const [field, { default: fallback }] of Object.entries(
    rateLimitFields,
  )) {
    const value = parseInt(getField(formData, field) || String(fallback), 10);
    if (isNaN(value) || value < 1) {
      return {
        ok: false,
        message: translations("errors.minimum", {
          field: translations(`fields.${field}.label`),
        }),
        field,
      };
    }
    rateLimits[field] = value;
  }

  const { updateAssessmentSettings } = await import("@/lib/settings");
  const before = await getAssessmentSettings();
  await updateAssessmentSettings({
    portalPageLoadsPerMin: rateLimits.portalPageLoadsPerMin,
    portalUploadsPerMin: rateLimits.portalUploadsPerMin,
    portalSubmitPerMin: rateLimits.portalSubmitPerMin,
    portalCommentPerMin: rateLimits.portalCommentPerMin,
    portalPasswordAttemptsPerMin: rateLimits.portalPasswordAttemptsPerMin,
    passwordResetPerMin: rateLimits.passwordResetPerMin,
    breakGlassPerMin: rateLimits.breakGlassPerMin,
  });

  const user = await getCurrentUser();
  if (user) {
    await logSettingsChanges(
      user.id,
      "rate-limits",
      before,
      rateLimits,
      Object.keys(rateLimits),
    );
  }

  return { ok: true, message: translations("success") };
}

export async function saveUploadSettings(
  previousState: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  await requirePermission(PERMISSIONS.SETTINGS_MANAGE);
  const translations = await getTranslations("Admin.storage");

  const maxUploadMb = parseInt(getField(formData, "maxUploadMb") || "20", 10);
  if (isNaN(maxUploadMb) || maxUploadMb < 1 || maxUploadMb > MAX_UPLOAD_MB) {
    return {
      ok: false,
      message: translations("errors.maxUploadInvalid"),
      field: "maxUploadMb",
    };
  }

  const requestedExtensions = [
    ...new Set(
      formData
        .getAll("allowedExtensions")
        .map((value) => String(value).trim().toLowerCase()),
    ),
  ];
  const allowedExtensions: UploadExtension[] = [];
  for (const extension of requestedExtensions) {
    if (!isUploadExtension(extension)) {
      return {
        ok: false,
        message: translations("errors.invalidInput"),
        field: "allowedExtensions",
      };
    }
    allowedExtensions.push(extension);
  }
  if (allowedExtensions.length === 0) {
    return {
      ok: false,
      message: translations("errors.extensionsRequired"),
      field: "allowedExtensions",
    };
  }

  const { updateFileSettings } = await import("@/lib/settings");
  const before = await getFileSettings();
  await updateFileSettings({
    maxUploadMb,
    allowedExtensions,
  });

  const user = await getCurrentUser();
  if (user) {
    const after = {
      maxUploadMb,
      allowedExtensions,
    };
    await logSettingsChanges(
      user.id,
      "storage",
      before,
      after,
      Object.keys(after),
    );
  }

  return { ok: true, message: translations("uploadsSuccess") };
}

export async function saveAuditRetentionSettings(
  previousState: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  await requirePermission(PERMISSIONS.SETTINGS_MANAGE);
  const translations = await getTranslations("Admin.audit");

  const auditRetention = parseRetentionDaysInput(
    getField(formData, "auditRetention") || "0",
  );
  if (auditRetention === null) {
    return {
      ok: false,
      message: translations("errors.retentionInvalid"),
      field: "auditRetention",
    };
  }

  const { updateAuditRetention } = await import("@/lib/settings");
  const before = await getAuditRetention();
  await updateAuditRetention(auditRetention);

  const user = await getCurrentUser();
  if (user) {
    await logSettingsChanges(
      user.id,
      "audit",
      { auditRetention: before },
      { auditRetention },
      ["auditRetention"],
    );
  }

  return { ok: true, message: translations("success") };
}

export async function saveEmailLogRetentionSettings(
  previousState: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  await requirePermission(PERMISSIONS.SETTINGS_MANAGE);
  const translations = await getTranslations("Admin.emailTracking");

  const emailLogRetention = parseRetentionDaysInput(
    getField(formData, "emailLogRetention") || "14",
  );
  if (emailLogRetention === null) {
    return {
      ok: false,
      message: translations("errors.retentionInvalid"),
      field: "emailLogRetention",
    };
  }

  const { updateAssessmentSettings } = await import("@/lib/settings");
  const before = await getAssessmentSettings();
  await updateAssessmentSettings({ emailLogRetentionDays: emailLogRetention });

  const user = await getCurrentUser();
  if (user) {
    await logSettingsChanges(
      user.id,
      "email-tracking",
      before,
      { emailLogRetentionDays: emailLogRetention },
      ["emailLogRetentionDays"],
    );
  }

  return { ok: true, message: translations("errors.retentionSaved") };
}

async function finalizeRetriedNotificationLog(
  logId: string,
  claimedAt: Date,
  succeeded: boolean,
): Promise<void> {
  const { finishNotificationLogRetry } = await import("@/lib/db/notifications");
  try {
    await finishNotificationLogRetry(logId, claimedAt, succeeded);
  } catch (error: unknown) {
    console.error(
      "Admin: failed to update retried notification log status:",
      error instanceof Error ? error.message : String(error),
    );
  }
}

export async function retryEmailSendAction(
  previousState: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  await requirePermission(PERMISSIONS.SETTINGS_MANAGE);
  const translations = await getTranslations("Admin.emailTracking");

  const logId = getField(formData, "logId") || "";
  if (!logId) return { ok: false, message: translations("errors.missingLog") };

  const { claimNotificationLogRetry, getEmailLogById } =
    await import("@/lib/db/notifications");
  const { env } = await import("@/lib/env");

  const log = await getEmailLogById(logId);
  if (!log) return { ok: false, message: translations("errors.notFound") };
  if (log.status !== "FAILED" && log.status !== "RETRYING")
    return { ok: false, message: translations("errors.onlyFailed") };
  if (log.type === "RESET") {
    return {
      ok: false,
      message: translations("errors.resetSingleUse"),
    };
  }
  if (log.type === "BOARD_PACK") {
    return {
      ok: false,
      message: translations("errors.boardPackAutoRetry"),
    };
  }
  if (!isEmailRetryable(log.type)) {
    return { ok: false, message: translations("errors.resendFailed") };
  }

  const sentById = (await getCurrentUser())?.id;

  if (log.type === "TEST") {
    const claim = await claimNotificationLogRetry(logId);
    if (!claim) {
      return {
        ok: false,
        message: translations("errors.retryInProgress"),
      };
    }
    const { sendTestEmail } = await import("@/lib/email/mailer");
    const result = await sendTestEmail(
      log.sentTo,
      sentById,
      logId,
      claim,
    ).catch(async (error: unknown) => {
      await finalizeRetriedNotificationLog(logId, claim, false);
      throw error;
    });
    await finalizeRetriedNotificationLog(logId, claim, result.ok);
    if (result.ok) {
      const user = await getCurrentUser();
      if (user)
        await logAuditBestEffort(
          user.id,
          AUDIT_ACTIONS.RETRY_EMAIL_SEND,
          "NotificationLog",
          logId,
        );
      return { ok: true, message: translations("testResent") };
    }
    return { ok: false, message: result.message };
  }

  const { sendEmail } = await import("@/lib/email/mailer");

  const retryTemplateTypes: Record<
    string,
    "invite" | "reminder" | "escalation" | "submission" | "clarification"
  > = {
    INVITE: "invite",
    REMINDER: "reminder",
    ESCALATION: "escalation",
    SUBMISSION: "submission",
    CLARIFICATION: "clarification",
  };
  const type = retryTemplateTypes[log.type];
  if (!type || !log.assessmentId) {
    return { ok: false, message: translations("errors.resendFailed") };
  }

  const assessment = await getAssessmentForEmailRetry(log.assessmentId);
  if (!assessment) {
    return { ok: false, message: translations("errors.resendFailed") };
  }
  const { target, portalToken } = resolveEmailRetryTarget(log.type, assessment);
  if (!isEmailRetryTargetEligible(log.type, target)) {
    return { ok: false, message: translations("errors.resendFailed") };
  }

  const { getOrganizationSettings } = await import("@/lib/settings");
  const { loadMessages } = await import("@/lib/i18n/messages");
  const { createTranslator } = await import("next-intl");
  const organization = await getOrganizationSettings();
  const organizationName = organization.name || "Mitch-Risk";
  const emailMessages = await loadMessages(organization.defaultLocale);
  const emailTranslations = createTranslator({
    locale: organization.defaultLocale,
    messages: emailMessages,
    namespace: "Email",
  });

  const tokens: Record<string, string> = {
    message: emailTranslations("retryMessage"),
    portalPassword: "",
    // Brand placeholder used across templates; without it {{appName}} would
    // reach the recipient verbatim on any template that references it.
    appName: organizationName,
    vendorName: assessment.vendor.name,
    assessmentTitle: assessment.title,
    portalUrl: portalToken
      ? `${env.APP_URL}/portal/${portalToken}`
      : env.APP_URL,
    dueDate: assessment.dueDate
      ? assessment.dueDate.toISOString().slice(0, 10)
      : "",
    reviewerName: assessment.reviewer?.name ?? "Reviewer",
    assessmentUrl: `${env.APP_URL}/assessments/${log.assessmentId}`,
  };

  const claim = await claimNotificationLogRetry(logId);
  if (!claim) {
    return {
      ok: false,
      message: translations("errors.retryInProgress"),
    };
  }
  const result = await sendEmail(log.sentTo, type, tokens, {
    assessmentId: log.assessmentId ?? undefined,
    sentById,
    updateLogId: logId,
    updateLogClaimedAt: claim,
  }).catch(async (error: unknown) => {
    await finalizeRetriedNotificationLog(logId, claim, false);
    throw error;
  });
  await finalizeRetriedNotificationLog(logId, claim, result.ok);

  if (result.ok) {
    if (type === "escalation" && log.assessmentId) {
      try {
        await upsertEscalationNotificationDedupe({
          assessmentId: log.assessmentId,
          sentTo: log.sentTo,
          status: "SENT",
          sentAt: new Date(),
        });
      } catch (updateError: unknown) {
        console.warn(
          "Admin: failed to update escalation notification dedupe:",
          updateError instanceof Error
            ? updateError.message
            : String(updateError),
        );
      }
    }
    if (type === "clarification" && log.assessmentId) {
      try {
        await markClarificationNotificationDedupeSent({
          assessmentId: log.assessmentId,
          sentTo: log.sentTo,
          dedupeKey: log.dedupeKey,
        });
      } catch (updateError: unknown) {
        console.warn(
          "Admin: failed to update clarification notification dedupe:",
          updateError instanceof Error
            ? updateError.message
            : String(updateError),
        );
      }
    }
    if (type === "reminder" && assessment.dueDate) {
      const dueDay = utcDayStartOf(assessment.dueDate);
      const today = utcDayStartOf(new Date());
      const offsetDays = Math.round(
        (dueDay.getTime() - today.getTime()) / 86_400_000,
      );
      if (Number.isInteger(offsetDays) && offsetDays >= 0) {
        try {
          await updateNotificationLogDedupeKey(logId, `${offsetDays}d`);
        } catch (updateError: unknown) {
          console.warn(
            "Admin: failed to tag retried reminder notification log:",
            updateError instanceof Error
              ? updateError.message
              : String(updateError),
          );
        }
      }
    }
    const user = await getCurrentUser();
    if (user)
      await logAuditBestEffort(
        user.id,
        AUDIT_ACTIONS.RETRY_EMAIL_SEND,
        "NotificationLog",
        logId,
      );
    return { ok: true, message: translations("retrySuccess") };
  }

  return {
    ok: false,
    message: translations("errors.resendFailed"),
  };
}

export async function saveStorageSettings(
  _previousState: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  await requirePermission(PERMISSIONS.SETTINGS_MANAGE);
  const translations = await getTranslations("Admin.storage");

  const existing = await getStorageSettings();
  const provider = readFormString(formData, "provider", existing.provider);
  const providedS3Secret =
    provider === "s3" ? readFormString(formData, "s3SecretAccessKey") : "";
  const providedAzureConnectionString =
    provider === "azure"
      ? readFormString(formData, "azureConnectionString")
      : "";
  const readStorageValue = (name: string, fallback: string) =>
    formData.has(name) ? readFormString(formData, name, fallback) : fallback;
  const raw: Record<string, string> = {
    provider,
    s3Bucket: readStorageValue("s3Bucket", existing.s3Bucket),
    s3Region: readStorageValue("s3Region", existing.s3Region),
    s3AccessKeyId: readStorageValue("s3AccessKeyId", existing.s3AccessKeyId),
    s3SecretAccessKey: providedS3Secret,
    azureConnectionString: providedAzureConnectionString,
    azureContainerName: readStorageValue(
      "azureContainerName",
      existing.azureContainerName,
    ),
  };

  if (raw.s3SecretAccessKey === "") {
    raw.s3SecretAccessKey = existing.s3SecretAccessKey;
  }
  if (raw.azureConnectionString === "") {
    raw.azureConnectionString = existing.azureConnectionString;
  }

  const parsed = storageSettingsSchema.safeParse(raw);
  if (!parsed.success) {
    const issueField = parsed.error.issues[0]?.path[0];
    return {
      ok: false,
      message: translations("errors.invalidInput"),
      field: typeof issueField === "string" ? issueField : "provider",
    };
  }

  await updateStorageSettings(parsed.data);

  const user = await getCurrentUser();
  if (user) {
    const before = {
      provider: existing.provider,
      s3Bucket: existing.s3Bucket,
      s3Region: existing.s3Region,
      s3AccessKeyId: existing.s3AccessKeyId,
      azureContainerName: existing.azureContainerName,
    };
    const after = {
      provider: parsed.data.provider,
      s3Bucket: parsed.data.s3Bucket,
      s3Region: parsed.data.s3Region,
      s3AccessKeyId: parsed.data.s3AccessKeyId,
      azureContainerName: parsed.data.azureContainerName,
    };
    const extraChangedFields: string[] = [];
    if (providedS3Secret) extraChangedFields.push("s3SecretAccessKey");
    if (providedAzureConnectionString) {
      extraChangedFields.push("azureConnectionString");
    }
    await logSettingsChanges(
      user.id,
      "storage",
      before,
      after,
      Object.keys(after),
      extraChangedFields,
    );
  }

  return { ok: true, message: translations("success") };
}

export async function testStorageConnectionAction(
  _previousState: SettingsActionState,
  _formData: FormData,
): Promise<SettingsActionState> {
  const user = await requirePermission(PERMISSIONS.SETTINGS_MANAGE);
  const translations = await getTranslations("Admin.storage");
  const savedSettings = await getStorageSettings();
  const probeKey = toManagedStorageKey(`healthcheck/probe-${Date.now()}.txt`);
  const payload = Buffer.from("mitch-risk storage probe");
  let probeSaved = false;
  let result: { ok: boolean; message: string };

  try {
    await storage.save(probeKey, payload);
    probeSaved = true;
    const readBack = Buffer.from(await storage.read(probeKey));
    result = readBack.equals(payload)
      ? { ok: true, message: translations("errors.testOk") }
      : { ok: false, message: translations("errors.testMismatch") };
  } catch (error: unknown) {
    const detail = error instanceof Error ? error.message : String(error);
    console.error("Storage connection test failed:", detail);
    result = {
      ok: false,
      message: translations("errors.testFailed"),
    };
  } finally {
    if (probeSaved) {
      await storage.delete(probeKey).catch(() => undefined);
    }
  }

  await saveStorageTestResult({
    ok: result.ok,
    testedAt: new Date().toISOString(),
    provider: savedSettings.provider,
  });
  await logAuditBestEffort(
    user.id,
    AUDIT_ACTIONS.UPDATE_SETTINGS,
    "Setting",
    "storage.test",
    { ok: result.ok },
  );
  return { ...result, refresh: true };
}

export type WebhookActionState =
  | { ok?: boolean; message?: string; field?: string; secret?: string }
  | undefined;

function isWebhookEvent(value: string): value is WebhookEvent {
  return (WEBHOOK_EVENT_VALUES as readonly string[]).includes(value);
}

function isWebhookPlatform(value: string): value is WebhookPlatform {
  return (WEBHOOK_PLATFORM_VALUES as readonly string[]).includes(value);
}

export async function createWebhookAction(
  _previousState: WebhookActionState,
  formData: FormData,
): Promise<WebhookActionState> {
  const user = await requirePermission(PERMISSIONS.WEBHOOKS_MANAGE);
  const translations = await getTranslations("Admin.webhooks");

  if (!canManageWebhookData(user.permissions)) {
    return { ok: false, message: translations("errors.invalidInput") };
  }

  const url = getField(formData, "url");
  const name = getField(formData, "name")?.trim() || "";
  const platform = getField(formData, "platform") || "GENERIC";
  const events = formData.getAll("events").map(String);

  if (!url) {
    return {
      ok: false,
      message: translations("errors.urlRequired"),
      field: "url",
    };
  }

  if (url.length > 500) {
    return {
      ok: false,
      message: translations("errors.urlTooLong"),
      field: "url",
    };
  }
  if (name.length > 100) {
    return {
      ok: false,
      message: translations("errors.nameTooLong"),
      field: "name",
    };
  }

  const targetValidation = await validateWebhookTargetWithDns(url);
  if (!targetValidation.ok) {
    return {
      ok: false,
      message: translations(`errors.${targetValidation.code}`),
      field: "url",
    };
  }

  if (!isWebhookPlatform(platform)) {
    return {
      ok: false,
      message: translations("errors.unknownPlatform"),
      field: "platform",
    };
  }
  const validEvents = [...new Set(events.filter(isWebhookEvent))];
  if (validEvents.length === 0) {
    return {
      ok: false,
      message: translations("errors.eventRequired"),
      field: "events",
    };
  }

  const providedSecret =
    platform === "GENERIC" ? getField(formData, "secret").trim() : "";
  if (
    providedSecret.length > 0 &&
    (providedSecret.length < 32 ||
      providedSecret.length > 256 ||
      /\s/.test(providedSecret))
  ) {
    return {
      ok: false,
      message: translations("errors.invalidSecret"),
      field: "secret",
    };
  }
  const secret = providedSecret || randomBytes(32).toString("hex");

  const created = await createWebhookEndpoint({
    url,
    name,
    secret,
    events: validEvents as WebhookEvent[],
    platform: platform as WebhookPlatform,
  });

  if (user) {
    await logAuditBestEffort(
      user.id,
      AUDIT_ACTIONS.CREATE_WEBHOOK,
      "Webhook",
      created.id,
      undefined,
      webhookEndpointDisplayName(created.name),
    );
  }

  return {
    ok: true,
    message: translations("success"),
    ...(platform === "GENERIC" ? { secret } : {}),
  };
}

export async function deleteWebhookAction(formData: FormData) {
  const user = await requirePermission(PERMISSIONS.WEBHOOKS_MANAGE);
  if (!canManageWebhookData(user.permissions)) {
    return;
  }
  const webhookId = getField(formData, "webhookId");

  if (!webhookId) return;

  let deleted;
  try {
    deleted = await deleteWebhookEndpoint(webhookId);
  } catch (error: unknown) {
    if (isPrismaNotFoundOrReferenceError(error)) return;
    throw error;
  }

  if (user) {
    await logAuditBestEffort(
      user.id,
      AUDIT_ACTIONS.DELETE_WEBHOOK,
      "Webhook",
      webhookId,
      undefined,
      webhookEndpointDisplayName(deleted.name),
    );
  }

  revalidatePath("/admin/webhooks");
}

export async function toggleWebhookAction(formData: FormData) {
  const user = await requirePermission(PERMISSIONS.WEBHOOKS_MANAGE);
  if (!canManageWebhookData(user.permissions)) {
    return;
  }
  const webhookId = getField(formData, "webhookId");
  const enabled = getField(formData, "enabled") === "true";

  if (!webhookId) return;

  try {
    await toggleWebhookEndpoint(webhookId, enabled);
  } catch (error: unknown) {
    if (isPrismaNotFoundOrReferenceError(error)) return;
    throw error;
  }

  if (user) {
    await logAuditBestEffort(
      user.id,
      enabled ? AUDIT_ACTIONS.ENABLE_WEBHOOK : AUDIT_ACTIONS.DISABLE_WEBHOOK,
      "Webhook",
      webhookId,
    );
  }

  revalidatePath("/admin/webhooks");
}

export async function fetchAuditLogsAction(filters: {
  action?: string;
  userId?: string;
  fromDate?: string;
  toDate?: string;
  page?: number;
  pageSize?: number;
}) {
  await requirePermission(PERMISSIONS.AUDIT_VIEW);
  const safeFilters = parseAuditLogFilters(filters);
  return listAuditLogs({
    action: safeFilters.action || undefined,
    userId: safeFilters.userId || undefined,
    fromDate: safeFilters.fromDate || undefined,
    toDate: safeFilters.toDate || undefined,
    page: safeFilters.page,
    pageSize: safeFilters.pageSize,
  });
}

export async function fetchEmailLogsAction(filters: {
  status?: string;
  type?: string;
  recipient?: string;
  fromDate?: string;
  toDate?: string;
  page?: number;
  pageSize?: number;
}) {
  await requirePermission(PERMISSIONS.SETTINGS_MANAGE);
  const safeFilters = parseEmailLogFilters(filters);
  return listEmailLogs({
    status: safeFilters.status || undefined,
    type: safeFilters.type || undefined,
    recipient: safeFilters.recipient || undefined,
    fromDate: safeFilters.fromDate || undefined,
    toDate: safeFilters.toDate || undefined,
    page: safeFilters.page,
    pageSize: safeFilters.pageSize,
  });
}
