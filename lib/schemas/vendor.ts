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

export const vendorSchema = z.object({
  name: z.string().min(1, "Vendor name is required"),
  externalId: z.string().trim().optional(),
  contactName: z.string().optional().default(""),
  contactEmail: z.email("Enter a valid contact email"),
  tier: z
    .union([z.literal(""), z.enum(VENDOR_TIERS)])
    .optional()
    .default(""),
  website: z.string().optional().default(""),
  notes: z.string().optional().default(""),
  serviceDescription: z.string().optional(),
  dataSensitivity: z
    .union([z.literal(""), z.enum(DATA_SENSITIVITIES)])
    .optional(),
  contractRenewalDate: z
    .string()
    .optional()
    .refine(
      (value) =>
        value === undefined || value === "" || isValidIsoDateString(value),
      {
        message: "Enter a valid date (YYYY-MM-DD)",
      },
    ),
  contractValue: z.union([z.literal(""), z.enum(RISK_LEVELS)]).optional(),
  geographicRisk: z.union([z.literal(""), z.enum(RISK_LEVELS)]).optional(),
  tags: z.array(z.string()).optional(),
  ownerId: z.string().optional(),
});

export type VendorInput = z.infer<typeof vendorSchema>;

export const vendorCsvRowSchema = z.object({
  id: z.string().optional().default(""),
  name: z.string().min(1, "Vendor name is required"),
  externalId: z.string().optional().default(""),
  contactName: z.string().optional().default(""),
  contactEmail: z.string().min(1, "Contact email is required"),
  tier: z
    .string()
    .optional()
    .default("")
    .transform((v) =>
      VENDOR_TIERS.includes(v.toUpperCase() as (typeof VENDOR_TIERS)[number])
        ? v.toUpperCase()
        : "",
    ),
  website: z.string().optional().default(""),
  notes: z.string().optional().default(""),
  serviceDescription: z.string().optional().default(""),
  dataSensitivity: z
    .string()
    .optional()
    .default("")
    .transform((v) =>
      DATA_SENSITIVITIES.includes(
        v.toUpperCase() as (typeof DATA_SENSITIVITIES)[number],
      )
        ? v.toUpperCase()
        : "",
    ),
  contractRenewalDate: z
    .string()
    .optional()
    .default("")
    .transform((value) =>
      value && !Number.isNaN(Date.parse(value)) ? value : "",
    ),
  contractValue: z
    .string()
    .optional()
    .default("")
    .transform((value): "" | (typeof RISK_LEVELS)[number] => {
      const normalized = value.toUpperCase();
      return RISK_LEVELS.includes(normalized as (typeof RISK_LEVELS)[number])
        ? (normalized as (typeof RISK_LEVELS)[number])
        : "";
    }),
  geographicRisk: z
    .string()
    .optional()
    .default("")
    .transform((value): "" | (typeof RISK_LEVELS)[number] => {
      const normalized = value.toUpperCase();
      return RISK_LEVELS.includes(normalized as (typeof RISK_LEVELS)[number])
        ? (normalized as (typeof RISK_LEVELS)[number])
        : "";
    }),
  tags: z.string().optional().default(""),
});

export type VendorCsvRow = z.infer<typeof vendorCsvRowSchema>;
