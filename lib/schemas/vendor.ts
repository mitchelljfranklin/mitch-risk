import { z } from "zod";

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

const vendorNameSchema = z.string().trim().min(1, "Vendor name is required");
const vendorContactEmailSchema = z.email("Enter a valid contact email");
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
  externalId: z.string().trim().optional(),
  contactName: z.string().optional().default(""),
  contactEmail: vendorContactEmailSchema,
  tier: vendorTierSchema.optional().default(""),
  website: z.string().optional().default(""),
  notes: z.string().optional().default(""),
  serviceDescription: z.string().optional(),
  dataSensitivity: vendorDataSensitivitySchema.optional(),
  contractRenewalDate: vendorContractRenewalDateSchema,
  contractValue: vendorRiskLevelSchema.optional(),
  geographicRisk: vendorRiskLevelSchema.optional(),
  tags: z.array(z.string()).optional(),
  ownerId: z.string().optional(),
});

export const vendorUpdateSchema = z.object({
  name: vendorNameSchema.optional(),
  externalId: z.string().trim().optional(),
  contactName: z.string().optional(),
  contactEmail: vendorContactEmailSchema.optional(),
  tier: vendorTierSchema.optional(),
  website: z.string().optional(),
  notes: z.string().optional(),
  serviceDescription: z.string().optional(),
  dataSensitivity: vendorDataSensitivitySchema.optional(),
  contractRenewalDate: vendorContractRenewalDateSchema,
  contractValue: vendorRiskLevelSchema.optional(),
  geographicRisk: vendorRiskLevelSchema.optional(),
  tags: z.array(z.string()).optional(),
  ownerId: z.string().optional(),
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

export const vendorCsvRowSchema = z.object({
  id: z.string().optional().default(""),
  name: z.string().trim().min(1, "Vendor name is required"),
  externalId: z.string().optional().default(""),
  contactName: z.string().optional().default(""),
  contactEmail: z
    .string()
    .trim()
    .min(1, "Contact email is required")
    .pipe(z.email("Enter a valid contact email")),
  tier: optionalCsvEnum(VENDOR_TIERS, "Enter a valid vendor tier"),
  website: z.string().optional().default(""),
  notes: z.string().optional().default(""),
  serviceDescription: z.string().optional().default(""),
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
  tags: z.string().optional().default(""),
  ownerEmail: z
    .string()
    .optional()
    .default("")
    .refine(
      (value) => value === "" || z.email().safeParse(value.trim()).success,
      "Enter a valid owner email",
    )
    .transform((value) => value.trim()),
});

export type VendorCsvRow = z.infer<typeof vendorCsvRowSchema>;
