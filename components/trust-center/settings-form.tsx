"use client";

import { useActionState, useId } from "react";
import { useTranslations } from "next-intl";
import { Save } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { saveTrustCenterSettings } from "@/lib/actions/trust-center";
import { useActionFeedback } from "@/hooks/use-action-feedback";
import { usePreservedFormSubmit } from "@/hooks/use-preserved-form-submit";
import { trustCenterFieldError } from "@/lib/trust-center-form";

type TrustCenterSettingsFormProps = {
  enabled: boolean;
  intro: string;
  contactEmail: string;
  includeInInvites: boolean;
  pageLoadsPerMin: number;
  downloadsPerMin: number;
};

export function TrustCenterSettingsForm({
  enabled,
  intro,
  contactEmail,
  includeInInvites,
  pageLoadsPerMin,
  downloadsPerMin,
}: TrustCenterSettingsFormProps) {
  const translations = useTranslations("Admin.trustCenter");
  const [state, action, isPending] = useActionState(
    saveTrustCenterSettings,
    undefined,
  );
  const handleSubmit = usePreservedFormSubmit(action);
  useActionFeedback(state);
  const enabledHintId = useId();
  const includeInInvitesHintId = useId();

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-3">
          <Checkbox
            key={String(enabled)}
            id="trustEnabled"
            name="enabled"
            defaultChecked={enabled}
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
          defaultValue={intro}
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
          defaultValue={contactEmail}
          placeholder={translations("contactEmailPlaceholder")}
          className="w-72"
        />
      </FormField>

      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-3">
          <Checkbox
            key={String(includeInInvites)}
            id="trustIncludeInInvites"
            name="includeInInvites"
            defaultChecked={includeInInvites}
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
            key={pageLoadsPerMin}
            defaultValue={pageLoadsPerMin}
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
            key={downloadsPerMin}
            defaultValue={downloadsPerMin}
            className="w-32"
          />
        </FormField>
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
