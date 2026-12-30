import { coerceSearchParams, type RawSearchParams } from "@/lib/search-params";
import Link from "next/link";
import { FileDown, Library, Trash2, TriangleAlert, Upload } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EmptyState } from "@/components/empty-state";
import { FlashToast } from "@/components/flash-toast";
import { PageHeader } from "@/components/page-header";
import { SectionCard } from "@/components/section-card";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import { listFrameworks } from "@/lib/db/frameworks";
import { deleteFrameworkAction } from "@/lib/actions/frameworks";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const translations = await getTranslations("Frameworks.list");
  return { title: translations("title") };
}

type FrameworksPageProps = {
  searchParams: Promise<RawSearchParams>;
};

export default async function FrameworksPage({
  searchParams,
}: FrameworksPageProps) {
  const user = await requirePermission(PERMISSIONS.FRAMEWORKS_VIEW);
  const translations = await getTranslations("Frameworks.list");
  const reportTranslations = await getTranslations("Reports");
  const [frameworks, rawSearchParams] = await Promise.all([
    listFrameworks(),
    searchParams,
  ]);
  const sp = coerceSearchParams(rawSearchParams);
  const canEdit = hasPermission(user.permissions, PERMISSIONS.FRAMEWORKS_EDIT);
  const canViewReport = hasPermission(
    user.permissions,
    PERMISSIONS.ASSESSMENTS_VIEW,
  );
  const canDelete = hasPermission(
    user.permissions,
    PERMISSIONS.FRAMEWORKS_DELETE,
  );
  const deleteBlockedCount = sp.deleteBlocked ? Number(sp.deleteBlocked) : 0;

  return (
    <div className="flex flex-col gap-6">
      {deleteBlockedCount > 0 ? (
        <FlashToast
          variant="error"
          message={translations("deleteBlocked", {
            count: deleteBlockedCount,
          })}
          clearQueryParams={["deleteBlocked"]}
        />
      ) : null}
      <PageHeader
        icon={Library}
        title={translations("title")}
        description={translations("subtitle")}
        actions={
          <>
            {canEdit ? (
              <Button asChild variant="outline" size="sm">
                <Link href="/frameworks/import">
                  <Upload aria-hidden="true" className="size-4" />
                  {translations("import")}
                </Link>
              </Button>
            ) : null}
            <Button asChild variant="outline" size="sm">
              <Link href="/frameworks/gaps">
                <TriangleAlert aria-hidden="true" className="size-4" />
                {translations("gaps")}
              </Link>
            </Button>
            {canViewReport ? (
              <Button asChild variant="outline" size="sm">
                <a href="/api/reports/frameworks" download>
                  <FileDown aria-hidden="true" className="size-4" />
                  {reportTranslations("downloadFrameworkPortfolio")}
                </a>
              </Button>
            ) : null}
          </>
        }
      />

      {frameworks.length === 0 ? (
        <EmptyState
          icon="frameworks"
          title={translations("emptyTitle")}
          description={translations("emptyDescription")}
          action={
            canEdit ? (
              <Button asChild>
                <Link href="/frameworks/import">
                  <Upload aria-hidden="true" className="size-4" />
                  {translations("import")}
                </Link>
              </Button>
            ) : null
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {frameworks.map((framework) => (
            <SectionCard
              key={framework.id}
              className="hover:border-primary/30 relative flex h-full flex-col transition-colors [&>div:last-child]:mt-auto"
              title={
                <Link
                  href={`/frameworks/${framework.id}`}
                  dir="auto"
                  className="hover:text-primary-text focus-visible:ring-ring focus-visible:ring-offset-background block truncate rounded-md after:absolute after:inset-0 after:content-[''] focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
                >
                  {framework.name}
                </Link>
              }
              description={
                framework.description ? (
                  <span dir="auto" className="line-clamp-2">
                    {framework.description}
                  </span>
                ) : undefined
              }
              actions={<Badge variant="outline">v{framework.version}</Badge>}
            >
              <div className="flex items-center justify-between gap-3">
                <p className="text-muted-foreground text-sm">
                  {translations("controls", {
                    count: framework._count.controls,
                  })}
                </p>
                {canDelete ? (
                  <form
                    id={`delete-framework-${framework.id}`}
                    action={deleteFrameworkAction}
                    className="relative z-10"
                  >
                    <input
                      type="hidden"
                      name="frameworkId"
                      value={framework.id}
                    />
                    <ConfirmDialog
                      title={translations("deleteTitle", {
                        name: framework.name,
                        version: framework.version,
                      })}
                      description={translations("deleteDescription", {
                        count: framework._count.controls,
                      })}
                      confirmLabel={translations("delete")}
                      formId={`delete-framework-${framework.id}`}
                    >
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="text-destructive-text hover:bg-destructive/10 hover:text-destructive-text"
                      >
                        <Trash2 aria-hidden="true" className="size-4" />
                        {translations("delete")}
                      </Button>
                    </ConfirmDialog>
                  </form>
                ) : null}
              </div>
            </SectionCard>
          ))}
        </div>
      )}
    </div>
  );
}
