export const VENDOR_AUDIT_FIELDS = [
  "name",
  "externalId",
  "contactName",
  "contactEmail",
  "tier",
  "website",
  "notes",
  "serviceDescription",
  "dataSensitivity",
  "contractRenewalDate",
  "contractValue",
  "geographicRisk",
  "ownerId",
  "tags",
] as const;

const FIELD_LABELS: Record<string, string> = {
  assignedToId: "Assigned to",
  contractRenewalDate: "Contract renewal date",
  contractValue: "Contract value",
  dataSensitivity: "Data sensitivity",
  externalId: "External ID",
  frameworkName: "Framework",
  geographicRisk: "Geographic risk",
  issuedDate: "Issued date",
  expiresDate: "Expiry date",
  ownerId: "Owner",
  resolutionNote: "Resolution note",
  serviceDescription: "Service description",
};

export const AUDIT_FIELD_TRANSLATION_KEYS: Record<string, readonly string[]> = {
  name: ["Admin.roles.name"],
  externalId: ["Vendors.form.externalId"],
  contactName: ["Vendors.form.contactName"],
  contactEmail: ["Vendors.form.contactEmail"],
  tier: ["Vendors.form.tier"],
  website: ["Vendors.form.website"],
  notes: ["Vendors.form.notes"],
  serviceDescription: ["Vendors.form.serviceProvided"],
  dataSensitivity: ["Vendors.form.dataSensitivity"],
  contractRenewalDate: ["Vendors.form.contractRenewalDate"],
  contractValue: ["Vendors.form.contractValue"],
  geographicRisk: ["Vendors.form.geographicRisk"],
  ownerId: ["Vendors.form.riskOwner"],
  tags: ["Vendors.form.tags"],
  description: ["Admin.roles.description"],
  permissions: ["Admin.audit.fields.permissions"],
  issuer: ["Vendors.certifications.editor.issuer"],
  issuedDate: ["Vendors.certifications.editor.issued"],
  expiresDate: ["Vendors.certifications.editor.expires"],
  frameworkName: ["Admin.audit.fields.frameworkName"],
  email: ["Admin.users.email"],
  password: ["Admin.users.password"],
  title: ["Assessments.detail.draft.title"],
  dueDate: ["Assessments.detail.draft.dueDate"],
  severity: ["RiskRegister.filters.severity"],
  status: ["RiskRegister.filters.status"],
  assignedToId: ["Admin.audit.fields.assignedToId"],
  visibility: ["Admin.audit.fields.visibility"],
  excerpt: ["Admin.audit.fields.excerpt"],
  attachment: ["Admin.audit.fields.attachment"],
  resolutionNote: ["Admin.audit.fields.resolutionNote"],
  supportEmail: ["Admin.general.form.supportEmail"],
  defaultLocale: ["Admin.general.form.defaultLanguage"],
  smtpHost: ["Admin.email.form.host"],
  smtpPort: ["Admin.email.form.port"],
  smtpUser: ["Admin.email.form.username"],
  fromAddress: ["Admin.email.form.fromAddress"],
  fromName: ["Admin.email.form.fromName"],
  smtpPassword: ["Admin.email.form.password"],
  criticalWeight: ["Admin.audit.fields.criticalWeight"],
  highWeight: ["Admin.audit.fields.highWeight"],
  mediumWeight: ["Admin.audit.fields.mediumWeight"],
  lowWeight: ["Admin.audit.fields.lowWeight"],
  ragAmber: ["Admin.scoring.amber"],
  ragGreen: ["Admin.scoring.green"],
  entraIdEnabled: ["Admin.signIn.sso.enabled"],
  entraIdClientId: ["Admin.signIn.sso.clientId"],
  entraIdClientSecret: ["Admin.signIn.sso.clientSecret"],
  googleEnabled: ["Admin.signIn.sso.enabled"],
  googleClientId: ["Admin.signIn.sso.clientId"],
  googleClientSecret: ["Admin.signIn.sso.clientSecret"],
  oidcEnabled: ["Admin.signIn.sso.enabled"],
  oidcClientId: ["Admin.signIn.sso.clientId"],
  oidcClientSecret: ["Admin.signIn.sso.clientSecret"],
  oidcName: ["Admin.signIn.sso.displayName"],
  oidcIssuer: ["Admin.signIn.sso.issuerUrl"],
  autoProvisionRoleId: ["Admin.signIn.sso.defaultRole"],
  allowedDomain: ["Admin.signIn.sso.allowedDomain"],
  disableLocalAuth: ["Admin.signIn.sso.disableLocalAuth"],
  primaryHex: ["Admin.appearance.primaryColour"],
  secondaryHex: ["Admin.appearance.secondaryColour"],
  logo: ["Admin.appearance.logo"],
  borderRadius: ["Admin.appearance.borderRadius"],
  pageWidth: ["Admin.appearance.pageWidth"],
  enabled: ["Admin.audit.fields.enabled"],
  intro: ["Admin.trustCenter.intro"],
  includeInInvites: ["Admin.trustCenter.includeInInvites"],
  pageLoadsPerMin: ["Admin.trustCenter.pageLoads"],
  downloadsPerMin: ["Admin.trustCenter.downloads"],
  internalSchedulerEnabled: ["Admin.scheduling.schedulerLabel"],
  reminderOffsetDays: ["Admin.scheduling.reminderLabel"],
  escalationAfterDays: ["Admin.scheduling.escalationLabel"],
  defaultDueInDays: ["Admin.scheduling.defaultDueLabel"],
  loginRateLimitPerMin: ["Admin.signIn.security.loginRateLimit"],
  sessionTimeoutMinutes: ["Admin.signIn.security.autoLogout"],
  portalPageLoadsPerMin: [
    "Admin.rateLimits.fields.portalPageLoadsPerMin.label",
  ],
  portalUploadsPerMin: ["Admin.rateLimits.fields.portalUploadsPerMin.label"],
  portalSubmitPerMin: ["Admin.rateLimits.fields.portalSubmitPerMin.label"],
  portalCommentPerMin: ["Admin.rateLimits.fields.portalCommentPerMin.label"],
  portalPasswordAttemptsPerMin: [
    "Admin.rateLimits.fields.portalPasswordAttemptsPerMin.label",
  ],
  passwordResetPerMin: ["Admin.rateLimits.fields.passwordResetPerMin.label"],
  breakGlassPerMin: ["Admin.rateLimits.fields.breakGlassPerMin.label"],
  maxUploadMb: ["Admin.storage.uploads.maxSize"],
  allowedExtensions: ["Admin.storage.uploads.allowedExtensions"],
  provider: ["Admin.storage.form.provider"],
  s3Bucket: ["Admin.storage.form.bucket"],
  s3Region: ["Admin.storage.form.region"],
  s3AccessKeyId: ["Admin.storage.form.accessKeyId"],
  s3SecretAccessKey: ["Admin.storage.form.secretAccessKey"],
  azureContainerName: ["Admin.storage.form.containerName"],
  azureConnectionString: ["Admin.storage.form.connectionString"],
  auditRetention: ["Admin.audit.retentionLabel"],
  emailLogRetentionDays: ["Admin.emailTracking.retentionLabel"],
};

const REDACTED_AUDIT_FIELDS = new Set([
  "attachment",
  "azureConnectionString",
  "breakGlassHash",
  "entraIdClientSecret",
  "googleClientSecret",
  "oidcClientSecret",
  "password",
  "passwordHash",
  "permissions",
  "s3SecretAccessKey",
  "smtpPassword",
]);

const MAX_AUDIT_VALUE_LENGTH = 200;

export type AuditChangeScalar = string | number | boolean | null;

export type AuditChangeValues = Record<
  string,
  { from: AuditChangeScalar; to: AuditChangeScalar }
>;

function normalizeAuditValue(value: unknown): unknown {
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }
  if (value === undefined || value === "") {
    return null;
  }
  if (Array.isArray(value)) {
    return value.length === 0 ? null : value.map(String).sort();
  }
  return value;
}

function truncateAuditValue(value: string): string {
  return value.length > MAX_AUDIT_VALUE_LENGTH
    ? `${value.slice(0, MAX_AUDIT_VALUE_LENGTH)}…`
    : value;
}

export function truncateAuditText(value: string): string {
  return truncateAuditValue(value);
}

function toAuditDisplayValue(value: unknown): AuditChangeScalar {
  const normalized = normalizeAuditValue(value);
  if (normalized === null || normalized === undefined) {
    return null;
  }
  if (
    typeof normalized === "string" ||
    typeof normalized === "number" ||
    typeof normalized === "boolean"
  ) {
    return typeof normalized === "string"
      ? truncateAuditValue(normalized)
      : normalized;
  }
  if (Array.isArray(normalized)) {
    return truncateAuditValue(normalized.map(String).join(", "));
  }
  try {
    return truncateAuditValue(JSON.stringify(normalized));
  } catch {
    return truncateAuditValue(String(normalized));
  }
}

export function auditValuesEqual(left: unknown, right: unknown): boolean {
  return (
    JSON.stringify(normalizeAuditValue(left)) ===
    JSON.stringify(normalizeAuditValue(right))
  );
}

export function changedAuditFields(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  fields: readonly string[],
): string[] {
  return fields.filter(
    (field) => !auditValuesEqual(before[field], after[field]),
  );
}

export function auditChangeValues(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  fields: readonly string[],
): AuditChangeValues | undefined {
  const values: AuditChangeValues = {};
  for (const field of fields) {
    if (
      REDACTED_AUDIT_FIELDS.has(field) ||
      field === "__proto__" ||
      field === "constructor" ||
      field === "prototype"
    ) {
      continue;
    }
    values[field] = {
      from: toAuditDisplayValue(before[field]),
      to: toAuditDisplayValue(after[field]),
    };
  }
  return Object.keys(values).length > 0 ? values : undefined;
}

export function auditChangesMeta(
  fields: readonly string[],
  values?: AuditChangeValues,
): { changes: string[]; values?: AuditChangeValues } | undefined {
  if (fields.length === 0) {
    return undefined;
  }
  return values && Object.keys(values).length > 0
    ? { changes: [...fields], values }
    : { changes: [...fields] };
}

export function auditFieldLabel(field: string): string {
  const override = Object.hasOwn(FIELD_LABELS, field)
    ? FIELD_LABELS[field]
    : undefined;

  if (override) {
    return override;
  }
  return field
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .toLowerCase()
    .replace(/^./, (character) => character.toUpperCase());
}

export function auditFieldTranslationKeys(field: string): readonly string[] {
  const keys = Object.hasOwn(AUDIT_FIELD_TRANSLATION_KEYS, field)
    ? AUDIT_FIELD_TRANSLATION_KEYS[field]
    : undefined;
  if (keys) {
    return keys;
  }
  if (field.endsWith("Subject")) {
    return ["Admin.templates.subject"];
  }
  if (field.endsWith("Body")) {
    return ["Admin.templates.body"];
  }
  return [];
}
