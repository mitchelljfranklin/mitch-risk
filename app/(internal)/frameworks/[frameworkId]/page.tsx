import { firstSearchParam, type RawSearchParams } from "@/lib/search-params";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { Library, Trash2 } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { Breadcrumbs } from "@/components/breadcrumbs";
import { EmptyState } from "@/components/empty-state";
import { FilterSearchBar } from "@/components/filter-search-bar";
import { InfoCallout } from "@/components/info-callout";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { requirePermission } from "@/lib/auth";
import { generateGatedMetadataTitle } from "@/lib/page-metadata";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import {
  countControlsForFramework,
  getFramework,
  listControls,
} from "@/lib/db/frameworks";
import { deleteFrameworkAction } from "@/lib/actions/frameworks";
import { SharedResponsibilityToggle } from "@/components/shared-responsibility-toggle";

export const dynamic = "force-dynamic";

type FrameworkDetailPageProps = {
  params: Promise<{ frameworkId: string }>;
  searchParams: Promise<RawSearchParams>;
};

export async function generateMetadata({
  params,
}: FrameworkDetailPageProps): Promise<Metadata> {
  return generateGatedMetadataTitle({
    permissions: [PERMISSIONS.FRAMEWORKS_VIEW],
    namespace: "Frameworks.detail",
    load: async () => {
      const { frameworkId } = await params;
      return getFramework(frameworkId);
    },
    formatTitle: (framework) => framework.name,
  });
}

export default async function FrameworkDetailPage({
  params,
  searchParams,
}: FrameworkDetailPageProps) {
  const user = await requirePermission(PERMISSIONS.FRAMEWORKS_VIEW);
  const translations = await getTranslations("Frameworks.detail");
  const listTranslations = await getTranslations("Frameworks.list");
  const { frameworkId } = await params;
  const searchQuery = firstSearchParam((await searchParams).q);
  const hasSearch = Boolean(searchQuery?.trim());

  const framework = await getFramework(frameworkId);
  if (!framework) {
    notFound();
  }

  const [controls, totalControlCount] = await Promise.all([
    listControls(frameworkId, searchQuery),
    hasSearch
      ? countControlsForFramework(frameworkId)
      : Promise.resolve<number | null>(null),
  ]);
  const allControlCount = totalControlCount ?? controls.length;
  const canDelete = hasPermission(
    user.permissions,
    PERMISSIONS.FRAMEWORKS_DELETE,
  );
  const canEdit = hasPermission(user.permissions, PERMISSIONS.FRAMEWORKS_EDIT);

  const controlsByDomain = new Map<string, typeof controls>();
  for (const control of controls) {
    const existing = controlsByDomain.get(control.domain) ?? [];
    existing.push(control);
    controlsByDomain.set(control.domain, existing);
  }

  return (
    <div className="flex flex-col gap-6">
      <Breadcrumbs
        segments={[
          { label: translations("breadcrumbs"), href: "/frameworks" },
          { label: framework.name },
        ]}
      />
      <PageHeader
        icon={Library}
        title={
          <span className="flex flex-wrap items-center gap-2">
            <span dir="auto">{framework.name}</span>
            <Badge variant="outline">v{framework.version}</Badge>
          </span>
        }
        description={
          framework.description ? (
            <span dir="auto">{framework.description}</span>
          ) : undefined
        }
        actions={
          canDelete ? (
            <form
              id={`delete-framework-${frameworkId}`}
              action={deleteFrameworkAction}
            >
              <input type="hidden" name="frameworkId" value={frameworkId} />
              <ConfirmDialog
                title={listTranslations("deleteTitle", {
                  name: framework.name,
                  version: framework.version,
                })}
                description={listTranslations("deleteDescription", {
                  count: allControlCount,
                })}
                confirmLabel={listTranslations("delete")}
                formId={`delete-framework-${frameworkId}`}
              >
                <Button type="button" variant="destructive" size="sm">
                  <Trash2 aria-hidden="true" className="size-4" />
                  {translations("deleteFramework")}
                </Button>
              </ConfirmDialog>
            </form>
          ) : null
        }
      />

      <InfoCallout title={translations("sharedDefinitionTitle")}>
        {translations("sharedDefinition")}
      </InfoCallout>

      <div className="bg-background sticky top-[var(--app-header-height)] z-10 pb-2">
        <FilterSearchBar
          id="framework-control-search"
          label={translations("searchLabel")}
          placeholder={translations("searchPlaceholder")}
          className="bg-card/95 backdrop-blur"
          trailing={
            <span className="text-muted-foreground text-xs tabular-nums">
              {listTranslations("controls", { count: controls.length })}
            </span>
          }
        />
      </div>

      {controls.length === 0 ? (
        <EmptyState
          compact
          icon="frameworks"
          title={
            hasSearch
              ? translations("noControlsTitle")
              : translations("emptyTitle")
          }
          description={
            hasSearch
              ? translations("noControlsDescription")
              : translations("emptyDescription")
          }
          action={
            hasSearch ? (
              <Button asChild variant="outline" size="sm">
                <Link href={`/frameworks/${frameworkId}`}>
                  {translations("clearSearch")}
                </Link>
              </Button>
            ) : null
          }
        />
      ) : (
        <div className="flex flex-col gap-6">
          {[...controlsByDomain.entries()].map(([domain, domainControls]) => (
            <section key={domain} className="flex flex-col gap-2">
              <div className="border-border/60 flex flex-wrap items-baseline justify-between gap-2 border-b pb-2">
                <h2 dir="auto" className="text-sm font-semibold">
                  {domain}
                </h2>
                <span className="text-muted-foreground text-xs tabular-nums">
                  {listTranslations("controls", {
                    count: domainControls.length,
                  })}
                </span>
              </div>
              <div className="flex flex-col divide-y rounded-lg border">
                {domainControls.map((control) => (
                  <div key={control.id} className="flex items-center gap-3 p-3">
                    <Link
                      href={`/frameworks/${frameworkId}/controls/${control.id}`}
                      className="hover:bg-accent/40 focus-visible:ring-ring -m-3 flex min-w-0 flex-1 items-center gap-3 rounded-md p-3 transition-colors focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset"
                    >
                      <Badge
                        variant="outline"
                        dir="ltr"
                        className="shrink-0 font-mono text-xs"
                      >
                        {control.code}
                      </Badge>
                      <span
                        dir="auto"
                        className="min-w-0 flex-1 text-sm break-words"
                      >
                        {control.title}
                      </span>
                    </Link>
                    {canEdit ? (
                      <SharedResponsibilityToggle
                        controlId={control.id}
                        defaultValue={control.isSharedResponsibility}
                        controlLabel={`${control.code} ${control.title}`}
                      />
                    ) : null}
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
