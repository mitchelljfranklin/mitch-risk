import {
  listAllResponsibilityActions,
  type ResponsibilityActionWithVendor,
} from "@/lib/db/customer-responsibility";
import { listFindings, type RegisterFinding } from "@/lib/db/findings";
import { type FindingSort } from "@/lib/schemas/assessment";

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

  const result = await listFindings({
    status: filters.status || undefined,
    severity: filters.severity || undefined,
    vendorId: filters.vendorId || undefined,
    sort: filters.sort,
    page,
  });

  return { mode: "findings", ...result };
}
