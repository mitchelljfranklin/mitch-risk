import { cache } from "react";

import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { verifyBreakGlassToken } from "@/lib/break-glass";
import { clearRateLimitConfigCache } from "@/lib/rate-limit-config";
import { type Prisma } from "../../prisma/generated/prisma/client";
import {
  type AppSettingEntry,
  claimBreakGlassConsumption,
  getAppSettingRow,
  getAppSettingRowsByKeys,
  persistAppSettingEntries,
  readCategoryRows,
  upsertAppSetting,
} from "@/lib/db/app-settings";
export {
  completeScoringRescore,
  updateScoringSettingsWithRescoreState,
} from "@/lib/db/app-settings";

import {
  type AssessmentSettings,
  type EmailSettings,
  type EmailTemplateSettings,
  type FileSettings,
  type OrganizationSettings,
  type ScoringSettings,
  type SsoSettings,
  type AppearanceSettings,
  type StorageSettings,
  type CronSettings,
  type BoardPackSettings,
  type TrustCenterSettings,
  type UpdateSettings,
  assessmentSettingsSchema,
  boardPackSettingsSchema,
  clampRetentionDays,
  emailSettingsSchema,
  emailTemplateSchema,
  fileSettingsSchema,
  organizationSettingsSchema,
  scoringSettingsSchema,
  ssoSettingsSchema,
  appearanceSettingsSchema,
  storageSettingsFieldsSchema,
  cronSettingsSchema,
  trustCenterSettingsSchema,
  updateSettingsSchema,
} from "./schema";

function makeKey(category: string, field: string): string {
  return `${category}.${field}`;
}

const NO_SECRETS = new Set<string>();

function categoryRecordFromRows(
  category: string,
  rows: { key: string; value: unknown }[],
): Record<string, unknown> {
  const record: Record<string, unknown> = {};
  const prefix = `${category}.`;

  for (const row of rows) {
    const field = row.key.startsWith(prefix)
      ? row.key.slice(prefix.length)
      : row.key;
    record[field] = row.value;
  }

  return record;
}

async function readCategoryRecord(
  category: string,
  client?: Prisma.TransactionClient,
): Promise<Record<string, unknown>> {
  const rows = await readCategoryRows(category, client);
  return categoryRecordFromRows(category, rows);
}

function buildCategoryOperations(
  category: string,
  values: Record<string, unknown>,
  secretFields: ReadonlySet<string>,
): AppSettingEntry[] {
  const operations: AppSettingEntry[] = [];
  for (const [field, rawValue] of Object.entries(values)) {
    const isSecret = secretFields.has(field);

    if (isSecret && (typeof rawValue !== "string" || rawValue.length === 0)) {
      continue;
    }

    const storedValue = (
      isSecret ? encryptSecret(rawValue as string) : rawValue
    ) as Prisma.InputJsonValue;
    operations.push({
      key: makeKey(category, field),
      category,
      value: storedValue,
      isSecret,
    });
  }
  return operations;
}

type CategoryWrite = {
  category: string;
  values: Record<string, unknown>;
  secretFields: ReadonlySet<string>;
};

async function persistCategories(writes: CategoryWrite[]): Promise<void> {
  const entries = writes.flatMap((write) =>
    buildCategoryOperations(write.category, write.values, write.secretFields),
  );
  await persistAppSettingEntries(entries);
}

async function persistCategory(
  category: string,
  values: Record<string, unknown>,
  secretFields: ReadonlySet<string>,
): Promise<void> {
  await persistCategories([{ category, values, secretFields }]);
}

export const getOrganizationSettings = cache(
  async (): Promise<OrganizationSettings> => {
    const record = await readCategoryRecord("organization");
    if (typeof record.name === "string") {
      const trimmedName = record.name.trim();
      if (trimmedName === "") {
        delete record.name;
      } else {
        record.name = trimmedName;
      }
    }
    return organizationSettingsSchema.parse(record);
  },
);

export async function updateOrganizationSettings(
  input: OrganizationSettings,
): Promise<void> {
  await persistCategory("organization", input, NO_SECRETS);
}

const EMAIL_SECRET_FIELDS: ReadonlySet<string> = new Set(["smtpPassword"]);

export type EmailSettingsView = Omit<EmailSettings, "smtpPassword"> & {
  smtpPasswordConfigured: boolean;
};

export async function getEmailSettings(): Promise<EmailSettingsView> {
  const record = await readCategoryRecord("email");
  const storedPassword =
    typeof record.smtpPassword === "string" ? record.smtpPassword : "";
  const decryptedPassword = storedPassword
    ? safeDecryptSecret(storedPassword, "email.smtpPassword")
    : null;
  const smtpPasswordConfigured = Boolean(decryptedPassword?.trim());
  const parsed = emailSettingsSchema.parse({ ...record, smtpPassword: "" });

  return {
    smtpHost: parsed.smtpHost,
    smtpPort: parsed.smtpPort,
    smtpUser: parsed.smtpUser,
    fromAddress: parsed.fromAddress,
    fromName: parsed.fromName,
    smtpPasswordConfigured,
  };
}

export async function updateEmailSettings(input: EmailSettings): Promise<void> {
  const parsed = emailSettingsSchema.parse(input);
  await persistCategory("email", parsed, EMAIL_SECRET_FIELDS);
}

export async function getFileSettings(): Promise<FileSettings> {
  const record = await readCategoryRecord("files");
  return fileSettingsSchema.parse(record);
}

// A stored secret that can't be decrypted (almost always because
// APP_ENCRYPTION_KEY changed) must degrade gracefully — SSO/email stop working
// and it's logged — rather than throw and 500 every page that reads a secret.
function safeDecryptSecret(value: string, settingKey: string): string | null {
  try {
    return decryptSecret(value);
  } catch (error) {
    console.error(
      `[settings] failed to decrypt "${settingKey}" — has APP_ENCRYPTION_KEY changed? Re-save this secret to fix.`,
      error instanceof Error ? error.message : String(error),
    );
    return null;
  }
}

export async function getEmailSecret(): Promise<string | null> {
  const key = "email.smtpPassword";
  const row = await getAppSettingRow(key);
  if (!row || typeof row.value !== "string" || row.value.length === 0) {
    return null;
  }
  const decrypted = safeDecryptSecret(row.value, key);
  return decrypted && decrypted.trim().length > 0 ? decrypted : null;
}

export type SsoSecrets = {
  entraId: string | null;
  google: string | null;
  oidc: string | null;
};

const SSO_SECRET_FIELDS: ReadonlySet<string> = new Set([
  "entraIdClientSecret",
  "googleClientSecret",
  "oidcClientSecret",
]);

const SSO_SECRET_PROVIDER_BY_KEY: Record<string, keyof SsoSecrets> = {
  "sso.entraIdClientSecret": "entraId",
  "sso.googleClientSecret": "google",
  "sso.oidcClientSecret": "oidc",
};

export async function getSsoSecrets(): Promise<SsoSecrets> {
  const rows = await getAppSettingRowsByKeys(
    Object.keys(SSO_SECRET_PROVIDER_BY_KEY),
  );

  const result: SsoSecrets = { entraId: null, google: null, oidc: null };
  for (const row of rows) {
    const provider = SSO_SECRET_PROVIDER_BY_KEY[row.key];
    if (!provider) continue;
    if (typeof row.value !== "string" || row.value.length === 0) continue;
    const decrypted = safeDecryptSecret(row.value, row.key);
    if (decrypted && decrypted.trim().length > 0) {
      result[provider] = decrypted.trim();
    }
  }
  return result;
}

export async function getSsoSecret(provider: string): Promise<string | null> {
  if (provider !== "entraId" && provider !== "google" && provider !== "oidc") {
    return null;
  }
  const secrets = await getSsoSecrets();
  return secrets[provider];
}

export async function persistSsoSecrets(input: {
  entraIdClientSecret?: string;
  googleClientSecret?: string;
  oidcClientSecret?: string;
}): Promise<void> {
  await persistCategory(
    "sso",
    input as Record<string, unknown>,
    SSO_SECRET_FIELDS,
  );
}

export async function getSsoSecretConfigured(): Promise<{
  entraId: boolean;
  google: boolean;
  oidc: boolean;
}> {
  const secrets = await getSsoSecrets();
  return {
    entraId: Boolean(secrets.entraId),
    google: Boolean(secrets.google),
    oidc: Boolean(secrets.oidc),
  };
}

async function readScoringSettings(): Promise<ScoringSettings> {
  const record = await readCategoryRecord("scoring");
  return scoringSettingsSchema.parse(record);
}

// Request-scoped cache: scoring settings are read on every score/compliance
// path (often several times per request), so dedupe like the sibling getters.
export const getScoringSettings = cache(readScoringSettings);

export async function getScoringSettingsUncached(): Promise<ScoringSettings> {
  return readScoringSettings();
}

export async function updateScoringSettings(
  input: ScoringSettings,
): Promise<void> {
  await persistCategory(
    "scoring",
    input as unknown as Record<string, unknown>,
    NO_SECRETS,
  );
}

export async function getScoringRescorePending(): Promise<boolean> {
  const record = await readCategoryRecord("scoring");
  return record.rescorePending === true;
}

export async function setScoringRescorePending(
  pending: boolean,
): Promise<void> {
  await persistCategory("scoring", { rescorePending: pending }, NO_SECRETS);
}

export async function getAssessmentSettings(): Promise<AssessmentSettings> {
  const record = await readCategoryRecord("assessments");
  return assessmentSettingsSchema.parse(record);
}

export async function getUpdateSettings(): Promise<UpdateSettings> {
  const record = await readCategoryRecord("updates");
  return updateSettingsSchema.parse(record);
}

export async function updateUpdateSettings(
  input: Partial<UpdateSettings>,
): Promise<void> {
  const updates: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (value !== undefined) {
      updates[key] = value;
    }
  }
  if (Object.keys(updates).length === 0) {
    return;
  }
  await persistCategory("updates", updates, NO_SECRETS);
}

const EMAIL_TEMPLATE_CATEGORY = "email.template";

export async function getEmailTemplateSettings(): Promise<EmailTemplateSettings> {
  const record = await readCategoryRecord(EMAIL_TEMPLATE_CATEGORY);
  return emailTemplateSchema.parse(record);
}

export async function updateEmailTemplateFields(
  fields: Partial<Record<keyof EmailTemplateSettings, string>>,
): Promise<void> {
  await persistCategory(
    EMAIL_TEMPLATE_CATEGORY,
    fields as Record<string, unknown>,
    NO_SECRETS,
  );
}

const BREAK_GLASS_KEY = "sso.breakGlassHash";
const BREAK_GLASS_EXPIRY_HOURS = 24;

export async function setBreakGlassHash(hash: string): Promise<void> {
  const value = {
    hash,
    expiresAt: new Date(
      Date.now() + BREAK_GLASS_EXPIRY_HOURS * 60 * 60 * 1000,
    ).toISOString(),
    consumed: false,
  };
  await upsertAppSetting({
    key: BREAK_GLASS_KEY,
    category: "sso",
    value: value as Prisma.InputJsonValue,
  });
}

export async function getBreakGlassHash(): Promise<string | null> {
  const row = await getAppSettingRow(BREAK_GLASS_KEY);
  if (!row || !row.value || typeof row.value !== "object") return null;
  const value = row.value as Record<string, unknown>;
  const hash = value.hash as string | undefined;
  const expiresAt = value.expiresAt as string | undefined;
  const consumed = value.consumed as boolean | undefined;
  if (!hash || consumed || !expiresAt) return null;
  if (new Date(expiresAt) <= new Date()) return null;
  return hash;
}

export async function consumeBreakGlassToken(
  rawToken: string,
): Promise<boolean> {
  if (!rawToken) return false;
  const row = await getAppSettingRow(BREAK_GLASS_KEY);
  if (!row || !row.value || typeof row.value !== "object") return false;

  const value = row.value as Record<string, unknown>;
  const hash = value.hash as string | undefined;
  const expiresAt = value.expiresAt as string | undefined;
  const consumed = value.consumed as boolean | undefined;
  if (!hash || consumed || !expiresAt) return false;
  if (new Date(expiresAt) <= new Date()) return false;
  if (!(await verifyBreakGlassToken(rawToken, hash))) return false;

  return claimBreakGlassConsumption({ hash, expiresAt, value });
}

export async function getSsoSettings(
  client?: Prisma.TransactionClient,
): Promise<SsoSettings> {
  const record = await readCategoryRecord("sso", client);
  return ssoSettingsSchema.parse(record);
}

export async function updateSsoSettings(input: SsoSettings): Promise<void> {
  await persistCategory(
    "sso",
    input as unknown as Record<string, unknown>,
    NO_SECRETS,
  );
}

export async function updateSsoSettingsWithSecrets(
  input: SsoSettings,
  secrets: {
    entraIdClientSecret?: string;
    googleClientSecret?: string;
    oidcClientSecret?: string;
  },
): Promise<void> {
  await persistCategories([
    {
      category: "sso",
      values: input as unknown as Record<string, unknown>,
      secretFields: NO_SECRETS,
    },
    {
      category: "sso",
      values: secrets as Record<string, unknown>,
      secretFields: SSO_SECRET_FIELDS,
    },
  ]);
}

export const getAppearanceSettings = cache(
  async (): Promise<AppearanceSettings> => {
    const record = await readCategoryRecord("appearance");
    return appearanceSettingsSchema.parse(record);
  },
);

export async function updateAppearanceSettings(
  input: AppearanceSettings,
): Promise<void> {
  await persistCategory(
    "appearance",
    input as unknown as Record<string, unknown>,
    NO_SECRETS,
  );
}

const STORAGE_SECRET_FIELDS: ReadonlySet<string> = new Set([
  "s3SecretAccessKey",
  "azureConnectionString",
]);

export const getStorageSettings = cache(async (): Promise<StorageSettings> => {
  const record = await readCategoryRecord("storage");
  const parsed = storageSettingsFieldsSchema.parse(record);

  if (parsed.s3SecretAccessKey) {
    parsed.s3SecretAccessKey =
      safeDecryptSecret(parsed.s3SecretAccessKey, "s3SecretAccessKey") ?? "";
  }
  if (parsed.azureConnectionString) {
    parsed.azureConnectionString =
      safeDecryptSecret(
        parsed.azureConnectionString,
        "azureConnectionString",
      ) ?? "";
  }

  return parsed;
});

export type StorageSettingsView = Omit<
  StorageSettings,
  "s3SecretAccessKey" | "azureConnectionString"
> & {
  s3SecretConfigured: boolean;
  azureConnectionStringConfigured: boolean;
};

// Safe-for-client view of storage settings mirroring getEmailSettings():
// decrypted secrets never leave the server; only presence booleans do.
// The full secrets are re-read inside lib/storage when connections are made.
export async function getStorageSettingsView(): Promise<StorageSettingsView> {
  const record = await readCategoryRecord("storage");
  const parsed = storageSettingsFieldsSchema.parse(record);
  const resolveSecretPresence = (
    field: string,
  ): { stored: string; configured: boolean } => {
    const raw = record[field];
    const stored =
      typeof raw === "string" && raw.length > 0
        ? (safeDecryptSecret(raw, field) ?? "")
        : "";
    return { stored, configured: stored.length > 0 };
  };
  const s3 = resolveSecretPresence("s3SecretAccessKey");
  const azure = resolveSecretPresence("azureConnectionString");

  return {
    provider: parsed.provider,
    s3Bucket: parsed.s3Bucket,
    s3Region: parsed.s3Region,
    s3AccessKeyId: parsed.s3AccessKeyId,
    azureContainerName: parsed.azureContainerName,
    s3SecretConfigured: s3.configured,
    azureConnectionStringConfigured: azure.configured,
  };
}

export async function updateStorageSettings(
  input: StorageSettings,
): Promise<void> {
  await persistCategory(
    "storage",
    input as unknown as Record<string, unknown>,
    STORAGE_SECRET_FIELDS,
  );
}

export type StorageTestResult = {
  ok: boolean;
  testedAt: string;
  provider: StorageSettings["provider"];
};

const STORAGE_LAST_TEST_KEY = "storage.lastTest";

export async function getStorageTestResult(): Promise<StorageTestResult | null> {
  const row = await getAppSettingRow(STORAGE_LAST_TEST_KEY);
  if (!row || typeof row.value !== "object" || row.value === null) {
    return null;
  }
  if (Array.isArray(row.value)) {
    return null;
  }
  const value = row.value as Partial<StorageTestResult>;
  if (
    typeof value.ok !== "boolean" ||
    typeof value.testedAt !== "string" ||
    (value.provider !== "local" &&
      value.provider !== "s3" &&
      value.provider !== "azure")
  ) {
    return null;
  }
  return {
    ok: value.ok,
    testedAt: value.testedAt,
    provider: value.provider,
  };
}

export async function saveStorageTestResult(
  result: StorageTestResult,
): Promise<void> {
  await upsertAppSetting({
    key: STORAGE_LAST_TEST_KEY,
    category: "storage",
    value: result as unknown as Prisma.InputJsonValue,
  });
}

// Accepts a partial update: stored values are merged over so callers can
// change only the fields their form owns without resetting the rest.
async function prepareAssessmentSettingsUpdates(
  input: Partial<AssessmentSettings>,
): Promise<Record<string, unknown>> {
  const providedEntries = Object.entries(input).filter(
    ([, value]) => value !== undefined,
  );
  if (providedEntries.length === 0) {
    return {};
  }
  const provided = Object.fromEntries(providedEntries);
  const record = await readCategoryRecord("assessments");
  const merged = assessmentSettingsSchema.parse({
    ...record,
    ...provided,
  }) as unknown as Record<string, unknown>;
  const updates: Record<string, unknown> = {};
  for (const [key] of providedEntries) {
    if (Object.hasOwn(merged, key)) {
      updates[key] = merged[key];
    }
  }
  return updates;
}

export async function updateAssessmentSettings(
  input: Partial<AssessmentSettings>,
): Promise<void> {
  const updates = await prepareAssessmentSettingsUpdates(input);
  await persistCategory("assessments", updates, NO_SECRETS);
  clearRateLimitConfigCache();
}

export async function updateFileSettings(input: FileSettings): Promise<void> {
  await persistCategory(
    "files",
    input as unknown as Record<string, unknown>,
    NO_SECRETS,
  );
}

// Not cache(): the scheduler tick must re-read the toggle each run so
// disabling it in Settings takes effect without a restart. The "cron"
// category also holds cron.lastRun and cron.lastFailures; zod strips unknown keys.
export async function getCronSettings(): Promise<CronSettings> {
  const record = await readCategoryRecord("cron");
  return cronSettingsSchema.parse(record);
}

export async function updateCronSettings(input: CronSettings): Promise<void> {
  await persistCategory("cron", input, NO_SECRETS);
}

export async function getBoardPackSettings(): Promise<BoardPackSettings> {
  const record = await readCategoryRecord("boardPack");
  return boardPackSettingsSchema.parse(record);
}

export async function updateBoardPackSettings(
  input: BoardPackSettings,
): Promise<void> {
  await persistCategory("boardPack", input, NO_SECRETS);
}

export async function updateSchedulingSettings(input: {
  cron: CronSettings;
  assessment: Partial<AssessmentSettings>;
  boardPack?: BoardPackSettings | null;
}): Promise<void> {
  const cron = cronSettingsSchema.parse(input.cron);
  const assessment = await prepareAssessmentSettingsUpdates(input.assessment);
  const writes: CategoryWrite[] = [
    {
      category: "cron",
      values: cron as Record<string, unknown>,
      secretFields: NO_SECRETS,
    },
    {
      category: "assessments",
      values: assessment,
      secretFields: NO_SECRETS,
    },
  ];
  if (input.boardPack) {
    const boardPack = boardPackSettingsSchema.parse(input.boardPack);
    writes.push({
      category: "boardPack",
      values: boardPack as Record<string, unknown>,
      secretFields: NO_SECRETS,
    });
  }
  await persistCategories(writes);
}

export async function getBoardPackLastSentOn(): Promise<string> {
  const row = await getAppSettingRow("boardPack.lastSentOn");
  return row && typeof row.value === "string" ? row.value : "";
}

export async function setBoardPackLastSentOn(date: string): Promise<void> {
  await upsertAppSetting({
    key: "boardPack.lastSentOn",
    category: "boardPack",
    value: date,
  });
}

export async function getApiEnabled(): Promise<boolean> {
  const row = await getAppSettingRow("api.enabled");
  return row?.value === true;
}

export async function setApiEnabled(enabled: boolean): Promise<void> {
  await upsertAppSetting({
    key: "api.enabled",
    category: "api",
    value: enabled,
  });
}

export const getTrustCenterSettings = cache(
  async (): Promise<TrustCenterSettings> => {
    const record = await readCategoryRecord("trustcenter");
    return trustCenterSettingsSchema.parse(record);
  },
);

export async function updateTrustCenterSettings(
  input: TrustCenterSettings,
): Promise<void> {
  await persistCategory("trustcenter", input, NO_SECRETS);
  clearRateLimitConfigCache();
}

export async function getAuditRetention(): Promise<number> {
  const row = await getAppSettingRow("audit.retentionDays");
  return row && typeof row.value === "number"
    ? clampRetentionDays(row.value)
    : 0;
}

export async function updateAuditRetention(days: number): Promise<void> {
  await upsertAppSetting({
    key: "audit.retentionDays",
    category: "audit",
    value: clampRetentionDays(days),
  });
}

export async function getEmailLogRetention(): Promise<number> {
  const row = await getAppSettingRow("assessments.emailLogRetentionDays");
  return row && typeof row.value === "number"
    ? clampRetentionDays(row.value)
    : 14;
}

export async function updateEmailLogRetention(days: number): Promise<void> {
  await upsertAppSetting({
    key: "assessments.emailLogRetentionDays",
    category: "assessments",
    value: clampRetentionDays(days),
  });
}
