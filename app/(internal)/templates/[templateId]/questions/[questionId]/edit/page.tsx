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
  getQuestion,
  getTemplateStatus,
  listTemplateQuestions,
} from "@/lib/db/templates";
import { parseConditionalLogic } from "@/lib/portal";
import { normalizeExpectedAnswerForEditor } from "@/lib/schemas/template";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const translations = await getTranslations("Templates.questionPages");
  return { title: translations("editTitle") };
}

type EditQuestionPageProps = {
  params: Promise<{ templateId: string; questionId: string }>;
};

export default async function EditQuestionPage({
  params,
}: EditQuestionPageProps) {
  await requirePermission(PERMISSIONS.TEMPLATES_EDIT);
  await requirePermission(PERMISSIONS.TEMPLATES_VIEW);
  const translations = await getTranslations("Templates.questionPages");
  const builderTranslations = await getTranslations("Templates.builder");
  const { templateId, questionId } = await params;

  const [template, question] = await Promise.all([
    getTemplateStatus(templateId),
    getQuestion(questionId),
  ]);
  if (!template || template.status !== "DRAFT") {
    notFound();
  }
  if (!question || question.section.templateId !== templateId) {
    notFound();
  }

  const [controls, allQuestions] = await Promise.all([
    listControlOptions(),
    listTemplateQuestions(templateId),
  ]);
  const otherQuestions = allQuestions.filter(
    (candidate) => candidate.id !== questionId,
  );

  const options = Array.isArray(question.options)
    ? question.options.map(String)
    : [];
  const expectedAnswer = normalizeExpectedAnswerForEditor(
    question.expectedAnswer,
  );

  const parsedLogic = parseConditionalLogic(question.conditionalLogic);

  return (
    <div className="flex w-full flex-col gap-6">
      <Breadcrumbs
        segments={[
          {
            label: builderTranslations("breadcrumbs.templates"),
            href: "/templates",
          },
          {
            label: template!.name,
            href: `/templates/${templateId}`,
          },
          { label: translations("editBreadcrumb") },
        ]}
      />
      <PageHeader icon={ClipboardList} title={translations("editTitle")} />
      <SettingsSection icon={ClipboardList} title={translations("cardTitle")}>
        <QuestionForm
          templateId={templateId}
          sectionId={question.sectionId}
          questionId={question.id}
          controls={controls}
          selectedControlIds={question.controls.map((link) => link.controlId)}
          otherQuestions={otherQuestions}
          defaults={{
            text: question.text,
            helpText: question.helpText ?? "",
            type: question.type,
            riskWeight: question.riskWeight,
            required: question.required,
            options,
            expectedAnswer,
            conditionMatch: parsedLogic?.match ?? "all",
            conditionRules: parsedLogic?.rules ?? [],
          }}
        />
      </SettingsSection>
    </div>
  );
}
