import { z } from "zod";

import {
  BORDER_RADIUS_MAX,
  BORDER_RADIUS_MIN,
  DEFAULT_BORDER_RADIUS,
} from "@/lib/appearance-defaults";
import { LOCALES, defaultLocale as fallbackLocale } from "@/lib/i18n/config";
import {
  DEFAULT_UPLOAD_EXTENSIONS,
  MAX_UPLOAD_MB,
  UPLOAD_EXTENSIONS,
} from "@/lib/upload-limits";

export const organizationSettingsSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Organization name is required")
    .default("mitch-risk"),
  supportEmail: z
    .union([z.literal(""), z.email("Enter a valid email address")])
    .default(""),
  defaultLocale: z.enum(LOCALES).default(fallbackLocale),
});

export type OrganizationSettings = z.infer<typeof organizationSettingsSchema>;

export const emailSettingsSchema = z.object({
  smtpHost: z.string().default(""),
  smtpPort: z.coerce.number().int().min(1).max(65535).default(587),
  smtpUser: z.string().default(""),
  fromAddress: z
    .union([z.literal(""), z.email("Enter a valid email address")])
    .default(""),
  fromName: z.string().default("mitch-risk"),
  smtpPassword: z.string().trim().default(""),
});

export type EmailSettings = z.infer<typeof emailSettingsSchema>;

export const fileSettingsSchema = z.object({
  maxUploadMb: z.coerce
    .number()
    .int()
    .min(1)
    .default(20)
    // Older deployments may have stored a value above the Server Action
    // ceiling; clamp on read so the storage page and uploads keep working.
    .transform((value) => Math.min(value, MAX_UPLOAD_MB)),
  allowedExtensions: z
    .array(z.enum(UPLOAD_EXTENSIONS))
    .default([...DEFAULT_UPLOAD_EXTENSIONS])
    .catch([...DEFAULT_UPLOAD_EXTENSIONS])
    .transform((extensions) =>
      extensions.length > 0 ? extensions : [...DEFAULT_UPLOAD_EXTENSIONS],
    ),
});

export type FileSettings = z.infer<typeof fileSettingsSchema>;

export const scoringSettingsSchema = z.object({
  riskWeights: z
    .object({
      CRITICAL: z.number(),
      HIGH: z.number(),
      MEDIUM: z.number(),
      LOW: z.number(),
    })
    .catch({ CRITICAL: 10, HIGH: 6, MEDIUM: 3, LOW: 1 }),
  ragThresholds: z
    .object({ amber: z.number(), green: z.number() })
    .catch({ amber: 0.6, green: 0.85 }),
  // Note: not-applicable responses are always excluded from scoring
  // denominators by design; there is no toggle for this.
});

export type ScoringSettings = z.infer<typeof scoringSettingsSchema>;

export const MAX_SCHEDULING_DAYS = 3650;
export const MAX_RETENTION_DAYS = 3650;

export function clampRetentionDays(value: number): number {
  if (!Number.isFinite(value) || value < 0) {
    return 0;
  }
  return Math.min(Math.trunc(value), MAX_RETENTION_DAYS);
}

export const DEFAULT_PORTAL_PAGE_LOADS_PER_MIN = 30;
export const DEFAULT_PORTAL_UPLOADS_PER_MIN = 10;
export const DEFAULT_TRUST_CENTER_DOWNLOADS_PER_MIN = 30;

export const assessmentSettingsSchema = z.object({
  defaultDueInDays: z.coerce
    .number()
    .int()
    .min(1)
    .default(21)
    .transform((value) => Math.min(value, MAX_SCHEDULING_DAYS)),
  reminderOffsetDays: z
    .array(
      z.coerce
        .number()
        .int()
        .min(0)
        .transform((value) => Math.min(value, MAX_SCHEDULING_DAYS)),
    )
    .default([7, 1]),
  escalationAfterDays: z.coerce
    .number()
    .int()
    .min(1)
    .default(3)
    .transform((value) => Math.min(value, MAX_SCHEDULING_DAYS)),
  loginRateLimitPerMin: z.coerce.number().int().min(1).default(10),
  emailLogRetentionDays: z.coerce
    .number()
    .default(14)
    .transform(clampRetentionDays),
  sessionTimeoutMinutes: z.coerce.number().int().min(0).default(30),
  // Per-minute rate limits (see lib/rate-limit.ts). Configurable so admins can
  // loosen/tighten abuse protection without a redeploy.
  portalPageLoadsPerMin: z.coerce
    .number()
    .int()
    .min(1)
    .default(DEFAULT_PORTAL_PAGE_LOADS_PER_MIN),
  portalUploadsPerMin: z.coerce
    .number()
    .int()
    .min(1)
    .default(DEFAULT_PORTAL_UPLOADS_PER_MIN),
  portalSubmitPerMin: z.coerce.number().int().min(1).default(5),
  portalCommentPerMin: z.coerce.number().int().min(1).default(10),
  portalPasswordAttemptsPerMin: z.coerce.number().int().min(1).default(5),
  passwordResetPerMin: z.coerce.number().int().min(1).default(1),
  breakGlassPerMin: z.coerce.number().int().min(1).default(10),
});

export type AssessmentSettings = z.infer<typeof assessmentSettingsSchema>;

export const emailTemplateSchema = z.object({
  inviteSubject: z
    .string()
    .default("Security questionnaire: {{assessmentTitle}}"),
  inviteBody: z
    .string()
    .default(
      "{{vendorName}}, you have been asked to complete the security questionnaire: {{assessmentTitle}}. Please submit by {{dueDate}}.\n\nOpen: {{portalUrl}}\n\nNo login is required. You can save your progress and return later using the same link.",
    ),
  reminderSubject: z
    .string()
    .default("Reminder: {{assessmentTitle}} due {{dueDate}}"),
  reminderBody: z
    .string()
    .default(
      "{{vendorName}}, this is a reminder to complete your security questionnaire: {{assessmentTitle}}. It is due by {{dueDate}}.\n\nOpen: {{portalUrl}}",
    ),
  escalationSubject: z
    .string()
    .default("Overdue: {{assessmentTitle}} — {{vendorName}}"),
  escalationBody: z
    .string()
    .default(
      "{{reviewerName}}, the questionnaire {{assessmentTitle}} sent to {{vendorName}} is now overdue.\n\nView the assessment: {{assessmentUrl}}",
    ),
  submissionSubject: z
    .string()
    .default("{{vendorName}} submitted {{assessmentTitle}} for review"),
  submissionBody: z
    .string()
    .default(
      "{{reviewerName}}, {{vendorName}} has submitted their security questionnaire: {{assessmentTitle}}.\n\nView the assessment: {{assessmentUrl}}",
    ),
  clarificationSubject: z
    .string()
    .default("More information needed: {{assessmentTitle}}"),
  clarificationBody: z
    .string()
    .default(
      "{{vendorName}}, your security questionnaire {{assessmentTitle}} has been sent back for more information.\n\n{{message}}\n\nPlease review the requested items and resubmit: {{portalUrl}}\n\nYour previous answers have been saved.",
    ),
  resetSubject: z.string().default("Password reset"),
  resetBody: z
    .string()
    .default(
      "A password reset was requested for your {{appName}} account.\n\nClick here to reset your password: {{resetUrl}}\n\nThis link expires in {{expiresIn}}.",
    ),
  expirySubject: z
    .string()
    .default("Expiring soon: {{itemName}} for {{vendorName}}"),
  expiryBody: z
    .string()
    .default(
      "{{itemName}} for {{vendorName}} expires on {{expiresDate}}.\n\nReview the vendor and arrange a re-assessment or renewal: {{vendorUrl}}",
    ),
  invitePasswordSubject: z
    .string()
    .default("Security questionnaire: {{assessmentTitle}}"),
  invitePasswordBody: z
    .string()
    .default(
      "{{vendorName}}, you have been asked to complete the security questionnaire: {{assessmentTitle}}. Please submit by {{dueDate}}.\n\nThis questionnaire is password protected.\nYour password: {{portalPassword}}\n\nOpen: {{portalUrl}}\n\nYour answers are saved automatically. You can close this page and return using the same link at any time.",
    ),
});

export type EmailTemplateSettings = z.infer<typeof emailTemplateSchema>;

export const updateSettingsSchema = z.object({
  enabled: z.boolean().default(true),
  latestVersion: z.string().default(""),
  releaseUrl: z.string().default(""),
  checkedAt: z.string().default(""),
  lastError: z.string().default(""),
});

export type UpdateSettings = z.infer<typeof updateSettingsSchema>;

export const ssoSettingsSchema = z.object({
  entraIdEnabled: z.boolean().default(false),
  entraIdClientId: z.string().default(""),
  googleEnabled: z.boolean().default(false),
  googleClientId: z.string().default(""),
  oidcEnabled: z.boolean().default(false),
  oidcName: z.string().default(""),
  oidcIssuer: z.string().default(""),
  oidcClientId: z.string().default(""),
  autoProvisionRoleId: z.string().default(""),
  allowedDomain: z.string().default(""),
  disableLocalAuth: z.boolean().default(false),
});

export type SsoSettings = z.infer<typeof ssoSettingsSchema>;

export const appearanceSettingsSchema = z.object({
  primaryHex: z.string().default(""),
  secondaryHex: z.string().default(""),
  // Some older rows stored the key JSON-string-encoded (wrapped in literal
  // double quotes), which made the orphan sweep treat the real logo file as
  // unreferenced and delete it. Normalise on read.
  logoKey: z
    .string()
    .default("")
    .transform((value) => value.replace(/^"+|"+$/g, "")),
  borderRadius: z.coerce
    .number()
    .min(BORDER_RADIUS_MIN)
    .max(BORDER_RADIUS_MAX)
    .default(DEFAULT_BORDER_RADIUS),
  pageWidth: z.enum(["constrained", "wide", "full"]).default("constrained"),
});

export type AppearanceSettings = z.infer<typeof appearanceSettingsSchema>;

export const storageSettingsFieldsSchema = z.object({
  provider: z.enum(["local", "s3", "azure"]).default("local"),
  s3Bucket: z.string().default(""),
  s3Region: z.string().default(""),
  s3AccessKeyId: z.string().default(""),
  s3SecretAccessKey: z.string().default(""),
  azureConnectionString: z.string().default(""),
  azureContainerName: z.string().default(""),
});

export const storageSettingsSchema = storageSettingsFieldsSchema.superRefine(
  (settings, context) => {
    if (settings.provider === "s3") {
      for (const field of [
        "s3Bucket",
        "s3Region",
        "s3AccessKeyId",
        "s3SecretAccessKey",
      ] as const) {
        if (settings[field].trim() === "") {
          context.addIssue({
            code: "custom",
            path: [field],
            message: "Required for S3 storage.",
          });
        }
      }
    }
    if (settings.provider === "azure") {
      for (const field of [
        "azureConnectionString",
        "azureContainerName",
      ] as const) {
        if (settings[field].trim() === "") {
          context.addIssue({
            code: "custom",
            path: [field],
            message: "Required for Azure Blob storage.",
          });
        }
      }
    }
  },
);

export type StorageSettings = z.infer<typeof storageSettingsSchema>;

export const cronSettingsSchema = z.object({
  internalSchedulerEnabled: z.boolean().default(true),
});

export type CronSettings = z.infer<typeof cronSettingsSchema>;

export const boardPackSettingsSchema = z.object({
  enabled: z.boolean().default(false),
  recipients: z.string().default(""),
  frequency: z.enum(["weekly", "monthly"]).default("monthly"),
  dayOfWeek: z.coerce.number().int().min(0).max(6).default(1),
  dayOfMonth: z.coerce.number().int().min(1).max(31).default(1),
});

export type BoardPackSettings = z.infer<typeof boardPackSettingsSchema>;

export const trustCenterSettingsSchema = z.object({
  enabled: z.boolean().default(false),
  intro: z.string().default(""),
  // Empty falls back to organization.supportEmail on the public page.
  contactEmail: z
    .union([z.literal(""), z.email("Enter a valid email address")])
    .default(""),
  includeInInvites: z.boolean().default(false),
  // Public-page and download abuse protection (per IP, per minute).
  pageLoadsPerMin: z.coerce.number().int().min(1).default(30),
  downloadsPerMin: z.coerce
    .number()
    .int()
    .min(1)
    .default(DEFAULT_TRUST_CENTER_DOWNLOADS_PER_MIN),
});

export type TrustCenterSettings = z.infer<typeof trustCenterSettingsSchema>;
