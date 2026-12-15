import {
  AlertTriangle,
  CircleCheck,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { getTranslations } from "next-intl/server";

import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import { getFindingSummary } from "@/lib/db/findings";
import { listVendorOptions } from "@/lib/db/vendors";
import { FINDING_SORTS, type FindingSort } from "@/lib/schemas/assessment";

import { loadRegisterList, type RegisterFilters } from "./register-data";
import { RiskRegisterList } from "./risk-register-list";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const translations = await getTranslations("RiskRegister");
  return { title: translations("metaTitle") };
}

type RiskRegisterPageProps = {
  searchParams: Promise<Record<string, string | undefined>>;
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
  const translations = await getTranslations("RiskRegister");

  const searchParameters = await searchParams;
  const requestedSort = searchParameters.sort;
  const sort: FindingSort = FINDING_SORTS.includes(requestedSort as FindingSort)
    ? (requestedSort as FindingSort)
    : "priority";
  const pageNumber = searchParameters.page
    ? parseInt(searchParameters.page, 10) || 1
    : 1;
  const showResponsibility =
    searchParameters.responsibility === "1" && canViewVendors;

  const initialFilters: RegisterFilters = {
    status: searchParameters.status ?? "",
    severity: searchParameters.severity ?? "",
    vendorId: canViewVendors ? (searchParameters.vendorId ?? "") : "",
    sort,
    responsibility: showResponsibility ? "1" : "",
    responsibilityStatus: searchParameters.responsibilityStatus ?? "",
  };

  const [initialResult, summary, vendors] = await Promise.all([
    loadRegisterList(initialFilters, pageNumber),
    getFindingSummary(),
    canViewVendors ? listVendorOptions() : Promise.resolve([]),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={ShieldAlert}
        title={translations("title")}
        description={translations("subtitle")}
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label={translations("stats.open")}
          value={summary.open}
          icon={<AlertTriangle className="size-4" />}
          tone="warning"
        />
        <StatCard
          label={translations("stats.criticalOpen")}
          value={summary.openBySeverity.CRITICAL}
          icon={<ShieldAlert className="size-4" />}
          tone="danger"
        />
        <StatCard
          label={translations("stats.remediated")}
          value={summary.remediated}
          icon={<CircleCheck className="size-4" />}
          tone="success"
        />
        <StatCard
          label={translations("stats.riskAccepted")}
          value={summary.riskAccepted}
          icon={<ShieldCheck className="size-4" />}
          tone="neutral"
        />
      </div>

      <RiskRegisterList
        initialResult={initialResult}
        initialFilters={initialFilters}
        canReview={canReview}
        canViewVendors={canViewVendors}
        vendors={vendors}
      />
    </div>
  );
}
