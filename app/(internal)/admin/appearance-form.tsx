"use client";

import { useActionState, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Save } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { useActionFeedback } from "@/hooks/use-action-feedback";
import { usePreservedFormSubmit } from "@/hooks/use-preserved-form-submit";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DEFAULT_PRIMARY_HEX,
  DEFAULT_SECONDARY_HEX,
} from "@/lib/appearance-defaults";
import type { PageWidth } from "@/lib/page-width";
import { saveAppearanceSettings } from "./actions";

type AppearanceFormProps = {
  primaryHex: string;
  secondaryHex: string;
  hasLogo: boolean;
  logoKey: string;
  borderRadius: number;
  pageWidth: PageWidth;
};

function ColorField({
  label,
  description,
  hexValue,
  defaultHex,
  name,
  error,
}: {
  label: string;
  description: string;
  hexValue: string;
  defaultHex: string;
  name: string;
  error?: string;
}) {
  const translations = useTranslations("Admin.appearance");
  const [color, setColor] = useState(hexValue || defaultHex);

  return (
    <FormField
      label={label}
      htmlFor={name}
      helpText={description}
      error={error}
    >
      {(controlProps) => (
        <div className="flex flex-wrap items-center gap-3">
          <input
            id={`${name}Color`}
            type="color"
            value={color}
            onChange={(event) => setColor(event.target.value)}
            aria-label={`${translations("colorPicker")}: ${label}`}
            className="h-9 w-14 cursor-pointer rounded border p-1"
          />
          <Input
            {...controlProps}
            name={name}
            value={color}
            onChange={(event) => setColor(event.target.value)}
            className="w-32 font-mono"
          />
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => setColor(defaultHex)}
          >
            {translations("reset")}
          </Button>
        </div>
      )}
    </FormField>
  );
}

export function AppearanceForm({
  primaryHex,
  secondaryHex,
  hasLogo,
  logoKey,
  borderRadius,
  pageWidth,
}: AppearanceFormProps) {
  const translations = useTranslations("Admin.appearance");
  const removeLogoInputRef = useRef<HTMLInputElement>(null);
  const logoFileInputRef = useRef<HTMLInputElement>(null);
  const [state, action, isPending] = useActionState(
    async (
      previousState: Parameters<typeof saveAppearanceSettings>[0],
      formData: FormData,
    ) => {
      const result = await saveAppearanceSettings(previousState, formData);
      if (result?.ok) {
        if (removeLogoInputRef.current) {
          removeLogoInputRef.current.value = "false";
        }
        if (logoFileInputRef.current) {
          logoFileInputRef.current.value = "";
        }
      }
      return result;
    },
    undefined,
  );

  const handleSubmit = usePreservedFormSubmit(action);
  useActionFeedback(state);

  function setRemoveLogoFlag(remove: boolean) {
    if (removeLogoInputRef.current) {
      removeLogoInputRef.current.value = remove ? "true" : "false";
    }
  }

  function fieldError(field: string): string | undefined {
    if (!state || state.ok || state.field !== field) return undefined;
    return state.message;
  }

  return (
    <form id="appearance-form" onSubmit={handleSubmit} className="grid gap-6">
      <input
        ref={removeLogoInputRef}
        id="removeLogoInput"
        name="removeLogo"
        type="hidden"
        defaultValue="false"
      />
      <FormField
        label={translations("logo")}
        htmlFor="logoFile"
        helpText={hasLogo ? undefined : translations("noLogo")}
        error={fieldError("logoFile")}
      >
        <Input
          ref={logoFileInputRef}
          id="logoFile"
          name="logoFile"
          type="file"
          accept="image/*"
          className="cursor-pointer"
          onChange={(event) => {
            if (event.target.files && event.target.files.length > 0) {
              setRemoveLogoFlag(false);
            }
          }}
        />
      </FormField>
      {hasLogo ? (
        <div className="flex flex-col gap-2">
          <img
            src={`/api/brand/logo?v=${logoKey}`}
            alt={translations("currentLogoAlt")}
            width={48}
            height={48}
            className="h-12 w-auto rounded-md border object-contain"
          />
          <ConfirmDialog
            title={translations("removeLogoTitle")}
            description={translations("removeLogoDescription")}
            confirmLabel={translations("remove")}
            formId="appearance-form"
            onConfirm={() => setRemoveLogoFlag(true)}
          >
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-destructive w-fit"
            >
              {translations("removeLogo")}
            </Button>
          </ConfirmDialog>
        </div>
      ) : null}

      <ColorField
        label={translations("primaryColour")}
        description={translations("primaryColourHint")}
        hexValue={primaryHex}
        defaultHex={DEFAULT_PRIMARY_HEX}
        name="primaryHex"
        error={fieldError("primaryHex")}
      />

      <ColorField
        label={translations("secondaryColour")}
        description={translations("secondaryColourHint")}
        hexValue={secondaryHex}
        defaultHex={DEFAULT_SECONDARY_HEX}
        name="secondaryHex"
        error={fieldError("secondaryHex")}
      />

      <div className="border-t pt-6">
        <p className="text-sm font-medium">{translations("layoutTitle")}</p>
        <p className="text-muted-foreground text-xs">
          {translations("layoutHint")}
        </p>
      </div>

      <div className="grid gap-6 sm:grid-cols-2">
        <FormField
          label={translations("borderRadius")}
          htmlFor="borderRadius"
          helpText={translations("borderRadiusHint")}
          error={fieldError("borderRadius")}
        >
          <Input
            id="borderRadius"
            name="borderRadius"
            type="number"
            min={0}
            max={16}
            key={borderRadius}
            defaultValue={borderRadius}
            className="w-32"
          />
        </FormField>
        <FormField
          label={translations("pageWidth")}
          htmlFor="pageWidth"
          helpText={translations("pageWidthHint")}
          error={fieldError("pageWidth")}
        >
          {(controlProps) => (
            <Select name="pageWidth" defaultValue={pageWidth} key={pageWidth}>
              <SelectTrigger {...controlProps} className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="constrained">
                  {translations("constrained")}
                </SelectItem>
                <SelectItem value="wide">{translations("wide")}</SelectItem>
                <SelectItem value="full">{translations("full")}</SelectItem>
              </SelectContent>
            </Select>
          )}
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
