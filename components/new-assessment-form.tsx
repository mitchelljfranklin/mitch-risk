"use client";

import { useActionState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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

type Option = { id: string; label: string };

type VendorSelection =
  | { vendorId: string; vendors?: never }
  | { vendorId?: never; vendors: Option[] };

type NewAssessmentFormProps = VendorSelection & {
  templates: Option[];
  reviewers: Option[];
  defaultReviewerId?: string;
  cancelHref: string;
};

const initialState: AssessmentFormState = undefined;

export function NewAssessmentForm({
  vendorId,
  vendors,
  templates,
  reviewers,
  defaultReviewerId,
  cancelHref,
}: NewAssessmentFormProps) {
  const translations = useTranslations("Assessments.new.form");
  const [state, formAction, isPending] = useActionState(
    createAssessmentAction,
    initialState,
  );
  useFormToast(state);

  const hasNoVendors = vendors !== undefined && vendors.length === 0;
  const submitDisabled = isPending || templates.length === 0 || hasNoVendors;

  return (
    <form action={formAction} className="grid gap-4 sm:grid-cols-2">
      {vendorId ? (
        <input type="hidden" name="vendorId" value={vendorId} />
      ) : (
        <div className="grid gap-2 sm:col-span-2">
          <Label htmlFor="vendorId">{translations("vendor")}</Label>
          <Combobox
            id="vendorId"
            name="vendorId"
            options={vendors ?? []}
            placeholder={translations("vendorPlaceholder")}
            emptyText={translations("noVendors")}
            required
          />
        </div>
      )}
      <div className="grid gap-2">
        <Label htmlFor="title">{translations("title")}</Label>
        <Input
          id="title"
          name="title"
          placeholder={translations("titlePlaceholder")}
          required
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="templateId">{translations("template")}</Label>
        <Combobox
          id="templateId"
          name="templateId"
          options={templates}
          placeholder={translations("templatePlaceholder")}
          emptyText={translations("noTemplates")}
          required
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="dueDate">{translations("dueDate")}</Label>
        <Input id="dueDate" name="dueDate" type="date" />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="reviewerId">{translations("reviewer")}</Label>
        <Select name="reviewerId" defaultValue={defaultReviewerId ?? ""}>
          <SelectTrigger id="reviewerId">
            <SelectValue placeholder={translations("unassigned")} />
          </SelectTrigger>
          <SelectContent>
            {reviewers.map((reviewer) => (
              <SelectItem key={reviewer.id} value={reviewer.id}>
                {reviewer.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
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
