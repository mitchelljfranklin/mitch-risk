import { coerceSearchParams, type RawSearchParams } from "@/lib/search-params";
import { getTranslations } from "next-intl/server";

import { requirePermission } from "@/lib/auth";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import { getFindingSummary } from "@/lib/db/findings";
import { getResponsibilityStatusSummary } from "@/lib/db/customer-responsibility";
import { listVendorOptions } from "@/lib/db/vendors";
import { normalisePage } from "@/lib/pagination";
import { parseRegisterFilters } from "@/lib/schemas/list-filters";

import { loadRegisterList, type RegisterFilters } from "./register-data";
import { RiskRegisterList } from "./risk-register-list";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const translations = await getTranslations("RiskRegister");
  return { title: translations("metaTitle") };
}

type RiskRegisterPageProps = {
  searchParams: Promise<RawSearchParams>;
};

export default async function RiskRegisterPage({
  searchParams,
}: RiskRegisterPageProps) {
  const user = await requirePermission(PERMISSIONS.ASSESSMENTS_VIEW);
  const canReview = hasPermission(
    user.permissions,
    PERMISSIONS.ASSESSMENTS_REVIEW,
  );
  const canViewVendors = hasPermission(
    user.permissions,
    PERMISSIONS.VENDORS_VIEW,
  );

  const searchParameters = coerceSearchParams(await searchParams);
  const pageNumber = normalisePage(Number(searchParameters.page));
  const showResponsibility =
    searchParameters.responsibility === "1" && canViewVendors;

  const initialFilters: RegisterFilters = parseRegisterFilters({
    status: searchParameters.status,
    severity: searchParameters.severity,
    vendorId: canViewVendors ? searchParameters.vendorId : "",
    sort: searchParameters.sort,
    responsibility: showResponsibility ? "1" : "",
    responsibilityStatus: showResponsibility
      ? searchParameters.responsibilityStatus
      : "",
  });

  const [initialResult, summary, responsibilitySummary, vendors] =
    await Promise.all([
      loadRegisterList(initialFilters, pageNumber),
      getFindingSummary(),
      canViewVendors ? getResponsibilityStatusSummary() : Promise.resolve(null),
      canViewVendors ? listVendorOptions() : Promise.resolve([]),
    ]);

  return (
    <RiskRegisterList
      initialResult={initialResult}
      initialFilters={initialFilters}
      canReview={canReview}
      canViewVendors={canViewVendors}
      vendors={vendors}
      summary={summary}
      responsibilitySummary={responsibilitySummary}
    />
  );
}
