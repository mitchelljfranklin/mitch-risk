import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { cache } from "react";
import { BookOpen } from "lucide-react";
import { getTranslations } from "next-intl/server";

import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import { getControlWithMappings } from "@/lib/db/templates";
import { SharedResponsibilityToggle } from "@/components/shared-responsibility-toggle";

export const dynamic = "force-dynamic";

// generateMetadata and the page body each need the control — cache() dedupes
// the query to one call per request.
const getControlForRequest = cache(getControlWithMappings);

type ControlDetailPageProps = {
  params: Promise<{ frameworkId: string; controlId: string }>;
};

export async function generateMetadata({
  params,
}: ControlDetailPageProps): Promise<Metadata> {
  const { frameworkId, controlId } = await params;
  const control = await getControlForRequest(controlId);
  if (!control || control.frameworkId !== frameworkId) {
    const translations = await getTranslations("Frameworks.control");
    return { title: translations("notFound") };
  }
  return { title: `${control.code} — ${control.framework.name}` };
}

export default async function ControlDetailPage({
  params,
}: ControlDetailPageProps) {
  const user = await requirePermission(PERMISSIONS.FRAMEWORKS_VIEW);
  const translations = await getTranslations("Frameworks.control");
  const statusTranslations = await getTranslations("Templates.statuses");
  const { frameworkId, controlId } = await params;

  const control = await getControlForRequest(controlId);
  if (!control || control.frameworkId !== frameworkId) {
    notFound();
  }

  const canEdit = hasPermission(user.permissions, PERMISSIONS.FRAMEWORKS_EDIT);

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
          canEdit ? (
            <SharedResponsibilityToggle
              controlId={control.id}
              frameworkId={frameworkId}
              defaultValue={control.isSharedResponsibility}
            />
          ) : null
        }
      />

      <Card>
        <CardHeader>
          <CardTitle>{translations("guidance")}</CardTitle>
        </CardHeader>
        <CardContent className="text-sm">{control.guidance}</CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>
            {translations("mappedQuestions", {
              count: control.questionControls.length,
            })}
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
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
                  <Badge variant="secondary" className="text-xs">
                    {statusTranslations.has(template.status)
                      ? statusTranslations(template.status)
                      : template.status.toLowerCase()}
                  </Badge>
                </Link>
                <ul className="text-muted-foreground ml-4 list-disc text-sm">
                  {template.questions.map((question) => (
                    <li key={question.id}>{question.text}</li>
                  ))}
                </ul>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
