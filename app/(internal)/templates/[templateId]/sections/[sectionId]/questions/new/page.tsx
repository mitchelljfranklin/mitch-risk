import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { ClipboardList } from "lucide-react";
import { QuestionForm } from "@/components/question-form";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { PageHeader } from "@/components/page-header";
import { SettingsSection } from "@/components/settings-section";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS } from "@/lib/permissions";
import { listControlOptions } from "@/lib/db/frameworks";
import {
  getSectionForTemplate,
  getTemplateStatus,
  listTemplateQuestions,
} from "@/lib/db/templates";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const translations = await getTranslations("Templates.questionPages");
  return { title: translations("addTitle") };
}

type NewQuestionPageProps = {
  params: Promise<{ templateId: string; sectionId: string }>;
};

export default async function NewQuestionPage({
  params,
}: NewQuestionPageProps) {
  await requirePermission(PERMISSIONS.TEMPLATES_EDIT);
  await requirePermission(PERMISSIONS.TEMPLATES_VIEW);
  const translations = await getTranslations("Templates.questionPages");
  const builderTranslations = await getTranslations("Templates.builder");
  const { templateId, sectionId } = await params;

  const [template, section] = await Promise.all([
    getTemplateStatus(templateId),
    getSectionForTemplate(templateId, sectionId),
  ]);
  if (!template || template.status !== "DRAFT" || !section) {
    notFound();
  }

  const [controls, otherQuestions] = await Promise.all([
    listControlOptions(),
    listTemplateQuestions(templateId),
  ]);

  return (
    <div className="flex w-full flex-col gap-6">
      <Breadcrumbs
        segments={[
          {
            label: builderTranslations("breadcrumbs.templates"),
            href: "/templates",
          },
          {
            label: template.name,
            href: `/templates/${templateId}`,
          },
          { label: translations("addBreadcrumb") },
        ]}
      />
      <PageHeader icon={ClipboardList} title={translations("addTitle")} />
      <SettingsSection icon={ClipboardList} title={translations("cardTitle")}>
        <QuestionForm
          templateId={templateId}
          sectionId={sectionId}
          controls={controls}
          selectedControlIds={[]}
          otherQuestions={otherQuestions}
        />
      </SettingsSection>
    </div>
  );
}
