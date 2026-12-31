import { type EmailTemplateSettings, emailTemplateSchema } from "./schema";

export type EmailTemplateType =
  | "invite"
  | "invite-password"
  | "reminder"
  | "escalation"
  | "submission"
  | "clarification"
  | "reset"
  | "expiry";

export const DEFAULT_EMAIL_TEMPLATE_TYPE: EmailTemplateType = "invite";

export type EmailTemplateGroup = "assessments" | "accountExpiry";

export type EmailTemplateDefinition = {
  type: EmailTemplateType;
  group: EmailTemplateGroup;
  label: string;
  description: string;
  subjectField: keyof EmailTemplateSettings;
  bodyField: keyof EmailTemplateSettings;
  tokens: readonly string[];
};

export const EMAIL_TEMPLATE_GROUPS: readonly EmailTemplateGroup[] = [
  "assessments",
  "accountExpiry",
];

export const EMAIL_TEMPLATE_DEFINITIONS: readonly EmailTemplateDefinition[] = [
  {
    type: "invite",
    group: "assessments",
    label: "Invite email",
    description: "Sent to a vendor when a questionnaire is first shared.",
    subjectField: "inviteSubject",
    bodyField: "inviteBody",
    tokens: [
      "vendorName",
      "assessmentTitle",
      "dueDate",
      "portalUrl",
      "appName",
    ],
  },
  {
    type: "invite-password",
    group: "assessments",
    label: "Invite email (password protected)",
    description: "Invite variant that includes the portal access password.",
    subjectField: "invitePasswordSubject",
    bodyField: "invitePasswordBody",
    tokens: [
      "vendorName",
      "assessmentTitle",
      "dueDate",
      "portalUrl",
      "portalPassword",
      "appName",
    ],
  },
  {
    type: "reminder",
    group: "assessments",
    label: "Reminder email",
    description: "Nudge sent to a vendor as the due date approaches.",
    subjectField: "reminderSubject",
    bodyField: "reminderBody",
    tokens: [
      "vendorName",
      "assessmentTitle",
      "dueDate",
      "portalUrl",
      "appName",
    ],
  },
  {
    type: "escalation",
    group: "assessments",
    label: "Escalation email",
    description: "Sent to the reviewer when a questionnaire becomes overdue.",
    subjectField: "escalationSubject",
    bodyField: "escalationBody",
    tokens: [
      "reviewerName",
      "vendorName",
      "assessmentTitle",
      "assessmentUrl",
      "appName",
    ],
  },
  {
    type: "submission",
    group: "assessments",
    label: "Submission received email",
    description: "Notifies the reviewer that a vendor has submitted answers.",
    subjectField: "submissionSubject",
    bodyField: "submissionBody",
    tokens: [
      "reviewerName",
      "vendorName",
      "assessmentTitle",
      "assessmentUrl",
      "appName",
    ],
  },
  {
    type: "clarification",
    group: "assessments",
    label: "Sent back for clarification email",
    description:
      "Sent to a vendor when the assessment is reopened for more information.",
    subjectField: "clarificationSubject",
    bodyField: "clarificationBody",
    tokens: [
      "vendorName",
      "assessmentTitle",
      "dueDate",
      "portalUrl",
      "message",
      "appName",
    ],
  },
  {
    type: "reset",
    group: "accountExpiry",
    label: "Password reset email",
    description: "Sent to internal staff who request a password reset.",
    subjectField: "resetSubject",
    bodyField: "resetBody",
    tokens: ["appName", "resetUrl", "expiresIn"],
  },
  {
    type: "expiry",
    group: "accountExpiry",
    label: "Expiry reminder email",
    description:
      "Sent to a vendor's risk owner when a certification or contract is nearing expiry.",
    subjectField: "expirySubject",
    bodyField: "expiryBody",
    tokens: ["vendorName", "itemName", "expiresDate", "vendorUrl", "appName"],
  },
] as const;

export function getEmailTemplateDefinition(
  type: string,
): EmailTemplateDefinition | undefined {
  return EMAIL_TEMPLATE_DEFINITIONS.find(
    (definition) => definition.type === type,
  );
}

export function getEmailTemplateDefaults(): EmailTemplateSettings {
  return emailTemplateSchema.parse({});
}

const TEMPLATE_TOKEN_PATTERN = /\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g;
const SAMPLE_DUE_OFFSET_DAYS = 30;
const SAMPLE_EXPIRY_OFFSET_DAYS = 60;
const MILLISECONDS_PER_DAY = 86_400_000;

function sampleDateFromNow(daysFromNow: number, now: Date): string {
  return new Date(now.getTime() + daysFromNow * MILLISECONDS_PER_DAY)
    .toISOString()
    .slice(0, 10);
}

export const SAMPLE_EMAIL_TOKEN_VALUES: Readonly<Record<string, string>> = {
  vendorName: "Acme Logistics",
  assessmentTitle: "Annual security review",
  portalUrl: "https://mitch-risk.local/portal/sample-token",
  reviewerName: "Internal reviewer",
  assessmentUrl: "https://mitch-risk.local/assessments/sample-id",
  portalPassword: "sample-password",
  message: "Please review these items and respond by the due date.",
  appName: "Mitch‑Risk",
  resetUrl: "https://mitch-risk.local/reset-password#token=sample-token",
  expiresIn: "24 hours",
  itemName: "SOC 2 Type II",
  vendorUrl: "https://mitch-risk.local/vendors/sample-id",
};

export function buildSampleEmailTokens(
  overrides: Readonly<Record<string, string>> = {},
  now: Date = new Date(),
): Record<string, string> {
  return {
    ...SAMPLE_EMAIL_TOKEN_VALUES,
    dueDate: sampleDateFromNow(SAMPLE_DUE_OFFSET_DAYS, now),
    expiresDate: sampleDateFromNow(SAMPLE_EXPIRY_OFFSET_DAYS, now),
    ...overrides,
  };
}

export function replaceEmailTemplateTokens(
  text: string,
  values: Readonly<Record<string, string>>,
): string {
  return text.replace(TEMPLATE_TOKEN_PATTERN, (match, token: string) =>
    Object.hasOwn(values, token) ? values[token] : match,
  );
}

export function applySampleEmailTemplateData(
  text: string,
  overrides: Readonly<Record<string, string>> = {},
  now: Date = new Date(),
): string {
  return replaceEmailTemplateTokens(
    text,
    buildSampleEmailTokens(overrides, now),
  );
}

export function insertEmailTokenAtSelection(
  value: string,
  token: string,
  selectionStart: number,
  selectionEnd: number,
): { value: string; cursor: number } {
  const insertion = `{{${token}}}`;
  const start = Math.max(0, Math.min(selectionStart, value.length));
  const end = Math.max(start, Math.min(selectionEnd, value.length));
  const nextValue = value.slice(0, start) + insertion + value.slice(end);
  return { value: nextValue, cursor: start + insertion.length };
}
