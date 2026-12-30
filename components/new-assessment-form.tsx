"use client";

import { useActionState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  type AssessmentFormState,
  createAssessmentAction,
} from "@/lib/actions/assessments";
import { useFormToast } from "@/hooks/use-form-toast";
import { usePreservedFormSubmit } from "@/hooks/use-preserved-form-submit";
import { UNASSIGNED_SELECT_VALUE } from "@/lib/select-values";

type Option = { id: string; label: string };

type VendorSelection =
  | { vendorId: string; vendors?: never }
  | { vendorId?: never; vendors: Option[] };

type NewAssessmentFormProps = VendorSelection & {
  templates: Option[];
  reviewers: Option[];
  defaultReviewerId?: string;
  defaultDueDate?: string;
  cancelHref: string;
};

const initialState: AssessmentFormState = undefined;

export function NewAssessmentForm({
  vendorId,
  vendors,
  templates,
  reviewers,
  defaultReviewerId,
  defaultDueDate,
  cancelHref,
}: NewAssessmentFormProps) {
  const translations = useTranslations("Assessments.new.form");
  const [state, formAction, isPending] = useActionState(
    createAssessmentAction,
    initialState,
  );
  const handleSubmit = usePreservedFormSubmit(formAction);
  useFormToast(state);

  const hasNoVendors = vendors !== undefined && vendors.length === 0;
  const submitDisabled = isPending || templates.length === 0 || hasNoVendors;

  return (
    <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2">
      {vendorId ? (
        <input type="hidden" name="vendorId" value={vendorId} />
      ) : (
        <FormField
          label={translations("vendor")}
          htmlFor="vendorId"
          className="sm:col-span-2"
        >
          <Combobox
            id="vendorId"
            name="vendorId"
            options={vendors ?? []}
            placeholder={translations("vendorPlaceholder")}
            emptyText={translations("noVendors")}
            required
          />
        </FormField>
      )}
      <FormField label={translations("title")} htmlFor="title">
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
      <FormField label={translations("reviewer")} htmlFor="reviewerId">
        {(controlProps) => (
          <Select
            name="reviewerId"
            defaultValue={defaultReviewerId || UNASSIGNED_SELECT_VALUE}
          >
            <SelectTrigger id={controlProps.id}>
              <SelectValue placeholder={translations("unassigned")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={UNASSIGNED_SELECT_VALUE}>
                {translations("unassigned")}
              </SelectItem>
              {reviewers.map((reviewer) => (
                <SelectItem key={reviewer.id} value={reviewer.id}>
                  {reviewer.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </FormField>
      {templates.length === 0 || hasNoVendors ? (
        <p className="text-muted-foreground text-sm sm:col-span-2">
          {hasNoVendors
            ? translations("noVendors")
            : translations("publishFirst")}
        </p>
      ) : null}
      {state?.error ? (
        <p className="text-destructive text-sm sm:col-span-2" role="alert">
          {state.error}
        </p>
      ) : null}
      <div className="flex items-center gap-3 sm:col-span-2">
        <Button type="submit" disabled={submitDisabled}>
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
