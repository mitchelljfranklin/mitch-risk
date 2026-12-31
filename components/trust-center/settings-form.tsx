"use client";

import { useActionState, useId } from "react";
import { useTranslations } from "next-intl";
import { RotateCcw, Save } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  saveTrustCenterSettings,
  type TrustCenterActionState,
} from "@/lib/actions/trust-center";
import { useActionFeedback } from "@/hooks/use-action-feedback";
import { useDirtyForm } from "@/hooks/use-dirty-form";
import type { TrustCenterSettings } from "@/lib/settings/schema";
import { trustCenterFieldError } from "@/lib/trust-center-form";

type TrustCenterFormValues = {
  enabled: boolean;
  intro: string;
  contactEmail: string;
  includeInInvites: boolean;
  pageLoadsPerMin: string;
  downloadsPerMin: string;
};

function buildTrustCenterFormValues(
  settings: TrustCenterSettings,
): TrustCenterFormValues {
  return {
    enabled: settings.enabled,
    intro: settings.intro,
    contactEmail: settings.contactEmail,
    includeInInvites: settings.includeInInvites,
    pageLoadsPerMin: String(settings.pageLoadsPerMin),
    downloadsPerMin: String(settings.downloadsPerMin),
  };
}

function areTrustCenterValuesEqual(
  left: TrustCenterFormValues,
  right: TrustCenterFormValues,
): boolean {
  const fields = Object.keys(left) as (keyof TrustCenterFormValues)[];
  return fields.every((field) => left[field] === right[field]);
}

function savedTrustCenterValues(
  state: TrustCenterActionState,
): TrustCenterFormValues | undefined {
  if (!state?.ok || !state.savedTrustCenterSettings) return undefined;
  return buildTrustCenterFormValues(state.savedTrustCenterSettings);
}

export function TrustCenterSettingsForm({
  enabled,
  intro,
  contactEmail,
  includeInInvites,
  pageLoadsPerMin,
  downloadsPerMin,
}: TrustCenterSettings) {
  const translations = useTranslations("Admin.trustCenter");
  const [state, formAction, isPending] = useActionState(
    saveTrustCenterSettings,
    undefined,
  );
  useActionFeedback(state);
  const { values, updateField, isDirty, handleSubmit, reset } = useDirtyForm({
    serverValues: buildTrustCenterFormValues({
      enabled,
      intro,
      contactEmail,
      includeInInvites,
      pageLoadsPerMin,
      downloadsPerMin,
    }),
    state,
    formAction,
    areEqual: areTrustCenterValuesEqual,
    isSuccessState: (actionState) => Boolean(actionState?.ok),
    getCanonicalValues: savedTrustCenterValues,
  });
  const enabledHintId = useId();
  const includeInInvitesHintId = useId();

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-3">
          <Checkbox
            id="trustEnabled"
            name="enabled"
            checked={values.enabled}
            onCheckedChange={(checked) =>
              updateField("enabled", checked === true)
            }
            aria-describedby={enabledHintId}
          />
          <Label htmlFor="trustEnabled">{translations("enabled")}</Label>
        </div>
        <p id={enabledHintId} className="text-muted-foreground text-xs">
          {translations("enabledHint")}
        </p>
      </div>

      <FormField
        label={translations("intro")}
        htmlFor="trustIntro"
        helpText={translations("introHint")}
        error={trustCenterFieldError(state, "intro")}
      >
        <Textarea
          id="trustIntro"
          name="intro"
          rows={3}
          value={values.intro}
          onChange={(event) => updateField("intro", event.target.value)}
          placeholder={translations("introPlaceholder")}
        />
      </FormField>

      <FormField
        label={translations("contactEmail")}
        htmlFor="trustContactEmail"
        helpText={translations("contactEmailHint")}
        error={trustCenterFieldError(state, "contactEmail")}
      >
        <Input
          id="trustContactEmail"
          name="contactEmail"
          type="email"
          value={values.contactEmail}
          onChange={(event) => updateField("contactEmail", event.target.value)}
          placeholder={translations("contactEmailPlaceholder")}
        />
      </FormField>

      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-3">
          <Checkbox
            id="trustIncludeInInvites"
            name="includeInInvites"
            checked={values.includeInInvites}
            onCheckedChange={(checked) =>
              updateField("includeInInvites", checked === true)
            }
            aria-describedby={includeInInvitesHintId}
          />
          <Label htmlFor="trustIncludeInInvites">
            {translations("includeInInvites")}
          </Label>
        </div>
        <p
          id={includeInInvitesHintId}
          className="text-muted-foreground text-xs"
        >
          {translations("includeInInvitesHint")}
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField
          label={translations("pageLoads")}
          htmlFor="trustPageLoadsPerMin"
          error={trustCenterFieldError(state, "pageLoadsPerMin")}
        >
          <Input
            id="trustPageLoadsPerMin"
            name="pageLoadsPerMin"
            type="number"
            min={1}
            value={values.pageLoadsPerMin}
            onChange={(event) =>
              updateField("pageLoadsPerMin", event.target.value)
            }
            className="w-32"
          />
        </FormField>
        <FormField
          label={translations("downloads")}
          htmlFor="trustDownloadsPerMin"
          error={trustCenterFieldError(state, "downloadsPerMin")}
        >
          <Input
            id="trustDownloadsPerMin"
            name="downloadsPerMin"
            type="number"
            min={1}
            value={values.downloadsPerMin}
            onChange={(event) =>
              updateField("downloadsPerMin", event.target.value)
            }
            className="w-32"
          />
        </FormField>
      </div>

      <div className="border-border/60 flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <span className="text-sm font-medium" role="status" aria-live="polite">
          {isDirty ? translations("dirty") : translations("clean")}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!isDirty || isPending}
            onClick={reset}
          >
            <RotateCcw aria-hidden="true" className="size-4" />
            {translations("resetChanges")}
          </Button>
          <Button type="submit" disabled={isPending} size="sm">
            <Save aria-hidden="true" className="size-4" />
            {isPending ? translations("saving") : translations("save")}
          </Button>
        </div>
      </div>
    </form>
  );
}
