"use client";

import { useActionState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import {
  type AssessmentFormState,
  createAndStartSelfAssessmentAction,
} from "@/lib/actions/assessments";
import { useFormToast } from "@/hooks/use-form-toast";
import { usePreservedFormSubmit } from "@/hooks/use-preserved-form-submit";

type Option = { id: string; label: string };

type NewSelfAssessmentFormProps = {
  templates: Option[];
  defaultDueDate?: string;
};

const initialState: AssessmentFormState = undefined;

export function NewSelfAssessmentForm({
  templates,
  defaultDueDate,
}: NewSelfAssessmentFormProps) {
  const translations = useTranslations("SelfAssessment.new.form");
  const router = useRouter();
  const [state, formAction, isPending] = useActionState(
    async (_prev: AssessmentFormState, formData: FormData) => {
      const result = await createAndStartSelfAssessmentAction(formData);
      if (result?.ok && result?.portalUrl) {
        router.push(result.portalUrl);
      }
      return result;
    },
    initialState,
  );
  const handleSubmit = usePreservedFormSubmit(formAction);
  useFormToast(state);

  return (
    <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2">
      <FormField
        label={translations("title")}
        htmlFor="title"
        className="sm:col-span-2"
      >
        <Input
          id="title"
          name="title"
          placeholder={translations("titlePlaceholder")}
          required
        />
      </FormField>
      <FormField label={translations("template")} htmlFor="templateId">
        <Combobox
          id="templateId"
          name="templateId"
          options={templates}
          placeholder={translations("templatePlaceholder")}
          emptyText={translations("noTemplates")}
          required
        />
      </FormField>
      <FormField label={translations("dueDate")} htmlFor="dueDate">
        <Input
          id="dueDate"
          name="dueDate"
          type="date"
          defaultValue={defaultDueDate}
        />
      </FormField>
      {templates.length === 0 ? (
        <p className="text-muted-foreground text-sm sm:col-span-2">
          {translations("publishFirst")}
        </p>
      ) : null}
      {state?.error ? (
        <p className="text-destructive text-sm sm:col-span-2" role="alert">
          {state.error}
        </p>
      ) : null}
      <div className="flex items-center gap-3 sm:col-span-2">
        <Button type="submit" disabled={isPending || templates.length === 0}>
          <Plus aria-hidden="true" className="size-4" />
          {isPending ? translations("starting") : translations("start")}
        </Button>
      </div>
    </form>
  );
}
