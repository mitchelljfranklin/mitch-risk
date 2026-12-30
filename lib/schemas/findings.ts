import { z } from "zod";

export const AUTOMATED_FINDING_DESCRIPTION =
  "The vendor's answer did not meet the expected response.";

export const FINDING_RESOLUTION_NOTE_MAX_LENGTH = 2000;
export const FINDING_BULK_MAX_COUNT = 500;

export const findingResolutionNoteSchema = z
  .string()
  .max(FINDING_RESOLUTION_NOTE_MAX_LENGTH);

export const findingBulkIdsSchema = z
  .array(z.string().min(1).max(100))
  .min(1)
  .max(FINDING_BULK_MAX_COUNT);

export const findingStatusUpdateSchema = z.object({
  status: z.enum(["REMEDIATED", "RISK_ACCEPTED"]),
  resolutionNote: findingResolutionNoteSchema.optional(),
});

export type FindingStatusUpdateInput = z.infer<
  typeof findingStatusUpdateSchema
>;
