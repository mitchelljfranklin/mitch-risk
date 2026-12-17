"use client";

import { useActionState } from "react";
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
  useActionFeedback(state);

  function fieldError(field: string): string | undefined {
    if (!state || state.ok || state.field !== field) return undefined;
    return state.message;
  }

  return (
    <form action={action} className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-3">
          <Checkbox
            key={String(enabled)}
            id="trustEnabled"
            name="enabled"
            defaultChecked={enabled}
          />
          <Label htmlFor="trustEnabled">{translations("enabled")}</Label>
        </div>
        <p className="text-muted-foreground text-xs">
          {translations("enabledHint")}
        </p>
      </div>

      <FormField
        label={translations("intro")}
        htmlFor="trustIntro"
        helpText={translations("introHint")}
        error={fieldError("intro")}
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
        error={fieldError("contactEmail")}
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
          />
          <Label htmlFor="trustIncludeInInvites">
            {translations("includeInInvites")}
          </Label>
        </div>
        <p className="text-muted-foreground text-xs">
          {translations("includeInInvitesHint")}
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField
          label={translations("pageLoads")}
          htmlFor="trustPageLoadsPerMin"
          error={fieldError("pageLoadsPerMin")}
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
          error={fieldError("downloadsPerMin")}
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
