"use client";

import { useActionState, useRef, useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { Palette, RotateCcw, Save } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { BrandMark } from "@/components/brand-mark";
import { SectionCard } from "@/components/section-card";
import { SettingsSection } from "@/components/settings-section";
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
  BORDER_RADIUS_MAX,
  BORDER_RADIUS_MIN,
  DEFAULT_PRIMARY_HEX,
  DEFAULT_SECONDARY_HEX,
} from "@/lib/appearance-defaults";
import { isPageWidth, type PageWidth } from "@/lib/page-width";
import { saveAppearanceSettings } from "./actions";

type AppearanceFormProps = {
  primaryHex: string;
  secondaryHex: string;
  hasLogo: boolean;
  logoKey: string;
  borderRadius: number;
  pageWidth: PageWidth;
  orgName: string;
};

type ColorFieldProps = {
  label: string;
  description: string;
  value: string;
  defaultHex: string;
  name: string;
  error?: string;
  onChange: (value: string) => void;
};

function ColorField({
  label,
  description,
  value,
  defaultHex,
  name,
  error,
  onChange,
}: ColorFieldProps) {
  const translations = useTranslations("Admin.appearance");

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
            value={value}
            onChange={(event) => onChange(event.target.value)}
            aria-label={`${translations("colorPicker")}: ${label}`}
            className="h-9 w-14 cursor-pointer rounded border p-1"
          />
          <Input
            {...controlProps}
            name={name}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            className="w-32 font-mono"
          />
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => onChange(defaultHex)}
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
  orgName,
}: AppearanceFormProps) {
  const translations = useTranslations("Admin.appearance");
  const removeLogoInputRef = useRef<HTMLInputElement>(null);
  const logoFileInputRef = useRef<HTMLInputElement>(null);
  const savedPrimary = primaryHex || DEFAULT_PRIMARY_HEX;
  const savedSecondary = secondaryHex || DEFAULT_SECONDARY_HEX;
  const savedSnapshot = {
    primary: savedPrimary,
    secondary: savedSecondary,
    radiusValue: String(borderRadius),
    width: pageWidth,
  };
  const [primaryColor, setPrimaryColor] = useState(savedPrimary);
  const [secondaryColor, setSecondaryColor] = useState(savedSecondary);
  const [radiusValue, setRadiusValue] = useState(String(borderRadius));
  const [widthValue, setWidthValue] = useState<PageWidth>(pageWidth);
  const [fileDirty, setFileDirty] = useState(false);
  const [savedBaseline, setSavedBaseline] = useState(savedSnapshot);
  const [lastProps, setLastProps] = useState(savedSnapshot);
  const [submittedValues, setSubmittedValues] = useState<{
    primary: string;
    secondary: string;
    radiusValue: string;
    width: PageWidth;
  } | null>(null);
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
        setFileDirty(false);
      }
      return result;
    },
    undefined,
  );
  const [lastActionState, setLastActionState] = useState(state);

  const submitPreserved = usePreservedFormSubmit(action);
  useActionFeedback(state);

  // Adopt refreshed server props only when the form has no local edits
  // relative to the saved baseline, so edits made while a save is pending
  // (including reverting a field) are never overwritten.
  if (
    savedSnapshot.primary !== lastProps.primary ||
    savedSnapshot.secondary !== lastProps.secondary ||
    savedSnapshot.radiusValue !== lastProps.radiusValue ||
    savedSnapshot.width !== lastProps.width
  ) {
    const hadLocalEdits =
      primaryColor !== savedBaseline.primary ||
      secondaryColor !== savedBaseline.secondary ||
      radiusValue !== savedBaseline.radiusValue ||
      widthValue !== savedBaseline.width;
    setLastProps(savedSnapshot);
    setSavedBaseline(savedSnapshot);
    if (!hadLocalEdits) {
      setPrimaryColor(savedSnapshot.primary);
      setSecondaryColor(savedSnapshot.secondary);
      setRadiusValue(savedSnapshot.radiusValue);
      setWidthValue(savedSnapshot.width);
    }
  }

  if (state !== lastActionState) {
    setLastActionState(state);
    const savedAppearance = state?.ok ? state.savedAppearance : undefined;
    if (savedAppearance) {
      const canonical = {
        primary: savedAppearance.primaryHex || DEFAULT_PRIMARY_HEX,
        secondary: savedAppearance.secondaryHex || DEFAULT_SECONDARY_HEX,
        radiusValue: String(savedAppearance.borderRadius),
        width: savedAppearance.pageWidth,
      };
      const submitted = submittedValues;
      const matchesSubmitted =
        submitted !== null &&
        primaryColor === submitted.primary &&
        secondaryColor === submitted.secondary &&
        radiusValue === submitted.radiusValue &&
        widthValue === submitted.width;
      setSubmittedValues(null);
      setSavedBaseline(canonical);
      if (matchesSubmitted) {
        setPrimaryColor(canonical.primary);
        setSecondaryColor(canonical.secondary);
        setRadiusValue(canonical.radiusValue);
        setWidthValue(canonical.width);
      }
    } else if (state && !state.ok) {
      setSubmittedValues(null);
    }
  }

  const isDirty =
    fileDirty ||
    primaryColor !== savedBaseline.primary ||
    secondaryColor !== savedBaseline.secondary ||
    radiusValue !== savedBaseline.radiusValue ||
    widthValue !== savedBaseline.width;

  const parsedRadius = Number(radiusValue);
  const previewRadius = Number.isFinite(parsedRadius)
    ? Math.min(Math.max(parsedRadius, BORDER_RADIUS_MIN), BORDER_RADIUS_MAX)
    : borderRadius;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    setSubmittedValues({
      primary: primaryColor,
      secondary: secondaryColor,
      radiusValue,
      width: widthValue,
    });
    submitPreserved(event);
  }

  function setRemoveLogoFlag(remove: boolean) {
    if (removeLogoInputRef.current) {
      removeLogoInputRef.current.value = remove ? "true" : "false";
    }
  }

  function fieldError(field: string): string | undefined {
    if (!state || state.ok || state.field !== field) return undefined;
    return state.message;
  }

  function handleReset() {
    setRemoveLogoFlag(false);
    if (logoFileInputRef.current) {
      logoFileInputRef.current.value = "";
    }
    setPrimaryColor(savedBaseline.primary);
    setSecondaryColor(savedBaseline.secondary);
    setRadiusValue(savedBaseline.radiusValue);
    setWidthValue(savedBaseline.width);
    setFileDirty(false);
  }

  return (
    <form
      id="appearance-form"
      onSubmit={handleSubmit}
      className="grid gap-4 lg:grid-cols-3 lg:items-start"
    >
      <input
        ref={removeLogoInputRef}
        id="removeLogoInput"
        name="removeLogo"
        type="hidden"
        defaultValue="false"
      />

      <div className="flex min-w-0 flex-col gap-4 lg:col-span-2">
        <SettingsSection
          icon={Palette}
          title={translations("cardTitle")}
          description={translations("cardDescription")}
        >
          <div className="grid gap-6">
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
                  setFileDirty(true);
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
              value={primaryColor}
              defaultHex={DEFAULT_PRIMARY_HEX}
              name="primaryHex"
              error={fieldError("primaryHex")}
              onChange={setPrimaryColor}
            />

            <ColorField
              label={translations("secondaryColour")}
              description={translations("secondaryColourHint")}
              value={secondaryColor}
              defaultHex={DEFAULT_SECONDARY_HEX}
              name="secondaryHex"
              error={fieldError("secondaryHex")}
              onChange={setSecondaryColor}
            />

            <div className="border-t pt-6">
              <p className="text-sm font-medium">
                {translations("layoutTitle")}
              </p>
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
                  min={BORDER_RADIUS_MIN}
                  max={BORDER_RADIUS_MAX}
                  value={radiusValue}
                  onChange={(event) => setRadiusValue(event.target.value)}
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
                  <Select
                    name="pageWidth"
                    value={widthValue}
                    onValueChange={(value) => {
                      if (!isPageWidth(value)) return;
                      setWidthValue(value);
                    }}
                  >
                    <SelectTrigger {...controlProps} className="w-40">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="constrained">
                        {translations("constrained")}
                      </SelectItem>
                      <SelectItem value="wide">
                        {translations("wide")}
                      </SelectItem>
                      <SelectItem value="full">
                        {translations("full")}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                )}
              </FormField>
            </div>
          </div>
        </SettingsSection>
      </div>

      <aside className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-[calc(var(--app-header-height)+1rem)]">
        <SectionCard title={translations("preview.title")}>
          <div className="border-border/60 bg-muted/20 flex flex-col gap-4 rounded-xl border p-4">
            <BrandMark orgName={orgName} hasLogo={hasLogo} logoKey={logoKey} />
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="text-primary-foreground inline-flex h-9 items-center px-3 text-sm font-medium"
                style={{
                  backgroundColor: primaryColor,
                  borderRadius: `${previewRadius}px`,
                }}
              >
                {translations("preview.primaryButton")}
              </span>
              <span
                className="text-secondary-foreground border-border inline-flex h-9 items-center border px-3 text-sm font-medium"
                style={{
                  backgroundColor: secondaryColor,
                  borderRadius: `${previewRadius}px`,
                }}
              >
                {translations("preview.secondaryButton")}
              </span>
            </div>
            <dl className="grid gap-1 text-sm">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted-foreground text-xs">
                  {translations("pageWidth")}
                </dt>
                <dd>{translations(widthValue)}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted-foreground text-xs">
                  {translations("borderRadius")}
                </dt>
                <dd className="tabular-nums">{previewRadius}</dd>
              </div>
            </dl>
          </div>
        </SectionCard>
      </aside>

      <div className="border-border/60 bg-card/95 sticky bottom-2 z-10 flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3 shadow-sm backdrop-blur lg:col-span-3">
        <span className="text-sm font-medium" role="status" aria-live="polite">
          {isDirty ? translations("dirty") : translations("clean")}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!isDirty || isPending}
            onClick={handleReset}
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
