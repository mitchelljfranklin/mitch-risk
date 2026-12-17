import Link from "next/link";
import { FileDown, TriangleAlert } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { SectionCard } from "@/components/section-card";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import {
  listAllFrameworks,
  getAllMappedControlIds,
  listControlsForGapAnalysis,
} from "@/lib/db/frameworks";
import { computeFrameworkGaps } from "@/lib/framework-gaps";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const translations = await getTranslations("Frameworks.gaps");
  return { title: translations("title") };
}

export default async function FrameworkGapsPage() {
  const user = await requirePermission(PERMISSIONS.FRAMEWORKS_VIEW);
  const translations = await getTranslations("Frameworks.gaps");
  const reportTranslations = await getTranslations("Reports");
  const canViewReport = hasPermission(
    user.permissions,
    PERMISSIONS.ASSESSMENTS_VIEW,
  );

  const frameworks = await listAllFrameworks();
  const mappedControlIds = await getAllMappedControlIds();
  const controls = await listControlsForGapAnalysis();
  const frameworkGaps = computeFrameworkGaps(
    frameworks,
    controls,
    mappedControlIds,
  );

  const hasAnyGaps = frameworkGaps.some((gap) => gap.unmapped.length > 0);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={TriangleAlert}
        title={translations("title")}
        description={translations("subtitle")}
        actions={
          canViewReport ? (
            <Button asChild variant="outline" size="sm">
              <a href="/api/reports/frameworks" download>
                <FileDown aria-hidden="true" className="size-4" />
                {reportTranslations("downloadFrameworkPortfolio")}
              </a>
            </Button>
          ) : null
        }
      />

      {!hasAnyGaps ? (
        <EmptyState
          icon="frameworks"
          title={translations("emptyTitle")}
          description={translations("emptyDescription")}
        />
      ) : (
        <div className="flex flex-col gap-6">
          {frameworkGaps.map((gap) => (
            <SectionCard
              key={gap.frameworkId}
              title={
                <span className="flex flex-wrap items-center gap-2">
                  {gap.frameworkName}
                  {gap.frameworkVersion ? (
                    <span className="text-muted-foreground text-sm font-normal">
                      v{gap.frameworkVersion}
                    </span>
                  ) : null}
                </span>
              }
              actions={
                <Badge variant="secondary" className="text-xs">
                  {translations("covered", {
                    mapped: gap.mapped,
                    total: gap.total,
                  })}
                </Badge>
              }
            >
              {gap.unmapped.length === 0 ? (
                <p className="text-muted-foreground text-sm">
                  {translations("allCovered", { count: gap.total })}
                </p>
              ) : (
                <div className="flex flex-col gap-1">
                  {gap.unmapped.map((control) => (
                    <Link
                      key={control.id}
                      href={`/frameworks/${gap.frameworkId}/controls/${control.id}`}
                      className="hover:bg-accent/40 flex items-center justify-between rounded-md px-2 py-1.5 text-sm"
                    >
                      <span>
                        <span className="font-mono text-xs">
                          {control.code}
                        </span>{" "}
                        {control.title}
                      </span>
                      <span className="text-muted-foreground shrink-0 text-xs">
                        {control.domain}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </SectionCard>
          ))}
        </div>
      )}
    </div>
  );
}
