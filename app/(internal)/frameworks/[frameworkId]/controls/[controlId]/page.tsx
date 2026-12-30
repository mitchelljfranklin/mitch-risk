import { firstSearchParam, type RawSearchParams } from "@/lib/search-params";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { cache } from "react";
import { ArrowLeft, BookOpen } from "lucide-react";
import { getTranslations } from "next-intl/server";

import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { EmptyState } from "@/components/empty-state";
import { InfoCallout } from "@/components/info-callout";
import { PageHeader } from "@/components/page-header";
import { SectionCard } from "@/components/section-card";
import { TemplateStatusBadge } from "@/components/template-status-badge";
import { requirePermission } from "@/lib/auth";
import { generateGatedMetadataTitle } from "@/lib/page-metadata";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import { getControlWithMappings } from "@/lib/db/templates";
import { SharedResponsibilityToggle } from "@/components/shared-responsibility-toggle";

export const dynamic = "force-dynamic";

// generateMetadata and the page body each need the control — cache() dedupes
// the query to one call per request.
const getControlForRequest = cache(getControlWithMappings);

type ControlDetailPageProps = {
  params: Promise<{ frameworkId: string; controlId: string }>;
  searchParams: Promise<RawSearchParams>;
};

export async function generateMetadata({
  params,
}: ControlDetailPageProps): Promise<Metadata> {
  return generateGatedMetadataTitle({
    permissions: [PERMISSIONS.FRAMEWORKS_VIEW],
    namespace: "Frameworks.control",
    load: async () => {
      const { frameworkId, controlId } = await params;
      const control = await getControlForRequest(controlId);
      if (!control || control.frameworkId !== frameworkId) return null;
      return control;
    },
    formatTitle: (control) => `${control.code} — ${control.framework.name}`,
  });
}

export default async function ControlDetailPage({
  params,
  searchParams,
}: ControlDetailPageProps) {
  const user = await requirePermission(PERMISSIONS.FRAMEWORKS_VIEW);
  const translations = await getTranslations("Frameworks.control");
  const frameworksTranslations = await getTranslations("Frameworks.detail");
  const { frameworkId, controlId } = await params;
  const back = firstSearchParam((await searchParams).back);
  const backHref =
    back && (back.startsWith("/vendors/") || back === "/vendors") ? back : null;

  const control = await getControlForRequest(controlId);
  if (!control || control.frameworkId !== frameworkId) {
    notFound();
  }

  const canEdit = hasPermission(user.permissions, PERMISSIONS.FRAMEWORKS_EDIT);
  const canViewTemplates = hasPermission(
    user.permissions,
    PERMISSIONS.TEMPLATES_VIEW,
  );

  // Group mapped questions by template.
  const templateMap = new Map<
    string,
    {
      id: string;
      name: string;
      version: number;
      status: string;
      questions: { id: string; text: string }[];
    }
  >();
  for (const link of control.questionControls) {
    const template = link.question.section.template;
    const entry = templateMap.get(template.id) ?? {
      id: template.id,
      name: template.name,
      version: template.version,
      status: template.status,
      questions: [],
    };
    entry.questions.push({ id: link.question.id, text: link.question.text });
    templateMap.set(template.id, entry);
  }
  const mappedTemplates = [...templateMap.values()];

  return (
    <div className="flex w-full flex-col gap-6">
      <Breadcrumbs
        segments={[
          { label: translations("breadcrumbs"), href: "/frameworks" },
          {
            label: `${control.framework.name} ${control.framework.version}`,
            href: `/frameworks/${frameworkId}`,
          },
          { label: control.title },
        ]}
      />
      <PageHeader
        icon={BookOpen}
        title={
          <span className="flex flex-wrap items-center gap-3">
            <Badge variant="outline" className="font-mono">
              {control.code}
            </Badge>
            {control.title}
          </span>
        }
        description={control.domain}
        actions={
          <>
            {backHref ? (
              <Button asChild variant="outline" size="sm">
                <Link href={backHref}>
                  <ArrowLeft
                    aria-hidden="true"
                    className="size-4 rtl:rotate-180"
                  />
                  {translations("backToFrameworkResults")}
                </Link>
              </Button>
            ) : null}
            {canEdit ? (
              <SharedResponsibilityToggle
                controlId={control.id}
                defaultValue={control.isSharedResponsibility}
                controlLabel={`${control.code} ${control.title}`}
              />
            ) : null}
          </>
        }
      />

      <InfoCallout title={frameworksTranslations("sharedDefinitionTitle")}>
        {frameworksTranslations("sharedDefinition")}
      </InfoCallout>

      <SectionCard title={translations("guidance")}>
        <p className="text-sm">{control.guidance}</p>
      </SectionCard>

      {canViewTemplates ? (
        <SectionCard
          title={translations("mappedQuestions", {
            count: control.questionControls.length,
          })}
        >
          <div className="flex flex-col gap-4">
            {mappedTemplates.length === 0 ? (
              <EmptyState
                compact
                icon="templates"
                title={translations("noMappedTitle")}
                description={translations("noMappedDescription")}
              />
            ) : (
              mappedTemplates.map((template) => (
                <div key={template.id} className="flex flex-col gap-1">
                  <Link
                    href={`/templates/${template.id}`}
                    className="flex items-center gap-2 text-sm font-medium hover:underline"
                  >
                    {template.name}
                    <Badge variant="outline" className="text-xs">
                      v{template.version}
                    </Badge>
                    <TemplateStatusBadge status={template.status} />
                  </Link>
                  <ul className="text-muted-foreground ms-4 list-disc text-sm">
                    {template.questions.map((question) => (
                      <li key={question.id}>{question.text}</li>
                    ))}
                  </ul>
                </div>
              ))
            )}
          </div>
        </SectionCard>
      ) : null}
    </div>
  );
}
