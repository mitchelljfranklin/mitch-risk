import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";

import { Breadcrumbs } from "@/components/breadcrumbs";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ActionGroup } from "@/components/action-group";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { ControlCodePills } from "@/components/control-code-pills";
import { EmptyState } from "@/components/empty-state";
import { DuplicateTemplateMenuItem } from "@/components/duplicate-template-menu-item";
import { InfoCallout } from "@/components/info-callout";
import { SectionCard } from "@/components/section-card";
import { TemplateStatusBadge } from "@/components/template-status-badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import {
  BadgeCheck,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ClipboardList,
  CopyPlus,
  EyeOff,
  Pencil,
  Plus,
  Save,
  Trash2,
  MoreHorizontal,
} from "lucide-react";
import {
  addSectionAction,
  createNewVersionAction,
  deleteQuestionAction,
  deleteSectionAction,
  deleteTemplateAction,
  duplicateTemplateAction,
  moveQuestionAction,
  moveSectionAction,
  publishTemplateAction,
  unpublishTemplateAction,
  updateSectionAction,
  updateTemplateAction,
} from "@/lib/actions/templates";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import {
  getTemplateForBuilder,
  getTemplateVersionChain,
} from "@/lib/db/templates";
import { summarizeConditionalLogic } from "@/lib/portal";
import { prisma } from "@/lib/prisma";
import { SEVERITY_STYLES } from "@/lib/schemas/assessment";

export const dynamic = "force-dynamic";

type BuilderPageProps = {
  params: Promise<{ templateId: string }>;
};

export async function generateMetadata({
  params,
}: BuilderPageProps): Promise<Metadata> {
  const { templateId } = await params;
  const template = await prisma.template.findUnique({
    where: { id: templateId },
    select: { name: true },
  });
  if (!template) {
    const translations = await getTranslations("Templates.builder");
    return { title: translations("notFound") };
  }
  return { title: template.name };
}

export default async function TemplateBuilderPage({
  params,
}: BuilderPageProps) {
  const user = await requirePermission(PERMISSIONS.TEMPLATES_VIEW);
  const translations = await getTranslations("Templates.builder");
  const commonTranslations = await getTranslations("Common");
  const conditionTranslations = await getTranslations("Templates.conditions");
  const dateFormatter = await getFormatter();
  const canEditTemplate = hasPermission(
    user.permissions,
    PERMISSIONS.TEMPLATES_EDIT,
  );
  const canDeleteTemplate = hasPermission(
    user.permissions,
    PERMISSIONS.TEMPLATES_DELETE,
  );
  const canCreateTemplate = hasPermission(
    user.permissions,
    PERMISSIONS.TEMPLATES_CREATE,
  );
  const { templateId } = await params;
  const template = await getTemplateForBuilder(templateId);
  if (!template) {
    notFound();
  }

  const isDraft = template.status === "DRAFT";
  const canEditDraft = isDraft && canEditTemplate;
  const versionChain = await getTemplateVersionChain(templateId);

  const questionText = new Map<string, string>();
  for (const section of template.sections) {
    for (const question of section.questions) {
      questionText.set(question.id, question.text);
    }
  }

  return (
    <div className="flex w-full flex-col gap-6">
      <Breadcrumbs
        segments={[
          { label: translations("breadcrumbs.templates"), href: "/templates" },
          { label: template.name },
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
        description={template.description || undefined}
        actions={
          <ActionGroup>
            {canEditTemplate && isDraft ? (
              <form action={publishTemplateAction}>
                <input type="hidden" name="templateId" value={template.id} />
                <Button type="submit">
                  <BadgeCheck aria-hidden="true" className="size-4" />
                  {translations("actions.publish")}
                </Button>
              </form>
            ) : null}
            {canCreateTemplate && !isDraft ? (
              <form action={createNewVersionAction}>
                <input type="hidden" name="templateId" value={template.id} />
                <Button type="submit" variant="outline">
                  <CopyPlus aria-hidden="true" className="size-4" />
                  {translations("actions.newVersion")}
                </Button>
              </form>
            ) : null}
            {canEditTemplate && !isDraft && template.status === "PUBLISHED" ? (
              <form action={unpublishTemplateAction}>
                <input type="hidden" name="templateId" value={template.id} />
                <Button type="submit" variant="ghost">
                  <EyeOff aria-hidden="true" className="size-4" />
                  {translations("actions.unpublish")}
                </Button>
              </form>
            ) : null}
            {canDeleteTemplate ? (
              <form
                id={`delete-template-${template.id}`}
                action={deleteTemplateAction}
              >
                <input type="hidden" name="templateId" value={template.id} />
                <ConfirmDialog
                  title={translations("actions.deleteTitle")}
                  description={translations("actions.deleteDescription", {
                    name: template.name,
                  })}
                  formId={`delete-template-${template.id}`}
                >
                  <Button type="button" variant="destructive">
                    <Trash2 aria-hidden="true" className="size-4" />
                    {translations("actions.delete")}
                  </Button>
                </ConfirmDialog>
              </form>
            ) : null}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={translations("actions.menuAriaLabel")}
                >
                  <MoreHorizontal aria-hidden="true" className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem asChild>
                  <Link href={`/templates/${template.id}/preview`}>
                    {translations("actions.preview")}
                  </Link>
                </DropdownMenuItem>
                {canCreateTemplate ? <DuplicateTemplateMenuItem /> : null}
                <DropdownMenuItem asChild>
                  <a href={`/api/templates/${template.id}/export`} download>
                    {translations("actions.export")}
                  </a>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            {canCreateTemplate ? (
              <form
                id="duplicate-template-form"
                action={duplicateTemplateAction}
                className="hidden"
              >
                <input type="hidden" name="templateId" value={template.id} />
              </form>
            ) : null}
          </ActionGroup>
        }
      />

      {versionChain.length > 1 ? (
        <SectionCard title={translations("versionHistory")}>
          <div className="flex flex-wrap items-center gap-2">
            {versionChain.map((version, versionIndex) => (
              <span key={version.id} className="flex items-center gap-2">
                {versionIndex > 0 ? (
                  <ChevronRight
                    aria-hidden="true"
                    className="text-muted-foreground size-3.5 rtl:rotate-180"
                  />
                ) : null}
                <Link
                  href={`/templates/${version.id}`}
                  aria-current={version.id === templateId ? "page" : undefined}
                  className={`hover:bg-accent focus-visible:ring-ring focus-visible:ring-offset-background flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none ${
                    version.id === templateId ? "border-primary bg-accent" : ""
                  }`}
                >
                  <span className="font-medium">v{version.version}</span>
                  <TemplateStatusBadge status={version.status} />
                  <span className="text-muted-foreground text-xs">
                    {dateFormatter.dateTime(version.updatedAt, {
                      day: "2-digit",
                      month: "short",
                      year: "numeric",
                    })}
                  </span>
                </Link>
              </span>
            ))}
          </div>
        </SectionCard>
      ) : null}

      {canEditDraft ? (
        <SectionCard title={translations("details")}>
          <form
            action={updateTemplateAction}
            className="grid gap-4 sm:grid-cols-2"
          >
            <input type="hidden" name="templateId" value={template.id} />
            <FormField label={translations("name")} htmlFor="name">
              <Input
                id="name"
                name="name"
                defaultValue={template.name}
                dir="auto"
                required
              />
            </FormField>
            <FormField
              label={translations("description")}
              htmlFor="description"
            >
              <Input
                id="description"
                name="description"
                defaultValue={template.description ?? ""}
                dir="auto"
              />
            </FormField>
            <Button
              type="submit"
              variant="secondary"
              className="w-fit sm:col-span-2"
            >
              <Save aria-hidden="true" className="size-4" />
              {translations("saveDetails")}
            </Button>
          </form>
        </SectionCard>
      ) : !isDraft ? (
        <InfoCallout tone="neutral">
          {canCreateTemplate
            ? translations("readOnly")
            : translations("readOnlyNoCreate")}
        </InfoCallout>
      ) : (
        <InfoCallout tone="neutral">
          {translations("readOnlyDraft")}
        </InfoCallout>
      )}

      {template.sections.length > 0 ? (
        <nav
          aria-label={translations("jumpToSection")}
          className="flex flex-wrap gap-2"
        >
          {template.sections.map((section) => (
            <a
              key={section.id}
              href={`#section-${section.id}`}
              className="bg-muted hover:bg-accent focus-visible:ring-ring focus-visible:ring-offset-background rounded-md border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
            >
              {section.title}
              <span className="text-muted-foreground ms-1.5">
                ({section.questions.length})
              </span>
            </a>
          ))}
        </nav>
      ) : null}

      {template.sections.map((section, sectionIndex) => (
        <SectionCard
          key={section.id}
          id={`section-${section.id}`}
          className="scroll-mt-20"
          header={
            <div className="flex flex-wrap items-center justify-between gap-2">
              {canEditDraft ? (
                <form
                  action={updateSectionAction}
                  className="flex min-w-0 flex-1 flex-wrap items-center gap-2"
                >
                  <input type="hidden" name="templateId" value={template.id} />
                  <input type="hidden" name="sectionId" value={section.id} />
                  <Input
                    name="title"
                    aria-label={translations("section.rename")}
                    defaultValue={section.title}
                    required
                    className="min-w-0 flex-1 sm:max-w-sm"
                  />
                  <Button type="submit" variant="secondary" size="sm">
                    {translations("section.rename")}
                  </Button>
                </form>
              ) : (
                <h2 className="text-base font-semibold">{section.title}</h2>
              )}
              {canEditDraft ? (
                <div className="flex shrink-0 flex-wrap items-center gap-1">
                  <form action={moveSectionAction}>
                    <input
                      type="hidden"
                      name="templateId"
                      value={template.id}
                    />
                    <input type="hidden" name="sectionId" value={section.id} />
                    <input type="hidden" name="direction" value="up" />
                    <Button
                      type="submit"
                      variant="ghost"
                      size="icon-sm"
                      disabled={sectionIndex === 0}
                      aria-label={translations("section.moveUp")}
                    >
                      <ChevronUp aria-hidden="true" className="size-3.5" />
                    </Button>
                  </form>
                  <form action={moveSectionAction}>
                    <input
                      type="hidden"
                      name="templateId"
                      value={template.id}
                    />
                    <input type="hidden" name="sectionId" value={section.id} />
                    <input type="hidden" name="direction" value="down" />
                    <Button
                      type="submit"
                      variant="ghost"
                      size="icon-sm"
                      disabled={sectionIndex === template.sections.length - 1}
                      aria-label={translations("section.moveDown")}
                    >
                      <ChevronDown aria-hidden="true" className="size-3.5" />
                    </Button>
                  </form>
                  <form
                    id={`delete-section-${section.id}`}
                    action={deleteSectionAction}
                  >
                    <input
                      type="hidden"
                      name="templateId"
                      value={template.id}
                    />
                    <input type="hidden" name="sectionId" value={section.id} />
                    <ConfirmDialog
                      title={translations("section.deleteTitle")}
                      description={translations("section.deleteDescription", {
                        title: section.title,
                      })}
                      formId={`delete-section-${section.id}`}
                    >
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="text-destructive-text hover:text-destructive-text"
                      >
                        <Trash2 aria-hidden="true" className="size-3.5" />
                        {translations("section.delete")}
                      </Button>
                    </ConfirmDialog>
                  </form>
                </div>
              ) : null}
            </div>
          }
        >
          <div className="flex flex-col gap-3">
            {section.questions.length === 0 ? (
              <EmptyState
                compact
                icon="templates"
                title={translations("section.noQuestionsTitle")}
                description={
                  canEditDraft
                    ? translations("section.noQuestionsDescription")
                    : undefined
                }
              />
            ) : (
              <details open className="group/questions">
                <summary className="text-muted-foreground cursor-pointer list-none text-xs font-medium select-none">
                  <span className="inline-flex items-center gap-1 group-open/questions:hidden">
                    <ChevronDown aria-hidden="true" className="size-3" />{" "}
                    {translations("section.showQuestions", {
                      count: section.questions.length,
                    })}
                  </span>
                  <span className="hidden items-center gap-1 group-open/questions:inline-flex">
                    <ChevronUp aria-hidden="true" className="size-3" />{" "}
                    {translations("section.hideQuestions", {
                      count: section.questions.length,
                    })}
                  </span>
                </summary>
                <div className="mt-3 flex flex-col gap-3">
                  {section.questions.map((question, questionIndex) => {
                    const conditionSummary = summarizeConditionalLogic(
                      question.conditionalLogic,
                      questionText,
                      conditionTranslations,
                    );
                    return (
                      <div
                        key={question.id}
                        className="flex flex-col gap-3 rounded-md border p-3 sm:flex-row sm:items-start sm:justify-between"
                      >
                        <div className="flex min-w-0 flex-col gap-1">
                          <span className="text-sm font-medium break-words">
                            {question.text}
                          </span>
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant="secondary">
                              {commonTranslations.has(
                                `questionTypes.${question.type}`,
                              )
                                ? commonTranslations(
                                    `questionTypes.${question.type}`,
                                  )
                                : question.type}
                            </Badge>
                            <Badge
                              variant="secondary"
                              className={
                                SEVERITY_STYLES[question.riskWeight] ??
                                "bg-muted text-muted-foreground"
                              }
                            >
                              {commonTranslations.has(
                                `tiers.${question.riskWeight}`,
                              )
                                ? commonTranslations(
                                    `tiers.${question.riskWeight}`,
                                  )
                                : question.riskWeight}
                            </Badge>
                            {question.required ? (
                              <Badge variant="outline">
                                {translations("section.required")}
                              </Badge>
                            ) : null}
                          </div>
                          {question.controls.length > 0 ? (
                            <div className="mt-0.5">
                              <ControlCodePills
                                codes={question.controls.map(
                                  (link) => link.control.code,
                                )}
                              />
                            </div>
                          ) : null}
                          {conditionSummary ? (
                            <p className="text-muted-foreground text-xs italic">
                              {conditionSummary}
                            </p>
                          ) : null}
                        </div>
                        {canEditDraft ? (
                          <div className="flex shrink-0 flex-wrap items-center gap-1 sm:justify-end">
                            <form action={moveQuestionAction}>
                              <input
                                type="hidden"
                                name="templateId"
                                value={template.id}
                              />
                              <input
                                type="hidden"
                                name="questionId"
                                value={question.id}
                              />
                              <input
                                type="hidden"
                                name="direction"
                                value="up"
                              />
                              <Button
                                type="submit"
                                variant="ghost"
                                size="icon-sm"
                                disabled={questionIndex === 0}
                                aria-label={translations(
                                  "section.moveQuestionUp",
                                )}
                              >
                                <ChevronUp
                                  aria-hidden="true"
                                  className="size-3.5"
                                />
                              </Button>
                            </form>
                            <form action={moveQuestionAction}>
                              <input
                                type="hidden"
                                name="templateId"
                                value={template.id}
                              />
                              <input
                                type="hidden"
                                name="questionId"
                                value={question.id}
                              />
                              <input
                                type="hidden"
                                name="direction"
                                value="down"
                              />
                              <Button
                                type="submit"
                                variant="ghost"
                                size="icon-sm"
                                disabled={
                                  questionIndex === section.questions.length - 1
                                }
                                aria-label={translations(
                                  "section.moveQuestionDown",
                                )}
                              >
                                <ChevronDown
                                  aria-hidden="true"
                                  className="size-3.5"
                                />
                              </Button>
                            </form>
                            <Button asChild variant="ghost" size="sm">
                              <Link
                                href={`/templates/${template.id}/questions/${question.id}/edit`}
                              >
                                <Pencil
                                  aria-hidden="true"
                                  className="size-3.5"
                                />
                                {translations("section.editQuestion")}
                              </Link>
                            </Button>
                            <form
                              id={`delete-question-${question.id}`}
                              action={deleteQuestionAction}
                            >
                              <input
                                type="hidden"
                                name="templateId"
                                value={template.id}
                              />
                              <input
                                type="hidden"
                                name="questionId"
                                value={question.id}
                              />
                              <ConfirmDialog
                                title={translations(
                                  "section.deleteQuestionTitle",
                                )}
                                description={translations(
                                  "section.deleteQuestionDescription",
                                  { text: question.text.slice(0, 60) },
                                )}
                                formId={`delete-question-${question.id}`}
                              >
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  className="text-destructive-text hover:text-destructive-text"
                                >
                                  <Trash2
                                    aria-hidden="true"
                                    className="size-3.5"
                                  />
                                  {translations("section.deleteQuestion")}
                                </Button>
                              </ConfirmDialog>
                            </form>
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </details>
            )}
            {canEditDraft ? (
              <Button asChild variant="outline" size="sm" className="w-fit">
                <Link
                  href={`/templates/${template.id}/sections/${section.id}/questions/new`}
                >
                  <Plus aria-hidden="true" className="size-4" />
                  {translations("section.addQuestion")}
                </Link>
              </Button>
            ) : null}
          </div>
        </SectionCard>
      ))}

      {canEditDraft ? (
        <SectionCard title={translations("addSection.title")}>
          <form
            action={addSectionAction}
            className="flex flex-col gap-2 sm:flex-row sm:items-center"
          >
            <input type="hidden" name="templateId" value={template.id} />
            <Input
              name="title"
              aria-label={translations("addSection.placeholder")}
              placeholder={translations("addSection.placeholder")}
              required
              className="min-w-0 sm:max-w-sm"
            />
            <Button type="submit" variant="secondary" className="w-fit">
              <Plus aria-hidden="true" className="size-4" />
              {translations("addSection.button")}
            </Button>
          </form>
        </SectionCard>
      ) : null}
    </div>
  );
}
