"use client";

import { startTransition, useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Download } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Stepper,
  StepperContent,
  StepperIndicator,
  StepperItem,
  StepperLabel,
  StepperList,
  StepperNext,
  StepperPrevious,
  StepperSeparator,
  StepperTrigger,
} from "@/components/ui/stepper";
import { useFormToast } from "@/hooks/use-form-toast";
import { downloadText } from "@/lib/csv-download";
import {
  importTemplateAction,
  type TemplateImportState,
} from "@/lib/actions/templates";

type ParsedTemplate = {
  name: string;
  description?: string;
  sections: {
    title: string;
    questions: {
      text: string;
      type: string;
      riskWeight: string;
      required: boolean;
      controlCodes?: string[];
    }[];
  }[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const JSON_TEMPLATE = JSON.stringify(
  {
    name: "My Template",
    description: "A custom security questionnaire.",
    sections: [
      {
        title: "Access Control",
        questions: [
          {
            text: "Is multi-factor authentication enforced for all remote access?",
            helpText: "Include VPN, RDP, and cloud console access.",
            type: "YES_NO",
            riskWeight: "HIGH",
            required: true,
            controlCodes: ["A.5.15"],
          },
          {
            text: "How often are access rights reviewed?",
            type: "MULTIPLE_CHOICE",
            riskWeight: "MEDIUM",
            required: true,
            options: ["Monthly", "Quarterly", "Annually", "Never"],
            expectedAnswer: "Quarterly",
            controlCodes: ["A.5.18"],
          },
        ],
      },
    ],
  },
  null,
  2,
);

const initialState: TemplateImportState = undefined;

export function ImportTemplateForm({
  successHref,
}: {
  successHref: string | null;
}) {
  const [resetKey, setResetKey] = useState(0);
  return (
    <ImportTemplateFormContent
      key={resetKey}
      successHref={successHref}
      onReset={() => setResetKey((current) => current + 1)}
    />
  );
}

function ImportTemplateFormContent({
  successHref,
  onReset,
}: {
  successHref: string | null;
  onReset: () => void;
}) {
  const router = useRouter();
  const translations = useTranslations("Templates.import");
  const commonTranslations = useTranslations("Common");
  const [state, formAction, isPending] = useActionState(
    importTemplateAction,
    initialState,
  );
  const [rawText, setRawText] = useState<string | null>(null);
  const [parsed, setParsed] = useState<ParsedTemplate | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);

  useFormToast(state);

  useEffect(() => {
    if (state?.ok && successHref) {
      router.push(successHref);
    }
  }, [state?.ok, router, successHref]);

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = (reader.result as string).replace(/^\uFEFF/, "");
      setRawText(text);
      setParseError(null);
      try {
        const template: unknown = JSON.parse(text);
        if (
          !isRecord(template) ||
          typeof template.name !== "string" ||
          template.name.length === 0 ||
          !Array.isArray(template.sections)
        ) {
          setParseError(translations("parse.invalidStructure"));
          setParsed(null);
          return;
        }
        setParsed(template as unknown as ParsedTemplate);
      } catch {
        setParseError(translations("parse.invalidJson"));
        setParsed(null);
      }
    };
    reader.readAsText(file);
  }

  function handleImport() {
    if (!rawText || isPending || state?.ok) return;
    const blob = new Blob([rawText], {
      type: "application/json;charset=utf-8",
    });
    const file = new File([blob], "template.json", {
      type: "application/json",
    });
    const formData = new FormData();
    formData.set("file", file);
    startTransition(() => {
      formAction(formData);
    });
  }

  let totalQuestions = 0;
  let totalControls = 0;
  if (parsed) {
    for (const section of parsed.sections) {
      // Malformed-but-parseable files must reach the server validation step
      // for a precise error, not crash the preview render here.
      if (!isRecord(section) || !Array.isArray(section.questions)) continue;
      totalQuestions += section.questions.length;
      for (const question of section.questions) {
        if (isRecord(question) && Array.isArray(question.controlCodes)) {
          totalControls += question.controlCodes.length;
        }
      }
    }
  }

  return (
    <Stepper defaultValue="upload" className="flex flex-col gap-6">
      <StepperList
        aria-label={commonTranslations("progressSteps")}
        className="mx-auto flex w-fit items-center gap-2"
      >
        <StepperItem value="upload" defaultTrigger={false}>
          <StepperTrigger className="flex flex-col items-center gap-1">
            <StepperIndicator className="flex size-8 items-center justify-center rounded-full border-2 text-sm font-medium" />
            <StepperLabel className="text-xs font-medium">
              {translations("steps.upload")}
            </StepperLabel>
          </StepperTrigger>
          <StepperSeparator className="bg-muted-foreground/20 mx-2 h-0.5 w-12" />
        </StepperItem>
        <StepperItem value="confirm" defaultTrigger={false}>
          <StepperTrigger className="flex flex-col items-center gap-1">
            <StepperIndicator className="flex size-8 items-center justify-center rounded-full border-2 text-sm font-medium" />
            <StepperLabel className="text-xs font-medium">
              {translations("steps.review")}
            </StepperLabel>
          </StepperTrigger>
        </StepperItem>
      </StepperList>

      <StepperContent value="upload" className="flex flex-col gap-4">
        <FormField
          label={translations("file.label")}
          htmlFor="file"
          helpText={translations("file.hint")}
        >
          <Input
            id="file"
            type="file"
            accept=".json"
            onChange={handleFileChange}
            required
          />
        </FormField>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-6 w-fit px-1.5 text-xs"
          onClick={() =>
            downloadText(
              JSON_TEMPLATE,
              "template-import-template.json",
              "application/json;charset=utf-8",
            )
          }
        >
          <Download aria-hidden="true" className="size-3" />
          {translations("file.downloadTemplate")}
        </Button>

        {parseError ? (
          <p className="text-destructive text-sm" role="alert">
            {parseError}
          </p>
        ) : null}

        {parsed ? (
          <div className="rounded-md border p-4">
            <p className="text-sm font-medium">{parsed.name}</p>
            {typeof parsed.description === "string" && parsed.description ? (
              <p className="text-muted-foreground mt-1 text-xs">
                {parsed.description}
              </p>
            ) : null}
            <div className="mt-3 flex flex-wrap gap-2">
              <Badge variant="secondary" className="text-xs">
                {translations("summary.sections", {
                  count: parsed.sections.length,
                })}
              </Badge>
              <Badge variant="secondary" className="text-xs">
                {translations("summary.questions", {
                  count: totalQuestions,
                })}
              </Badge>
              {totalControls > 0 ? (
                <Badge variant="secondary" className="text-xs">
                  {translations("summary.controlCodes", {
                    count: totalControls,
                  })}
                </Badge>
              ) : null}
            </div>
            <div className="mt-3 max-h-64 overflow-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-xs">
                      {translations("table.section")}
                    </TableHead>
                    <TableHead className="text-xs">
                      {translations("table.questions")}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {parsed.sections.map((section, index) => (
                    <TableRow key={index}>
                      <TableCell className="text-xs">
                        {isRecord(section) && typeof section.title === "string"
                          ? section.title
                          : "—"}
                      </TableCell>
                      <TableCell className="text-muted-foreground text-xs">
                        {isRecord(section) && Array.isArray(section.questions)
                          ? section.questions.length
                          : "—"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        ) : null}

        <StepperNext asChild>
          <Button size="sm" className="w-fit" disabled={!parsed}>
            {translations("next")}
          </Button>
        </StepperNext>
      </StepperContent>

      <StepperContent value="confirm" className="flex flex-col gap-4">
        {parsed ? (
          <div className="rounded-md border p-4">
            <p className="text-sm">
              {translations("review.introPrefix")}{" "}
              <span className="font-semibold">{parsed.name}</span>
              {typeof parsed.description === "string" && parsed.description ? (
                <span className="text-muted-foreground">
                  {" "}
                  — {parsed.description}
                </span>
              ) : null}
            </p>
            <div className="mt-2 flex flex-wrap gap-2 text-xs">
              <span className="text-muted-foreground">
                {[
                  translations("summary.sections", {
                    count: parsed.sections.length,
                  }),
                  translations("summary.questions", {
                    count: totalQuestions,
                  }),
                  ...(totalControls > 0
                    ? [
                        translations("summary.controlCodes", {
                          count: totalControls,
                        }),
                      ]
                    : []),
                ].join(" · ")}
              </span>
            </div>
          </div>
        ) : null}

        <div className="flex items-center gap-3">
          <StepperPrevious
            asChild
            onClick={(event) => {
              if (state?.ok) {
                event.preventDefault();
                onReset();
              }
            }}
          >
            <Button variant="outline" size="sm">
              {translations("back")}
            </Button>
          </StepperPrevious>
          {state?.ok ? (
            <Button size="sm" variant="outline" onClick={onReset}>
              {translations("importAnother")}
            </Button>
          ) : (
            <Button size="sm" disabled={isPending} onClick={handleImport}>
              {isPending ? translations("importing") : translations("import")}
            </Button>
          )}
        </div>

        {state?.error ? (
          <p className="text-destructive text-sm" role="alert">
            {state.error}
          </p>
        ) : null}
        {state?.ok ? (
          <p className="text-sm" role="status">
            {state.message}
          </p>
        ) : null}
      </StepperContent>
    </Stepper>
  );
}
