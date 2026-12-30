import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { ClipboardList } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { Badge } from "@/components/ui/badge";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { PageHeader } from "@/components/page-header";
import { TemplatePreview } from "@/components/template-preview";
import { TemplateStatusBadge } from "@/components/template-status-badge";
import { requirePermission } from "@/lib/auth";
import { generateGatedMetadataTitle } from "@/lib/page-metadata";
import { PERMISSIONS } from "@/lib/permissions";
import { getTemplateForBuilder } from "@/lib/db/templates";

export const dynamic = "force-dynamic";

type PreviewPageProps = {
  params: Promise<{ templateId: string }>;
};

export async function generateMetadata({
  params,
}: PreviewPageProps): Promise<Metadata> {
  return generateGatedMetadataTitle({
    permissions: [PERMISSIONS.TEMPLATES_VIEW],
    namespace: "Templates.preview",
    load: async () => {
      const { templateId } = await params;
      return getTemplateForBuilder(templateId);
    },
    formatTitle: (template, translations) =>
      translations("title", { name: template.name }),
  });
}

export default async function TemplatePreviewPage({
  params,
}: PreviewPageProps) {
  await requirePermission(PERMISSIONS.TEMPLATES_VIEW);
  const translations = await getTranslations("Templates.preview");
  const builderTranslations = await getTranslations("Templates.builder");
  const { templateId } = await params;
  const template = await getTemplateForBuilder(templateId);
  if (!template) {
    notFound();
  }

  return (
    <div className="flex flex-col gap-6">
      <Breadcrumbs
        segments={[
          {
            label: builderTranslations("breadcrumbs.templates"),
            href: "/templates",
          },
          { label: template.name, href: `/templates/${templateId}` },
          { label: translations("breadcrumb") },
        ]}
      />
      <PageHeader
        icon={ClipboardList}
        title={
          <span className="flex flex-wrap items-center gap-2">
            {template.name}
            <Badge variant="outline">v{template.version}</Badge>
            <TemplateStatusBadge status={template.status} />
          </span>
        }
        description={translations("description")}
      />

      <TemplatePreview template={template} />
    </div>
  );
}
