import Link from "next/link";
import { ClipboardList } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { SectionCard } from "@/components/section-card";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import { listTemplates } from "@/lib/db/templates";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const translations = await getTranslations("Templates.list");
  return { title: translations("title") };
}

const STATUS_CLASSES: Record<string, string> = {
  DRAFT: "bg-muted text-muted-foreground",
  PUBLISHED: "bg-success/10 text-success",
  ARCHIVED: "bg-muted text-muted-foreground",
};

export default async function TemplatesPage() {
  const user = await requirePermission(PERMISSIONS.TEMPLATES_VIEW);
  const translations = await getTranslations("Templates.list");
  const statusTranslations = await getTranslations("Templates.statuses");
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
                <Link href="/templates/import">{translations("import")}</Link>
              </Button>
              <Button asChild>
                <Link href="/templates/new">{translations("new")}</Link>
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
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {templates.map((template) => (
            <Link key={template.id} href={`/templates/${template.id}`}>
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
                    <Badge
                      variant="secondary"
                      className={
                        STATUS_CLASSES[template.status] ??
                        "bg-muted text-muted-foreground"
                      }
                    >
                      {statusTranslations.has(template.status)
                        ? statusTranslations(template.status)
                        : template.status.toLowerCase()}
                    </Badge>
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
