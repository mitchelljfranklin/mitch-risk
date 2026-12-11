import {
  listAllResponsibilityActions,
  type ResponsibilityActionWithVendor,
} from "@/lib/db/customer-responsibility";
import { listFindings, type RegisterFinding } from "@/lib/db/findings";
import { FINDING_STATUSES, type FindingSort } from "@/lib/schemas/assessment";
import { RISK_WEIGHTS } from "@/lib/schemas/template";

export type RegisterFilters = {
  status: string;
  severity: string;
  vendorId: string;
  sort: FindingSort;
  responsibility: string;
  responsibilityStatus: string;
};

export type RegisterResult =
  | {
      mode: "findings";
      findings: RegisterFinding[];
      totalCount: number;
      page: number;
      pageSize: number;
    }
  | {
      mode: "responsibility";
      actions: ResponsibilityActionWithVendor[];
    };

export async function loadRegisterList(
  filters: RegisterFilters,
  page: number,
): Promise<RegisterResult> {
  if (filters.responsibility === "1") {
    const actions = await listAllResponsibilityActions(
      filters.vendorId || undefined,
      filters.responsibilityStatus || undefined,
    );
    return { mode: "responsibility", actions };
  }

  const status = (FINDING_STATUSES as readonly string[]).includes(
    filters.status,
  )
    ? filters.status
    : undefined;
  const severity = (RISK_WEIGHTS as readonly string[]).includes(
    filters.severity,
  )
    ? filters.severity
    : undefined;

  const result = await listFindings({
    status,
    severity,
    vendorId: filters.vendorId || undefined,
    sort: filters.sort,
    page,
  });

  return { mode: "findings", ...result };
}
