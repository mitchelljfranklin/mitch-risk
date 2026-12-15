import {
  listAllResponsibilityActions,
  type ResponsibilityActionWithVendor,
} from "@/lib/db/customer-responsibility";
import { listFindings, type RegisterFinding } from "@/lib/db/findings";
import { normalisePage } from "@/lib/pagination";
import {
  parseRegisterFilters,
  type RegisterFilters,
} from "@/lib/schemas/list-filters";

export type { RegisterFilters } from "@/lib/schemas/list-filters";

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
  const parsedFilters = parseRegisterFilters(filters);
  const safePage = normalisePage(page);

  if (parsedFilters.responsibility === "1") {
    const actions = await listAllResponsibilityActions(
      parsedFilters.vendorId || undefined,
      parsedFilters.responsibilityStatus || undefined,
    );
    return { mode: "responsibility", actions };
  }

  const result = await listFindings({
    status: parsedFilters.status || undefined,
    severity: parsedFilters.severity || undefined,
    vendorId: parsedFilters.vendorId || undefined,
    sort: parsedFilters.sort,
    page: safePage,
  });

  return { mode: "findings", ...result };
}
