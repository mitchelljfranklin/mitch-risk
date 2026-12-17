import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { Library, Trash2 } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { SearchInput } from "@/components/search-input";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { EmptyState } from "@/components/empty-state";
import { InfoCallout } from "@/components/info-callout";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import { getFramework, listControls } from "@/lib/db/frameworks";
import { deleteFrameworkAction } from "@/lib/actions/frameworks";
import { SharedResponsibilityToggle } from "@/components/shared-responsibility-toggle";

export const dynamic = "force-dynamic";

type FrameworkDetailPageProps = {
  params: Promise<{ frameworkId: string }>;
  searchParams: Promise<{ q?: string }>;
};

export async function generateMetadata({
  params,
}: FrameworkDetailPageProps): Promise<Metadata> {
  const { frameworkId } = await params;
  const framework = await getFramework(frameworkId);
  if (!framework) {
    const translations = await getTranslations("Frameworks.detail");
    return { title: translations("notFound") };
  }
  return { title: framework.name };
}

export default async function FrameworkDetailPage({
  params,
  searchParams,
}: FrameworkDetailPageProps) {
  const user = await requirePermission(PERMISSIONS.FRAMEWORKS_VIEW);
  const translations = await getTranslations("Frameworks.detail");
  const listTranslations = await getTranslations("Frameworks.list");
  const { frameworkId } = await params;
  const { q: searchQuery } = await searchParams;

  const framework = await getFramework(frameworkId);
  if (!framework) {
    notFound();
  }

  const controls = await listControls(frameworkId, searchQuery);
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
          <span className="flex flex-wrap items-center gap-3">
            {framework.name}
            <Badge variant="secondary">v{framework.version}</Badge>
          </span>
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
                  count: controls.length,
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

      <div className="bg-background sticky top-14 z-10 pb-2">
        <SearchInput placeholder={translations("searchPlaceholder")} />
      </div>

      {controls.length === 0 ? (
        <EmptyState
          compact
          icon="frameworks"
          title={translations("noControlsTitle")}
          description={translations("noControlsDescription")}
        />
      ) : (
        <div className="flex flex-col gap-6">
          {[...controlsByDomain.entries()].map(([domain, domainControls]) => (
            <section key={domain} className="flex flex-col gap-2">
              <h2 className="text-muted-foreground text-sm font-medium">
                {domain}
              </h2>
              <div className="flex flex-col divide-y rounded-lg border">
                {domainControls.map((control) => (
                  <div key={control.id} className="flex items-center gap-3 p-3">
                    <Link
                      href={`/frameworks/${frameworkId}/controls/${control.id}`}
                      className="hover:bg-accent/40 -m-3 flex flex-1 items-center gap-3 p-3 transition-colors"
                    >
                      <Badge variant="outline" className="font-mono">
                        {control.code}
                      </Badge>
                      <span className="text-sm">{control.title}</span>
                    </Link>
                    {canEdit ? (
                      <SharedResponsibilityToggle
                        controlId={control.id}
                        frameworkId={frameworkId}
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
