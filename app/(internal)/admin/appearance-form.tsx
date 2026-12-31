"use client";

import {
  useActionState,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
} from "react";
import { useFormatter, useTranslations } from "next-intl";
import {
  CheckCircle2,
  Monitor,
  Palette,
  RotateCcw,
  Save,
  Trash2,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Link as UiLink } from "@/components/ui/link";
import { PageHeader } from "@/components/page-header";
import { BrandMark } from "@/components/brand-mark";
import { SectionCard } from "@/components/section-card";
import { SettingsSection } from "@/components/settings-section";
import { useActionFeedback } from "@/hooks/use-action-feedback";
import { usePreservedFormSubmit } from "@/hooks/use-preserved-form-submit";
import {
  BORDER_RADIUS_MAX,
  BORDER_RADIUS_MIN,
  DEFAULT_PRIMARY_HEX,
  DEFAULT_SECONDARY_HEX,
} from "@/lib/appearance-defaults";
import type { PageWidth } from "@/lib/page-width";
import {
  accentContrastInfo,
  accentForDarkBackground,
  DARK_TINT_SURFACE,
  fillContrastInfo,
  foregroundFor,
  isValidHexColor,
  LIGHT_TINT_SURFACE,
  normalizeHex,
  textColorForTint,
} from "@/lib/theme-colors";
import { cn } from "@/lib/utils";
import { saveAppearanceSettings } from "./actions";

type AppearanceFormProps = {
  orgName: string;
  primaryHex: string;
  secondaryHex: string;
  hasLogo: boolean;
  logoKey: string;
  borderRadius: number;
  pageWidth: PageWidth;
  lastUpdatedAt: string | null;
  lastUpdatedByName: string | null;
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
            value={normalizeHex(value, defaultHex)}
            onChange={(event) => onChange(event.target.value)}
            aria-label={`${translations("colorPicker")}: ${label}`}
            className="border-input bg-background h-9 w-14 cursor-pointer rounded-md border p-1"
          />
          <Input
            {...controlProps}
            name={name}
            value={value}
            placeholder={defaultHex}
            onChange={(event) => onChange(event.target.value)}
            className="w-32 font-mono"
          />
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => onChange("")}
          >
            <RotateCcw aria-hidden="true" className="size-4" />
            {translations("reset")}
          </Button>
        </div>
      )}
    </FormField>
  );
}

const WIDTH_MODES: PageWidth[] = ["constrained", "wide", "full"];

const PREVIEW_WIDTH_CLASS: Record<PageWidth, string> = {
  constrained: "max-w-56",
  wide: "max-w-80",
  full: "max-w-full",
};

export function AppearanceForm({
  orgName,
  primaryHex,
  secondaryHex,
  hasLogo,
  logoKey,
  borderRadius,
  pageWidth,
  lastUpdatedAt,
  lastUpdatedByName,
}: AppearanceFormProps) {
  const translations = useTranslations("Admin.appearance");
  const headerTranslations = useTranslations("Shell.header");
  const formatter = useFormatter();
  const logoFileInputRef = useRef<HTMLInputElement>(null);
  const removeLogoInputRef = useRef<HTMLInputElement>(null);
  const resetToDefaultsInputRef = useRef<HTMLInputElement>(null);
  const savedSnapshot = {
    primary: primaryHex,
    secondary: secondaryHex,
    radiusValue: String(borderRadius),
    width: pageWidth,
  };
  const [state, action, isPending] = useActionState(
    saveAppearanceSettings,
    undefined,
  );
  const submitPreserved = usePreservedFormSubmit(action);
  useActionFeedback(state);
  const [primaryColor, setPrimaryColor] = useState(primaryHex);
  const [secondaryColor, setSecondaryColor] = useState(secondaryHex);
  const [radiusValue, setRadiusValue] = useState(String(borderRadius));
  const [widthValue, setWidthValue] = useState<PageWidth>(pageWidth);
  const [previewMode, setPreviewMode] = useState<"light" | "dark">("light");
  const [fileDirty, setFileDirty] = useState(false);
  const [savedBaseline, setSavedBaseline] = useState(savedSnapshot);
  const [lastProps, setLastProps] = useState(savedSnapshot);
  const [submittedValues, setSubmittedValues] = useState<{
    primary: string;
    secondary: string;
    radiusValue: string;
    width: PageWidth;
  } | null>(null);
  const [lastActionState, setLastActionState] = useState(state);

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
        primary: savedAppearance.primaryHex,
        secondary: savedAppearance.secondaryHex,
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
  const previewRadius =
    radiusValue.trim() === ""
      ? borderRadius
      : Number.isFinite(parsedRadius)
        ? Math.min(Math.max(parsedRadius, BORDER_RADIUS_MIN), BORDER_RADIUS_MAX)
        : borderRadius;
  const previewPrimary = normalizeHex(primaryColor, DEFAULT_PRIMARY_HEX);
  const previewSecondary = normalizeHex(secondaryColor, DEFAULT_SECONDARY_HEX);
  const hasCustomPrimary = isValidHexColor(primaryColor);
  const hasCustomSecondary = isValidHexColor(secondaryColor);
  const darkAccent = accentForDarkBackground(previewPrimary);
  const isDarkPreview = previewMode === "dark";
  const radiusRem = previewRadius / 16;
  const previewStyle: CSSProperties & Record<string, string> = {
    "--radius": `${radiusRem}rem`,
    "--radius-sm": `calc(${previewRadius}px - 4px)`,
    "--radius-md": `calc(${previewRadius}px - 2px)`,
    "--radius-lg": `${previewRadius}px`,
    "--radius-xl": `${previewRadius + 4}px`,
    ...(hasCustomPrimary
      ? isDarkPreview
        ? {
            "--primary": darkAccent,
            "--primary-foreground": foregroundFor(darkAccent),
            "--primary-text": textColorForTint(
              darkAccent,
              DARK_TINT_SURFACE,
              "lighten",
            ),
            "--ring": darkAccent,
          }
        : {
            "--primary": previewPrimary,
            "--primary-foreground": foregroundFor(previewPrimary),
            "--primary-text": textColorForTint(
              previewPrimary,
              LIGHT_TINT_SURFACE,
              "darken",
            ),
            "--ring": previewPrimary,
          }
      : {}),
    ...(!isDarkPreview && hasCustomSecondary
      ? {
          "--secondary": previewSecondary,
          "--secondary-foreground": foregroundFor(previewSecondary),
        }
      : {}),
  };

  const contrastRows = [
    {
      key: "primaryLight" as const,
      ...fillContrastInfo(previewPrimary),
    },
    {
      key: "primaryDark" as const,
      ...fillContrastInfo(darkAccent),
    },
    {
      key: "secondaryLight" as const,
      ...fillContrastInfo(previewSecondary),
    },
    {
      key: "accentLight" as const,
      ...accentContrastInfo(previewPrimary, LIGHT_TINT_SURFACE, "darken"),
    },
    {
      key: "accentDark" as const,
      ...accentContrastInfo(darkAccent, DARK_TINT_SURFACE, "lighten"),
    },
  ];

  function setRemoveLogoFlag(remove: boolean) {
    if (removeLogoInputRef.current) {
      removeLogoInputRef.current.value = remove ? "true" : "false";
    }
  }

  function setResetToDefaultsFlag(reset: boolean) {
    if (resetToDefaultsInputRef.current) {
      resetToDefaultsInputRef.current.value = reset ? "true" : "false";
    }
  }

  function fieldError(field: string): string | undefined {
    if (!state || state.ok || state.field !== field) return undefined;
    return state.message;
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    setSubmittedValues({
      primary: primaryColor,
      secondary: secondaryColor,
      radiusValue,
      width: widthValue,
    });
    submitPreserved(event);
    // FormData has already been captured, so clear transient flags and file
    // inputs now to avoid stale values on a later attempt.
    setFileDirty(false);
    setRemoveLogoFlag(false);
    setResetToDefaultsFlag(false);
    if (logoFileInputRef.current) {
      logoFileInputRef.current.value = "";
    }
  }

  function handleReset() {
    setRemoveLogoFlag(false);
    setResetToDefaultsFlag(false);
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
      className="flex flex-col gap-6"
    >
      <input
        ref={removeLogoInputRef}
        id="removeLogoInput"
        name="removeLogo"
        type="hidden"
        defaultValue="false"
      />
      <input
        ref={resetToDefaultsInputRef}
        name="resetToDefaults"
        type="hidden"
        defaultValue="false"
      />

      <PageHeader
        icon={Palette}
        title={translations("title")}
        description={translations("subtitle")}
        meta={
          isDirty || lastUpdatedAt ? (
            <div className="flex flex-wrap items-center gap-2">
              {isDirty ? (
                <Badge
                  variant="secondary"
                  className="bg-warning/10 text-warning-text border-transparent text-xs"
                >
                  {translations("unsaved")}
                </Badge>
              ) : null}
              {lastUpdatedAt ? (
                <span className="text-muted-foreground text-sm">
                  {translations("lastUpdated", {
                    date: formatter.dateTime(new Date(lastUpdatedAt), {
                      dateStyle: "medium",
                      timeStyle: "short",
                      timeZone: "UTC",
                    }),
                    name: lastUpdatedByName ?? translations("system"),
                  })}
                </span>
              ) : null}
            </div>
          ) : undefined
        }
        actions={
          <ConfirmDialog
            title={translations("resetTitle")}
            description={translations("resetDescription")}
            confirmLabel={translations("resetConfirm")}
            formId="appearance-form"
            onConfirm={() => setResetToDefaultsFlag(true)}
          >
            <Button type="button" variant="outline" size="sm">
              <RotateCcw aria-hidden="true" className="size-4" />
              {translations("resetConfirm")}
            </Button>
          </ConfirmDialog>
        }
      />

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-6">
          <SettingsSection
            icon={Palette}
            title={translations("brandingTitle")}
            description={translations("brandingDescription")}
          >
            <div className="flex flex-col gap-6">
              <div className="grid gap-3">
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
                  <div className="flex flex-wrap items-center gap-3">
                    <img
                      src={`/api/brand/logo?v=${logoKey}`}
                      alt={translations("currentLogoAlt")}
                      width={48}
                      height={48}
                      className="border-border/60 h-10 w-auto rounded-md border object-contain"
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
                        className="text-destructive-text w-fit"
                      >
                        <Trash2 aria-hidden="true" className="size-4" />
                        {translations("removeLogo")}
                      </Button>
                    </ConfirmDialog>
                  </div>
                ) : null}
              </div>

              <div className="border-border/60 grid gap-6 border-t pt-6 lg:grid-cols-2">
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
              </div>

              <div className="border-border/60 border-t pt-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-sm font-semibold">
                    {translations("contrast.title")}
                  </h3>
                  <p className="text-muted-foreground text-xs">
                    {translations("contrast.hint")}
                  </p>
                </div>
                <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                  {contrastRows.map((row) => (
                    <li
                      key={row.key}
                      className="border-border/60 flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm"
                    >
                      <span>{translations(`contrast.${row.key}`)}</span>
                      <span className="flex items-center gap-2">
                        <span className="text-muted-foreground tabular-nums">
                          {translations("contrast.ratio", {
                            ratio: row.ratio.toFixed(2),
                          })}
                        </span>
                        <Badge
                          variant="secondary"
                          className={cn(
                            "border-transparent text-xs",
                            row.passesAA
                              ? "bg-success/10 text-success-text"
                              : "bg-warning/10 text-warning-text",
                          )}
                        >
                          {row.passesAA
                            ? translations("contrast.pass")
                            : translations("contrast.fail")}
                        </Badge>
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="text-muted-foreground mt-2 text-xs">
                  {translations("contrast.secondaryDarkNote")}
                </p>
              </div>
            </div>
          </SettingsSection>

          <SettingsSection
            icon={Monitor}
            title={translations("layoutTitle")}
            description={translations("layoutHint")}
          >
            <div className="grid gap-6 sm:grid-cols-[10rem_minmax(0,1fr)]">
              <FormField
                label={translations("borderRadius")}
                htmlFor="borderRadius"
                helpText={translations("borderRadiusHint")}
                error={fieldError("borderRadius")}
              >
                {(controlProps) => (
                  <div className="flex flex-col gap-2">
                    <Input
                      {...controlProps}
                      id="borderRadius"
                      name="borderRadius"
                      type="number"
                      min={BORDER_RADIUS_MIN}
                      max={BORDER_RADIUS_MAX}
                      value={radiusValue}
                      onChange={(event) => setRadiusValue(event.target.value)}
                      className="w-24"
                    />
                    <input
                      type="range"
                      min={BORDER_RADIUS_MIN}
                      max={BORDER_RADIUS_MAX}
                      step={1}
                      value={previewRadius}
                      onChange={(event) => setRadiusValue(event.target.value)}
                      aria-label={translations("radiusSlider")}
                      className="accent-primary w-full cursor-pointer"
                    />
                  </div>
                )}
              </FormField>
              <div className="grid gap-2">
                <span className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
                  {translations("pageWidth")}
                </span>
                <p className="text-muted-foreground text-xs">
                  {translations("pageWidthHint")}
                </p>
                <fieldset className="grid gap-3 sm:grid-cols-3">
                  <legend className="sr-only">
                    {translations("pageWidth")}
                  </legend>
                  {WIDTH_MODES.map((mode) => {
                    const selected = widthValue === mode;
                    return (
                      <label
                        key={mode}
                        className={cn(
                          "focus-within:ring-ring/50 relative flex cursor-pointer flex-col gap-1 rounded-xl border p-3 transition-colors focus-within:ring-2",
                          selected
                            ? "border-primary bg-primary/5"
                            : "border-border/60 hover:bg-muted/30",
                        )}
                      >
                        <input
                          type="radio"
                          name="pageWidth"
                          value={mode}
                          checked={selected}
                          onChange={() => setWidthValue(mode)}
                          className="sr-only"
                        />
                        <span className="flex items-center justify-between gap-2">
                          <span
                            className={cn(
                              "text-sm font-medium",
                              selected && "text-primary-text",
                            )}
                          >
                            {translations(mode)}
                          </span>
                          {selected ? (
                            <Badge
                              variant="secondary"
                              className="gap-1 text-xs"
                            >
                              <CheckCircle2
                                aria-hidden="true"
                                className="size-3"
                              />
                              {translations("selected")}
                            </Badge>
                          ) : null}
                        </span>
                        <span className="text-muted-foreground text-xs">
                          {translations(`${mode}Hint`)}
                        </span>
                      </label>
                    );
                  })}
                </fieldset>
              </div>
            </div>
          </SettingsSection>
        </div>

        <aside className="flex min-w-0 flex-col gap-4">
          <SectionCard
            title={translations("preview.title")}
            description={translations("preview.description")}
            actions={
              <div
                role="group"
                aria-label={translations("preview.title")}
                className="flex items-center rounded-md border p-0.5"
              >
                {(["light", "dark"] as const).map((mode) => (
                  <Button
                    key={mode}
                    type="button"
                    size="sm"
                    variant={previewMode === mode ? "secondary" : "ghost"}
                    aria-pressed={previewMode === mode}
                    onClick={() => setPreviewMode(mode)}
                    className={cn(
                      "h-7 px-2 text-xs",
                      previewMode !== mode && "text-muted-foreground",
                    )}
                  >
                    {mode === "light"
                      ? headerTranslations("themeLight")
                      : headerTranslations("themeDark")}
                  </Button>
                ))}
              </div>
            }
          >
            <div
              style={previewStyle}
              className={cn(
                "border-border/60 bg-background flex flex-col gap-4 rounded-xl border p-4",
                isDarkPreview && "dark",
              )}
            >
              <div className="bg-card flex flex-col gap-3 rounded-lg border p-4 shadow-sm">
                <BrandMark
                  orgName={orgName}
                  hasLogo={hasLogo}
                  logoKey={logoKey}
                />
                <p className="text-muted-foreground text-xs">
                  {translations("preview.welcome")}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="bg-primary text-primary-foreground inline-flex items-center px-3 py-1.5 text-xs font-semibold"
                    style={{ borderRadius: `${previewRadius}px` }}
                  >
                    {translations("preview.primaryButton")}
                  </span>
                  <span
                    className="bg-secondary text-secondary-foreground inline-flex items-center px-3 py-1.5 text-xs font-semibold"
                    style={{ borderRadius: `${previewRadius}px` }}
                  >
                    {translations("preview.secondaryButton")}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="bg-success/10 text-success-text inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold">
                    {translations("preview.active")}
                  </span>
                  <span className="bg-info/10 text-info-text inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold">
                    {translations("preview.inReview")}
                  </span>
                  <span className="bg-warning/10 text-warning-text inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold">
                    {translations("preview.overdue")}
                  </span>
                  <Badge variant="secondary" className="text-xs">
                    {translations("preview.metadata")}
                  </Badge>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="border-border inline-flex items-center rounded-full border bg-[var(--rag-green)]/10 px-2 py-0.5 text-xs font-semibold text-[var(--rag-green-text)] tabular-nums">
                    92%
                  </span>
                  <span className="border-border inline-flex items-center rounded-full border bg-[var(--rag-amber)]/10 px-2 py-0.5 text-xs font-semibold text-[var(--rag-amber-text)] tabular-nums">
                    74%
                  </span>
                  <span className="border-border inline-flex items-center rounded-full border bg-[var(--rag-red)]/10 px-2 py-0.5 text-xs font-semibold text-[var(--rag-red-text)] tabular-nums">
                    42%
                  </span>
                </div>
                <div
                  className={cn(
                    "text-muted-foreground mx-auto rounded-md border border-dashed p-2 text-center text-xs",
                    PREVIEW_WIDTH_CLASS[widthValue],
                  )}
                >
                  {translations(widthValue)}
                </div>
              </div>
              <p className="text-muted-foreground text-xs">
                {translations("preview.hint")}
              </p>
            </div>
          </SectionCard>

          <SectionCard
            title={translations("widthRulesTitle")}
            description={translations("widthRulesDescription")}
          >
            <div className="flex flex-col gap-3 text-sm">
              <div className="flex items-center justify-between gap-3">
                <span>{translations("widthRules.full")}</span>
                <Badge variant="secondary" className="text-xs">
                  {translations("widthRules.fullValue")}
                </Badge>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span>{translations("widthRules.admin")}</span>
                <Badge variant="secondary" className="text-xs">
                  {translations("widthRules.adminValue")}
                </Badge>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span>{translations("widthRules.wide")}</span>
                <Badge variant="secondary" className="text-xs">
                  {translations("widthRules.wideValue")}
                </Badge>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span>{translations("widthRules.setting")}</span>
                <Badge variant="outline" className="text-xs">
                  {translations("widthRules.settingValue")}
                </Badge>
              </div>
              <div className="border-border/60 border-t pt-3">
                <Button asChild size="sm" variant="outline">
                  <UiLink href="/style-guide" variant="unstyled">
                    <Palette aria-hidden="true" className="size-4" />
                    {translations("openStyleGuide")}
                  </UiLink>
                </Button>
              </div>
            </div>
          </SectionCard>
        </aside>
      </div>

      <div className="border-border/60 bg-card/95 sticky bottom-2 z-10 flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3 shadow-sm backdrop-blur">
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
