"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Save } from "lucide-react";

import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { useActionFeedback } from "@/hooks/use-action-feedback";
import { usePreservedFormSubmit } from "@/hooks/use-preserved-form-submit";

type SettingsActionState =
  { ok: boolean; message: string; field?: string } | undefined;

type RetentionAction = (
  state: SettingsActionState,
  formData: FormData,
) => Promise<SettingsActionState>;

type RetentionFormProps = {
  action: RetentionAction;
  fieldName: string;
  label: string;
  help: string;
  value: number;
  max: number;
};

export function RetentionForm({
  action,
  fieldName,
  label,
  help,
  value,
  max,
}: RetentionFormProps) {
  const translations = useTranslations("Admin.retention");
  const [state, formAction, isPending] = useActionState(action, undefined);
  const handleSubmit = usePreservedFormSubmit(formAction);
  useActionFeedback(state);
  const error =
    state && !state.ok && state.field === fieldName ? state.message : undefined;

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col items-start gap-3 sm:flex-row sm:items-end"
    >
      <FormField
        label={label}
        htmlFor={fieldName}
        helpText={help}
        error={error}
      >
        <Input
          id={fieldName}
          name={fieldName}
          type="number"
          min={0}
          max={max}
          defaultValue={value}
          className="w-32"
        />
      </FormField>
      <Button type="submit" disabled={isPending} size="sm">
        <Save aria-hidden="true" className="size-4" />
        {isPending ? translations("saving") : translations("save")}
      </Button>
    </form>
  );
}
