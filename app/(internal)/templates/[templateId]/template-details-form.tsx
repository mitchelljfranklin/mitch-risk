"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Save } from "lucide-react";

import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import {
  type TemplateDetailsState,
  updateTemplateAction,
} from "@/lib/actions/templates";
import { usePreservedFormSubmit } from "@/hooks/use-preserved-form-submit";

type TemplateDetailsFormProps = {
  templateId: string;
  name: string;
  description: string;
};

export function TemplateDetailsForm({
  templateId,
  name,
  description,
}: TemplateDetailsFormProps) {
  const translations = useTranslations("Templates.builder");
  const router = useRouter();
  const [state, formAction, isPending] = useActionState<
    TemplateDetailsState,
    FormData
  >(updateTemplateAction, undefined);
  const handleSubmit = usePreservedFormSubmit(formAction);

  useEffect(() => {
    if (state?.ok) {
      router.refresh();
    }
  }, [state, router]);

  return (
    <form
      key={`${name}\u0000${description}`}
      onSubmit={handleSubmit}
      className="grid gap-4 sm:grid-cols-2"
    >
      <input type="hidden" name="templateId" value={templateId} />
      <FormField label={translations("name")} htmlFor="name">
        <Input id="name" name="name" defaultValue={name} dir="auto" required />
      </FormField>
      <FormField label={translations("description")} htmlFor="description">
        <Input
          id="description"
          name="description"
          defaultValue={description}
          dir="auto"
        />
      </FormField>
      {state && !state.ok ? (
        <p className="text-destructive text-sm sm:col-span-2" role="alert">
          {state.message}
        </p>
      ) : null}
      <Button
        type="submit"
        variant="secondary"
        className="w-fit sm:col-span-2"
        disabled={isPending}
      >
        <Save aria-hidden="true" className="size-4" />
        {translations("saveDetails")}
      </Button>
    </form>
  );
}
