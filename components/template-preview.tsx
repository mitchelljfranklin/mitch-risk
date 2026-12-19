import { getTranslations } from "next-intl/server";

import { SectionCard } from "@/components/section-card";
import { Checkbox } from "@/components/ui/checkbox";
import { EmptyState } from "@/components/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { summarizeConditionalLogic } from "@/lib/portal";
import { type TemplateForBuilder } from "@/lib/db/templates";
import ReactMarkdown from "react-markdown";

type PreviewQuestion =
  TemplateForBuilder["sections"][number]["questions"][number];

function toOptions(value: unknown): string[] {
  return Array.isArray(value) ? value.map(String) : [];
}

async function QuestionPreview({ question }: { question: PreviewQuestion }) {
  const translations = await getTranslations("Templates.preview");
  const options = toOptions(question.options);

  switch (question.type) {
    case "YES_NO":
      return (
        <RadioGroup disabled className="flex gap-4">
          {[translations("yes"), translations("no")].map((label, index) => {
            const radioId = `preview-${question.id}-yesno-${index}`;
            return (
              <div key={label} className="flex items-center gap-2">
                <RadioGroupItem value={label} id={radioId} disabled />
                <Label
                  htmlFor={radioId}
                  className="text-muted-foreground text-sm font-normal"
                >
                  {label}
                </Label>
              </div>
            );
          })}
        </RadioGroup>
      );
    case "MULTIPLE_CHOICE":
      return (
        <RadioGroup disabled className="flex flex-col gap-1.5">
          {options.map((option, index) => {
            const radioId = `preview-${question.id}-choice-${index}`;
            return (
              <div key={option} className="flex items-center gap-2">
                <RadioGroupItem value={option} id={radioId} disabled />
                <Label
                  htmlFor={radioId}
                  className="text-muted-foreground text-sm font-normal"
                >
                  {option}
                </Label>
              </div>
            );
          })}
        </RadioGroup>
      );
    case "MULTI_SELECT":
      return (
        <div className="flex flex-col gap-1.5">
          {options.map((option) => (
            <label
              key={option}
              className="text-muted-foreground flex items-center gap-2 text-sm"
            >
              <Checkbox disabled /> {option}
            </label>
          ))}
        </div>
      );
    case "COMBOBOX":
      return (
        <Select disabled>
          <SelectTrigger className="max-w-sm">
            <SelectValue placeholder={translations("select")} />
          </SelectTrigger>
          <SelectContent>
            {options.map((option) => (
              <SelectItem key={option} value={option}>
                {option}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      );
    case "FREE_TEXT":
      return (
        <Textarea
          disabled
          rows={3}
          placeholder={translations("freeTextPlaceholder")}
        />
      );
    case "FILE_UPLOAD":
      return (
        <div className="border-input text-muted-foreground rounded-md border border-dashed p-3 text-sm">
          {translations("attachmentUpload")}
        </div>
      );
    case "DATE":
      return <Input type="date" disabled className="max-w-xs" />;
    case "NUMERIC":
    case "RATING":
      return (
        <Input
          type="number"
          disabled
          placeholder={
            question.type === "RATING"
              ? "1–5"
              : translations("numberPlaceholder")
          }
          className="max-w-xs"
        />
      );
    case "URL":
      return (
        <Input
          type="url"
          disabled
          placeholder="https://…"
          className="max-w-sm"
        />
      );
    case "EMAIL":
      return (
        <Input
          type="email"
          disabled
          placeholder="name@example.com"
          className="max-w-sm"
        />
      );
    case "CHECKBOX":
      return (
        <label className="text-muted-foreground flex items-center gap-2 text-sm">
          <Checkbox disabled /> {translations("acknowledge")}
        </label>
      );
    default:
      return null;
  }
}

export async function TemplatePreview({
  template,
}: {
  template: TemplateForBuilder;
}) {
  const translations = await getTranslations("Templates.preview");
  const conditionTranslations = await getTranslations("Templates.conditions");
  const questionText = new Map<string, string>();
  for (const section of template.sections) {
    for (const question of section.questions) {
      questionText.set(question.id, question.text);
    }
  }

  if (template.sections.length === 0) {
    return (
      <EmptyState
        compact
        icon="templates"
        title={translations("noSectionsTitle")}
        description=""
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {template.sections.map((section) => (
        <SectionCard key={section.id} title={section.title}>
          <div className="flex flex-col gap-5">
            {section.questions.length === 0 ? (
              <EmptyState
                compact
                icon="templates"
                title={translations("noQuestionsTitle")}
                description=""
              />
            ) : (
              section.questions.map((question) => {
                const condition = summarizeConditionalLogic(
                  question.conditionalLogic,
                  questionText,
                  conditionTranslations,
                );
                return (
                  <div key={question.id} className="flex flex-col gap-2">
                    <div>
                      <p className="text-sm font-medium">
                        {question.text}
                        {question.required ? (
                          <span className="text-destructive"> *</span>
                        ) : null}
                      </p>
                      {question.helpText ? (
                        <div className="text-muted-foreground prose prose-xs dark:prose-invert max-w-none text-xs">
                          <ReactMarkdown>{question.helpText}</ReactMarkdown>
                        </div>
                      ) : null}
                      {condition ? (
                        <p className="text-muted-foreground text-xs italic">
                          {condition}
                        </p>
                      ) : null}
                    </div>
                    <QuestionPreview question={question} />
                  </div>
                );
              })
            )}
          </div>
        </SectionCard>
      ))}
    </div>
  );
}
