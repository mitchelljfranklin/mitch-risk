"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Save } from "lucide-react";

import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { LOCALE_LABELS, LOCALES, type Locale } from "@/lib/i18n/config";

import { saveOrganizationSettings, type SettingsActionState } from "./actions";
import { useActionFeedback } from "@/hooks/use-action-feedback";
import { usePreservedFormSubmit } from "@/hooks/use-preserved-form-submit";

type OrganizationFormProps = {
  name: string;
  supportEmail: string;
  defaultLocale: Locale;
};

const initialState: SettingsActionState = undefined;

export function OrganizationForm({
  name,
  supportEmail,
  defaultLocale,
}: OrganizationFormProps) {
  const translations = useTranslations("Admin.general.form");
  const [state, formAction, isPending] = useActionState(
    saveOrganizationSettings,
    initialState,
  );
  const handleSubmit = usePreservedFormSubmit(formAction);
  useActionFeedback(state);

  function fieldError(field: string): string | undefined {
    if (!state || state.ok || state.field !== field) return undefined;
    return state.message;
  }

  return (
    <form onSubmit={handleSubmit} className="grid max-w-md gap-4">
      <FormField
        label={translations("name")}
        htmlFor="org-name"
        error={fieldError("name")}
      >
        <Input id="org-name" name="name" defaultValue={name} required />
      </FormField>
      <FormField
        label={translations("supportEmail")}
        htmlFor="org-support-email"
        error={fieldError("supportEmail")}
      >
        <Input
          id="org-support-email"
          name="supportEmail"
          type="email"
          defaultValue={supportEmail}
        />
      </FormField>
      <FormField
        label={translations("defaultLanguage")}
        htmlFor="org-default-locale"
        helpText={translations("defaultLanguageHint")}
      >
        {(controlProps) => (
          <Select name="defaultLocale" defaultValue={defaultLocale}>
            <SelectTrigger {...controlProps}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {LOCALES.map((locale) => (
                <SelectItem key={locale} value={locale}>
                  {LOCALE_LABELS[locale]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </FormField>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={isPending} size="sm">
          <Save aria-hidden="true" className="size-4" />
          {isPending ? translations("saving") : translations("save")}
        </Button>
      </div>
    </form>
  );
}
