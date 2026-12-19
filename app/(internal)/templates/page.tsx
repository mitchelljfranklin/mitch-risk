import Link from "next/link";
import { ClipboardList, Plus, Upload } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { SectionCard } from "@/components/section-card";
import { TemplateStatusBadge } from "@/components/template-status-badge";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import { listTemplates } from "@/lib/db/templates";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const translations = await getTranslations("Templates.list");
  return { title: translations("title") };
}

export default async function TemplatesPage() {
  const user = await requirePermission(PERMISSIONS.TEMPLATES_VIEW);
  const translations = await getTranslations("Templates.list");
  const canCreateTemplate = hasPermission(
    user.permissions,
    PERMISSIONS.TEMPLATES_CREATE,
  );
  const templates = await listTemplates();

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={ClipboardList}
        title={translations("title")}
        description={translations("subtitle")}
        actions={
          canCreateTemplate ? (
            <>
              <Button asChild variant="outline">
                <Link href="/templates/import">
                  <Upload aria-hidden="true" className="size-4" />
                  {translations("import")}
                </Link>
              </Button>
              <Button asChild>
                <Link href="/templates/new">
                  <Plus aria-hidden="true" className="size-4" />
                  {translations("new")}
                </Link>
              </Button>
            </>
          ) : null
        }
      />

      {templates.length === 0 ? (
        <EmptyState
          icon="templates"
          title={translations("emptyTitle")}
          description={translations("emptyDescription")}
          action={
            canCreateTemplate ? (
              <Button asChild>
                <Link href="/templates/new">
                  <Plus aria-hidden="true" className="size-4" />
                  {translations("new")}
                </Link>
              </Button>
            ) : null
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {templates.map((template) => (
            <Link
              key={template.id}
              href={`/templates/${template.id}`}
              className="focus-visible:ring-ring focus-visible:ring-offset-background rounded-xl focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
            >
              <SectionCard
                className="hover:bg-accent/40 h-full transition-colors"
                title={<span className="block truncate">{template.name}</span>}
                description={
                  template.description ? (
                    <span className="line-clamp-2">{template.description}</span>
                  ) : undefined
                }
                actions={
                  <div className="flex items-center gap-2">
                    <Badge variant="outline">v{template.version}</Badge>
                    <TemplateStatusBadge status={template.status} />
                  </div>
                }
              >
                <p className="text-muted-foreground text-sm">
                  {translations("sections", {
                    count: template._count.sections,
                  })}
                </p>
              </SectionCard>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
