import { z } from "zod";

import { FINDING_STATUSES } from "@/lib/schemas/assessment";
import { RISK_WEIGHTS } from "@/lib/schemas/template";

function optionalEnum<const Values extends readonly [string, ...string[]]>(
  values: Values,
) {
  return z.preprocess(
    (value) =>
      typeof value === "string" && value.trim() === "" ? undefined : value,
    z.enum(values).optional(),
  );
}

export const findingsReportQuerySchema = z.object({
  status: optionalEnum(FINDING_STATUSES),
  severity: optionalEnum(RISK_WEIGHTS),
  vendorId: z.preprocess(
    (value) =>
      typeof value === "string" && value.trim() === "" ? undefined : value,
    z.string().trim().max(100).optional(),
  ),
});

export type FindingsReportQuery = z.infer<typeof findingsReportQuerySchema>;
