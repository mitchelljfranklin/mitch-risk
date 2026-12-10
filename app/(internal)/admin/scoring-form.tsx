"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Save } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { type SettingsActionState, saveScoringSettings } from "./actions";
import { useActionFeedback } from "@/hooks/use-action-feedback";

type ScoringFormProps = {
  riskWeightCritical: number;
  riskWeightHigh: number;
  riskWeightMedium: number;
  riskWeightLow: number;
  ragAmber: number;
  ragGreen: number;
};

const initialState: SettingsActionState = undefined;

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
  useActionFeedback(state);

  return (
    <form action={formAction} className="grid gap-4">
      <div className="grid gap-2">
        <Label className="text-sm font-medium">
          {translations("riskWeights")}
        </Label>
        <div className="grid grid-cols-4 gap-2">
          {(
            [
              ["CRITICAL", "criticalWeight", riskWeightCritical],
              ["HIGH", "highWeight", riskWeightHigh],
              ["MEDIUM", "mediumWeight", riskWeightMedium],
              ["LOW", "lowWeight", riskWeightLow],
            ] as const
          ).map(([label, name, value]) => (
            <div key={name} className="grid gap-1">
              <Label htmlFor={name} className="text-xs">
                {riskWeights.has(label) ? riskWeights(label) : label}
              </Label>
              <Input
                id={name}
                name={name}
                type="number"
                min={0}
                defaultValue={String(value)}
              />
            </div>
          ))}
        </div>
      </div>
      <div className="grid gap-2">
        <Label className="text-sm font-medium">
          {translations("ragThresholds")}
        </Label>
        <p className="text-muted-foreground text-xs">
          {translations("ragHint")}
        </p>
        <div className="grid grid-cols-2 gap-2">
          <div className="grid gap-1">
            <Label htmlFor="ragGreen" className="text-xs">
              {translations("green")}
            </Label>
            <Input
              id="ragGreen"
              name="ragGreen"
              type="number"
              min={0}
              max={1}
              step={0.01}
              defaultValue={String(ragGreen)}
            />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="ragAmber" className="text-xs">
              {translations("amber")}
            </Label>
            <Input
              id="ragAmber"
              name="ragAmber"
              type="number"
              min={0}
              max={1}
              step={0.01}
              defaultValue={String(ragAmber)}
            />
          </div>
        </div>
      </div>
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={isPending} size="sm">
          <Save aria-hidden="true" className="size-4" />
          {isPending ? translations("saving") : translations("save")}
        </Button>
      </div>
    </form>
  );
}
