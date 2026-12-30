"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Save } from "lucide-react";

import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { saveRateLimitSettings } from "./actions";
import { useActionFeedback } from "@/hooks/use-action-feedback";
import { usePreservedFormSubmit } from "@/hooks/use-preserved-form-submit";

type RateLimitsFormProps = {
  portalPageLoadsPerMin: number;
  portalUploadsPerMin: number;
  portalSubmitPerMin: number;
  portalCommentPerMin: number;
  portalPasswordAttemptsPerMin: number;
  passwordResetPerMin: number;
  breakGlassPerMin: number;
};

const RATE_LIMIT_FIELDS = [
  { name: "portalPageLoadsPerMin" },
  { name: "portalUploadsPerMin" },
  { name: "portalSubmitPerMin" },
  { name: "portalCommentPerMin" },
  { name: "portalPasswordAttemptsPerMin" },
  { name: "passwordResetPerMin" },
  { name: "breakGlassPerMin" },
] as const;

export function RateLimitsForm({
  portalPageLoadsPerMin,
  portalUploadsPerMin,
  portalSubmitPerMin,
  portalCommentPerMin,
  portalPasswordAttemptsPerMin,
  passwordResetPerMin,
  breakGlassPerMin,
}: RateLimitsFormProps) {
  const translations = useTranslations("Admin.rateLimits");
  const [state, action, isPending] = useActionState(
    saveRateLimitSettings,
    undefined,
  );
  const handleSubmit = usePreservedFormSubmit(action);
  useActionFeedback(state);

  const rateLimitValues: Record<string, number> = {
    portalPageLoadsPerMin,
    portalUploadsPerMin,
    portalSubmitPerMin,
    portalCommentPerMin,
    portalPasswordAttemptsPerMin,
    passwordResetPerMin,
    breakGlassPerMin,
  };

  function fieldError(field: string): string | undefined {
    if (!state || state.ok || state.field !== field) return undefined;
    return state.message;
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-6">
      <div className="grid gap-4 sm:grid-cols-2">
        {RATE_LIMIT_FIELDS.map((field) => (
          <FormField
            key={field.name}
            label={translations(`fields.${field.name}.label`)}
            htmlFor={field.name}
            helpText={translations(`fields.${field.name}.help`)}
            error={fieldError(field.name)}
          >
            <Input
              id={field.name}
              name={field.name}
              type="number"
              min={1}
              defaultValue={rateLimitValues[field.name]}
              className="w-32"
            />
          </FormField>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={isPending} size="sm">
          <Save aria-hidden="true" className="size-4" />
          {isPending ? translations("saving") : translations("save")}
        </Button>
      </div>
    </form>
  );
}
