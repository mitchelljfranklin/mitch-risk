import { z } from "zod";

import { MAX_UPLOAD_FILENAME_BYTES } from "@/lib/upload-filename";
import { isValidIsoDateString } from "@/lib/utils";

export const VENDOR_TIERS = ["LOW", "MEDIUM", "HIGH", "CRITICAL"] as const;

export const VENDOR_SORTS = {
  name: "Name (A–Z)",
  "name-desc": "Name (Z–A)",
  "score-asc": "Score (low → high)",
  "score-desc": "Score (high → low)",
  tier: "Tier (A–Z)",
  "tier-desc": "Tier (Z–A)",
  "last-assessed": "Last assessed",
  assessments: "Most assessments",
} as const;

export type VendorSort = keyof typeof VENDOR_SORTS;

const ASSESSMENT_DEPENDENT_VENDOR_SORTS = new Set<VendorSort>([
  "score-asc",
  "score-desc",
  "last-assessed",
  "assessments",
]);

export function vendorSortAllowed(
  sort: VendorSort,
  canViewAssessments: boolean,
): VendorSort {
  if (!canViewAssessments && ASSESSMENT_DEPENDENT_VENDOR_SORTS.has(sort)) {
    return "name";
  }
  return sort;
}

export const RISK_LEVELS = ["NONE", "LOW", "MEDIUM", "HIGH"] as const;

export const DATA_SENSITIVITIES = [
  "PUBLIC",
  "INTERNAL",
  "CONFIDENTIAL",
  "RESTRICTED",
] as const;

export const DATA_SENSITIVITY_LABELS: Record<
  (typeof DATA_SENSITIVITIES)[number],
  string
> = {
  PUBLIC: "Public",
  INTERNAL: "Internal",
  CONFIDENTIAL: "Confidential",
  RESTRICTED: "Restricted",
};

const vendorNameSchema = z
  .string()
  .trim()
  .min(1, "Vendor name is required")
  .max(200, "Vendor name is too long");
const vendorContactEmailSchema = z
  .email("Enter a valid contact email")
  .max(320);
const vendorExternalIdSchema = z.string().trim().max(100).optional();
const vendorLongTextSchema = z.string().max(5000);
export const ATTACHMENT_DISPLAY_NAME_MAX_LENGTH = MAX_UPLOAD_FILENAME_BYTES;
export const ATTACHMENT_NOTES_MAX_LENGTH = 5000;
export const attachmentDisplayNameSchema = z
  .string()
  .trim()
  .max(ATTACHMENT_DISPLAY_NAME_MAX_LENGTH);
export const attachmentNotesSchema = z
  .string()
  .trim()
  .max(ATTACHMENT_NOTES_MAX_LENGTH);

export function isValidVendorWebsiteUrl(value: string): boolean {
  if (value === "") return true;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

const vendorWebsiteSchema = z
  .string()
  .trim()
  .max(500)
  .refine(isValidVendorWebsiteUrl, {
    message: "Enter a valid website URL",
  });
const vendorTagsSchema = z.array(z.string().trim().min(1).max(100)).max(50);
const vendorTierSchema = z.union([z.literal(""), z.enum(VENDOR_TIERS)]);
const vendorDataSensitivitySchema = z.union([
  z.literal(""),
  z.enum(DATA_SENSITIVITIES),
]);
const vendorRiskLevelSchema = z.union([z.literal(""), z.enum(RISK_LEVELS)]);
const vendorContractRenewalDateSchema = z
  .string()
  .optional()
  .refine(
    (value) =>
      value === undefined || value === "" || isValidIsoDateString(value),
    {
      message: "Enter a valid date (YYYY-MM-DD)",
    },
  );

export const vendorSchema = z.object({
  name: vendorNameSchema,
  externalId: vendorExternalIdSchema,
  contactName: z.string().max(200).optional().default(""),
  contactEmail: vendorContactEmailSchema,
  tier: vendorTierSchema.optional().default(""),
  website: vendorWebsiteSchema.optional().default(""),
  notes: vendorLongTextSchema.optional().default(""),
  serviceDescription: vendorLongTextSchema.optional(),
  dataSensitivity: vendorDataSensitivitySchema.optional(),
  contractRenewalDate: vendorContractRenewalDateSchema,
  contractValue: vendorRiskLevelSchema.optional(),
  geographicRisk: vendorRiskLevelSchema.optional(),
  tags: vendorTagsSchema.optional(),
  ownerId: z.string().max(100).optional(),
});

export const vendorUpdateSchema = z.object({
  name: vendorNameSchema.optional(),
  externalId: vendorExternalIdSchema,
  contactName: z.string().max(200).optional(),
  contactEmail: vendorContactEmailSchema.optional(),
  tier: vendorTierSchema.optional(),
  website: vendorWebsiteSchema.optional(),
  notes: vendorLongTextSchema.optional(),
  serviceDescription: vendorLongTextSchema.optional(),
  dataSensitivity: vendorDataSensitivitySchema.optional(),
  contractRenewalDate: vendorContractRenewalDateSchema,
  contractValue: vendorRiskLevelSchema.optional(),
  geographicRisk: vendorRiskLevelSchema.optional(),
  tags: vendorTagsSchema.optional(),
  ownerId: z.string().max(100).optional(),
});

export type VendorInput = z.infer<typeof vendorSchema>;

const optionalCsvEnum = <Values extends readonly [string, ...string[]]>(
  values: Values,
  message: string,
) =>
  z
    .string()
    .optional()
    .default("")
    .transform((value) => value.trim().toUpperCase())
    .superRefine((value, ctx) => {
      if (value !== "" && !values.includes(value as Values[number])) {
        ctx.addIssue({ code: "custom", message });
      }
    });

const vendorCsvTagsSchema = z
  .string()
  .optional()
  .default("")
  .superRefine((value, context) => {
    const tags = value
      .split(",")
      .map((tag) => tag.trim())
      .filter(Boolean);
    if (tags.length > 50) {
      context.addIssue({
        code: "custom",
        message: "Too many tags (maximum 50)",
      });
    }
    if (tags.some((tag) => tag.length > 100)) {
      context.addIssue({
        code: "custom",
        message: "Each tag must be 100 characters or fewer",
      });
    }
  });

export const vendorCsvRowSchema = z.object({
  id: z.string().trim().max(100).optional().default(""),
  name: vendorNameSchema,
  externalId: z.string().trim().max(100).optional().default(""),
  contactName: z.string().max(200).optional().default(""),
  contactEmail: z
    .string()
    .trim()
    .min(1, "Contact email is required")
    .max(320, "Contact email is too long")
    .pipe(z.email("Enter a valid contact email")),
  tier: optionalCsvEnum(VENDOR_TIERS, "Enter a valid vendor tier"),
  website: vendorWebsiteSchema.optional().default(""),
  notes: vendorLongTextSchema.optional().default(""),
  serviceDescription: vendorLongTextSchema.optional().default(""),
  dataSensitivity: optionalCsvEnum(
    DATA_SENSITIVITIES,
    "Enter a valid data sensitivity",
  ),
  contractRenewalDate: z
    .string()
    .optional()
    .default("")
    .refine(
      (value) => value === "" || isValidIsoDateString(value.trim()),
      "Enter a valid date (YYYY-MM-DD)",
    )
    .transform((value) => value.trim()),
  contractValue: optionalCsvEnum(RISK_LEVELS, "Enter a valid risk level"),
  geographicRisk: optionalCsvEnum(RISK_LEVELS, "Enter a valid risk level"),
  tags: vendorCsvTagsSchema,
  ownerEmail: z
    .string()
    .trim()
    .max(320)
    .optional()
    .default("")
    .refine(
      (value) => value === "" || z.email().safeParse(value).success,
      "Enter a valid owner email",
    ),
});

export type VendorCsvRow = z.infer<typeof vendorCsvRowSchema>;
