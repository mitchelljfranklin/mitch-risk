import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";

import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/empty-state";
import { ScoreBadge } from "@/components/score-badge";
import { SectionCard } from "@/components/section-card";
import { VendorTierBadge } from "@/components/vendor-tier-badge";
import { type ScoreThresholds } from "@/lib/utils";

type DeficientControlSummary = {
  code: string;
  title: string;
  vendorCount: number;
};

type PortfolioVendorSummary = {
  id: string;
  name: string;
  tier: string | null;
  overallScore: number | null;
  overdueCount: number;
  latestAssessmentTitle: string | null;
  latestAssessmentDate: Date | null;
};

export async function TopDeficientControlsCard({
  controls,
  totalVendors,
}: {
  controls: DeficientControlSummary[];
  totalVendors: number;
}) {
  const translations = await getTranslations("Dashboard");
  const portfolioTranslations = await getTranslations("PortfolioOverview");

  return (
    <SectionCard
      title={translations("topControls")}
      actions={
        <Link
          href="/risk-register"
          className="text-muted-foreground hover:text-primary-text text-xs font-normal"
        >
          {translations("viewRiskRegister")}
        </Link>
      }
    >
      {controls.length === 0 ? (
        <EmptyState
          compact
          icon="frameworks"
          title={portfolioTranslations("topControlsEmpty")}
        />
      ) : (
        <div className="flex flex-col divide-y rounded-lg border">
          {controls.slice(0, 5).map((control) => (
            <div
              key={control.code}
              className="flex items-center justify-between gap-4 p-3"
            >
              <div className="flex min-w-0 items-center gap-3">
                <Badge variant="outline" className="shrink-0 font-mono text-xs">
                  {control.code}
                </Badge>
                <span
                  dir="auto"
                  className="min-w-0 truncate text-sm font-medium"
                >
                  {control.title}
                </span>
              </div>
              <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                {control.vendorCount}/{totalVendors}
              </span>
            </div>
          ))}
        </div>
      )}
    </SectionCard>
  );
}

export async function HighestRiskVendorsCard({
  vendors,
  thresholds,
}: {
  vendors: PortfolioVendorSummary[];
  thresholds: ScoreThresholds;
}) {
  const translations = await getTranslations("Dashboard");
  const commonTranslations = await getTranslations("Common");
  const dateFormatter = await getFormatter();
  const topRiskVendors = [...vendors]
    .sort(
      (firstVendor, secondVendor) =>
        (firstVendor.overallScore ?? Infinity) -
        (secondVendor.overallScore ?? Infinity),
    )
    .slice(0, 6);

  return (
    <SectionCard
      title={translations("highestRisk")}
      actions={
        <Link
          href="/vendors"
          className="text-muted-foreground hover:text-primary-text text-xs font-normal"
        >
          {translations("viewAllVendors")}
        </Link>
      }
    >
      {topRiskVendors.length === 0 ? (
        <EmptyState
          compact
          icon="vendors"
          title={translations("emptyReadOnly")}
        />
      ) : (
        <div className="flex flex-col divide-y rounded-lg border">
          {topRiskVendors.map((vendor) => (
            <Link
              key={vendor.id}
              href={`/vendors/${vendor.id}`}
              className="hover:bg-accent/40 flex items-center justify-between gap-4 p-3 transition-colors"
            >
              <div className="flex min-w-0 flex-col">
                <span dir="auto" className="truncate text-sm font-medium">
                  {vendor.name}
                </span>
                <span
                  dir="auto"
                  className="text-muted-foreground truncate text-xs"
                >
                  {vendor.latestAssessmentTitle ??
                    translations("noAssessments")}
                  {vendor.latestAssessmentDate
                    ? ` · ${dateFormatter.dateTime(
                        vendor.latestAssessmentDate,
                        {
                          day: "2-digit",
                          month: "short",
                          year: "numeric",
                        },
                      )}`
                    : ""}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-3">
                {vendor.overdueCount > 0 ? (
                  <Badge variant="destructive">
                    {translations("overdue", {
                      count: vendor.overdueCount,
                    })}
                  </Badge>
                ) : vendor.tier ? (
                  <VendorTierBadge
                    tier={vendor.tier}
                    label={
                      commonTranslations.has(`tiers.${vendor.tier}`)
                        ? commonTranslations(`tiers.${vendor.tier}`)
                        : vendor.tier
                    }
                  />
                ) : null}
                <ScoreBadge
                  score={vendor.overallScore}
                  thresholds={thresholds}
                  size="sm"
                />
              </div>
            </Link>
          ))}
        </div>
      )}
    </SectionCard>
  );
}
