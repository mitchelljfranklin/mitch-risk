"use client";

import { useActionState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";

import { createTemplateAction, type FormState } from "@/lib/actions/templates";
import { useActionFeedback } from "@/hooks/use-action-feedback";
import { usePreservedFormSubmit } from "@/hooks/use-preserved-form-submit";

const initialState: FormState = undefined;

export function NewTemplateForm({ cancelHref }: { cancelHref: string }) {
  const translations = useTranslations("Templates.new.form");
  const [state, formAction, isPending] = useActionState(
    createTemplateAction,
    initialState,
  );
  const handleSubmit = usePreservedFormSubmit(formAction);
  useActionFeedback(state);

  return (
    <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2">
      <FormField label={translations("name")} htmlFor="name">
        <Input id="name" name="name" required />
      </FormField>
      <FormField label={translations("description")} htmlFor="description">
        <Input id="description" name="description" />
      </FormField>
      {state && "error" in state ? (
        <p className="text-destructive text-sm sm:col-span-2" role="alert">
          {state.error}
        </p>
      ) : null}
      <div className="flex items-center gap-3 sm:col-span-2">
        <Button type="submit" disabled={isPending}>
          <Plus aria-hidden="true" className="size-4" />
          {isPending ? translations("creating") : translations("create")}
        </Button>
        <Button asChild variant="outline">
          <Link href={cancelHref}>{translations("cancel")}</Link>
        </Button>
      </div>
    </form>
  );
}
