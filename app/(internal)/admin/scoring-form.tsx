"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { Save } from "lucide-react";

import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";

import { type SettingsActionState, saveScoringSettings } from "./actions";
import { useActionFeedback } from "@/hooks/use-action-feedback";
import { usePreservedFormSubmit } from "@/hooks/use-preserved-form-submit";

type ScoringFormProps = {
  riskWeightCritical: number;
  riskWeightHigh: number;
  riskWeightMedium: number;
  riskWeightLow: number;
  ragAmber: number;
  ragGreen: number;
};

const initialState: SettingsActionState = undefined;

const WEIGHT_FIELDS = [
  ["CRITICAL", "criticalWeight"],
  ["HIGH", "highWeight"],
  ["MEDIUM", "mediumWeight"],
  ["LOW", "lowWeight"],
] as const;

export function ScoringForm({
  riskWeightCritical,
  riskWeightHigh,
  riskWeightMedium,
  riskWeightLow,
  ragAmber,
  ragGreen,
}: ScoringFormProps) {
  const translations = useTranslations("Admin.scoring");
  const riskWeights = useTranslations("Common.tiers");
  const [state, formAction, isPending] = useActionState(
    saveScoringSettings,
    initialState,
  );
  const handleSubmit = usePreservedFormSubmit(formAction);
  useActionFeedback(state);
  const [amberInput, setAmberInput] = useState(String(ragAmber));
  const [greenInput, setGreenInput] = useState(String(ragGreen));
  const weightValues: Record<string, number> = {
    criticalWeight: riskWeightCritical,
    highWeight: riskWeightHigh,
    mediumWeight: riskWeightMedium,
    lowWeight: riskWeightLow,
  };

  const amberValue = Number(amberInput);
  const greenValue = Number(greenInput);
  const amberInRange =
    Number.isFinite(amberValue) && amberValue >= 0 && amberValue <= 1;
  const greenInRange =
    Number.isFinite(greenValue) && greenValue >= 0 && greenValue <= 1;
  const orderValid = amberInRange && greenInRange && amberValue < greenValue;
  let amberError: string | undefined;
  if (!amberInRange) {
    amberError = translations("errors.invalidInput");
  } else if (greenInRange && amberValue >= greenValue) {
    amberError = translations("errors.thresholdOrder");
  }
  let greenError: string | undefined;
  if (!greenInRange) {
    greenError = translations("errors.invalidInput");
  }

  function fieldError(field: string): string | undefined {
    if (!state || state.ok || state.field !== field) return undefined;
    return state.message;
  }

  const amberPercent = amberInRange ? Math.round(amberValue * 100) : 0;
  const greenPercent = greenInRange ? Math.round(greenValue * 100) : 0;
  const previewAmber = Math.max(0, Math.min(100, amberPercent));
  const previewGreen = Math.max(previewAmber, Math.min(100, greenPercent));

  return (
    <form onSubmit={handleSubmit} className="grid gap-6">
      <fieldset className="grid gap-3">
        <legend className="text-sm font-medium">
          {translations("riskWeights")}
        </legend>
        <p className="text-muted-foreground text-xs">
          {translations("riskWeightsHint")}
        </p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {WEIGHT_FIELDS.map(([labelKey, name]) => (
            <FormField
              key={name}
              label={
                riskWeights.has(labelKey) ? riskWeights(labelKey) : labelKey
              }
              htmlFor={name}
              error={fieldError(name)}
            >
              <Input
                id={name}
                name={name}
                type="number"
                min={0}
                defaultValue={String(weightValues[name])}
              />
            </FormField>
          ))}
        </div>
      </fieldset>

      <fieldset className="grid gap-3">
        <legend className="text-sm font-medium">
          {translations("ragThresholds")}
        </legend>
        <p className="text-muted-foreground text-xs">
          {translations("ragHint")}
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            label={translations("amber")}
            htmlFor="ragAmber"
            helpText={translations("amberHint")}
            error={amberError}
          >
            <Input
              id="ragAmber"
              name="ragAmber"
              type="number"
              min={0}
              max={1}
              step={0.01}
              value={amberInput}
              onChange={(event) => setAmberInput(event.target.value)}
            />
          </FormField>
          <FormField
            label={translations("green")}
            htmlFor="ragGreen"
            helpText={translations("greenHint")}
            error={greenError}
          >
            <Input
              id="ragGreen"
              name="ragGreen"
              type="number"
              min={0}
              max={1}
              step={0.01}
              value={greenInput}
              onChange={(event) => setGreenInput(event.target.value)}
            />
          </FormField>
        </div>

        <div className="grid gap-2">
          <p className="text-sm font-medium">{translations("previewTitle")}</p>
          {orderValid ? (
            <div
              role="img"
              aria-label={translations("previewAria", {
                amber: amberPercent,
                green: greenPercent,
              })}
              className="bg-muted flex h-3 w-full overflow-hidden rounded-full"
            >
              <div
                className="h-full bg-[var(--rag-red)]"
                style={{ width: `${previewAmber}%` }}
              />
              <div
                className="h-full bg-[var(--rag-amber)]"
                style={{ width: `${previewGreen - previewAmber}%` }}
              />
              <div
                className="h-full bg-[var(--rag-green)]"
                style={{ width: `${100 - previewGreen}%` }}
              />
            </div>
          ) : (
            <div className="bg-muted h-3 w-full rounded-full" />
          )}
          {orderValid ? (
            <div className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-xs">
              <span className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="size-2 rounded-full bg-[var(--rag-red)]"
                />
                {translations("redBand", { value: amberPercent })}
              </span>
              <span className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="size-2 rounded-full bg-[var(--rag-amber)]"
                />
                {translations("amberBand", {
                  amber: amberPercent,
                  green: greenPercent,
                })}
              </span>
              <span className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="size-2 rounded-full bg-[var(--rag-green)]"
                />
                {translations("greenBand", { value: greenPercent })}
              </span>
            </div>
          ) : null}
        </div>
      </fieldset>

      <div className="border-border/60 flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <p className="text-muted-foreground text-xs">
          {translations("appliesImmediately")}
        </p>
        <Button type="submit" disabled={isPending} size="sm">
          <Save aria-hidden="true" className="size-4" />
          {isPending ? translations("saving") : translations("save")}
        </Button>
      </div>
    </form>
  );
}
