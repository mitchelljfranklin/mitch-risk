"use client";

import { useActionState, useState, type FormEvent } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import {
  Building2,
  ChevronRight,
  Mail,
  Palette,
  RotateCcw,
  Save,
  ShieldEllipsis,
  type LucideIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { BrandMark } from "@/components/brand-mark";
import { SectionCard } from "@/components/section-card";
import { SettingsSection } from "@/components/settings-section";
import {
  LOCALE_LABELS,
  LOCALES,
  isLocale,
  type Locale,
} from "@/lib/i18n/config";

import { saveOrganizationSettings, type SettingsActionState } from "./actions";
import { useActionFeedback } from "@/hooks/use-action-feedback";
import { usePreservedFormSubmit } from "@/hooks/use-preserved-form-submit";

type OrganizationFormProps = {
  name: string;
  supportEmail: string;
  defaultLocale: Locale;
  hasLogo: boolean;
  logoKey: string;
  canManageEmail: boolean;
  canManageTrustCenter: boolean;
};

type OrganizationFormValues = {
  name: string;
  supportEmail: string;
  defaultLocale: Locale;
};

const initialState: SettingsActionState = undefined;
const LINK_ROW_CLASS =
  "focus-visible:ring-ring/50 flex items-start justify-between gap-2 rounded-md py-2 outline-none focus-visible:ring-2";

type QuickLinkProps = {
  href: string;
  icon: LucideIcon;
  title: string;
  hint: string;
};

function QuickLink({ href, icon: Icon, title, hint }: QuickLinkProps) {
  return (
    <li>
      <Link href={href} className={LINK_ROW_CLASS}>
        <span className="flex min-w-0 items-start gap-2">
          <Icon
            aria-hidden="true"
            className="text-muted-foreground mt-0.5 size-4 shrink-0"
          />
          <span className="min-w-0">
            <span className="block text-sm font-medium">{title}</span>
            <span className="text-muted-foreground block text-xs">{hint}</span>
          </span>
        </span>
        <ChevronRight
          aria-hidden="true"
          className="text-muted-foreground mt-0.5 size-4 shrink-0 rtl:rotate-180"
        />
      </Link>
    </li>
  );
}

export function OrganizationForm({
  name,
  supportEmail,
  defaultLocale,
  hasLogo,
  logoKey,
  canManageEmail,
  canManageTrustCenter,
}: OrganizationFormProps) {
  const translations = useTranslations("Admin.general.form");
  const pageTranslations = useTranslations("Admin.general");
  const navTranslations = useTranslations("Shell.admin");
  const workspaceTranslations = useTranslations("Shell.workspace");
  const [state, formAction, isPending] = useActionState(
    saveOrganizationSettings,
    initialState,
  );
  const submitPreserved = usePreservedFormSubmit(formAction);
  useActionFeedback(state);
  const [values, setValues] = useState<OrganizationFormValues>({
    name,
    supportEmail,
    defaultLocale,
  });
  const [savedBaseline, setSavedBaseline] = useState<OrganizationFormValues>({
    name,
    supportEmail,
    defaultLocale,
  });
  const [lastProps, setLastProps] = useState<OrganizationFormValues>({
    name,
    supportEmail,
    defaultLocale,
  });
  const [submittedValues, setSubmittedValues] =
    useState<OrganizationFormValues | null>(null);
  const [lastActionState, setLastActionState] = useState(state);

  // Adopt refreshed server props only when the form has no local edits
  // relative to the saved baseline, so edits made while a save is pending
  // (including reverting a field) are never overwritten.
  if (
    name !== lastProps.name ||
    supportEmail !== lastProps.supportEmail ||
    defaultLocale !== lastProps.defaultLocale
  ) {
    const nextProps = { name, supportEmail, defaultLocale };
    const hadLocalEdits =
      values.name !== savedBaseline.name ||
      values.supportEmail !== savedBaseline.supportEmail ||
      values.defaultLocale !== savedBaseline.defaultLocale;
    setLastProps(nextProps);
    setSavedBaseline(nextProps);
    if (!hadLocalEdits) {
      setValues(nextProps);
    }
  }

  if (state !== lastActionState) {
    setLastActionState(state);
    if (state?.ok && state.savedOrganization) {
      const canonical = {
        name: state.savedOrganization.name,
        supportEmail: state.savedOrganization.supportEmail,
        defaultLocale: state.savedOrganization.defaultLocale,
      };
      const submitted = submittedValues;
      const matchesSubmitted =
        submitted !== null &&
        values.name === submitted.name &&
        values.supportEmail === submitted.supportEmail &&
        values.defaultLocale === submitted.defaultLocale;
      setSubmittedValues(null);
      setSavedBaseline(canonical);
      if (matchesSubmitted) {
        setValues(canonical);
      }
    } else if (state && !state.ok) {
      setSubmittedValues(null);
    }
  }

  const isDirty =
    values.name !== savedBaseline.name ||
    values.supportEmail !== savedBaseline.supportEmail ||
    values.defaultLocale !== savedBaseline.defaultLocale;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    setSubmittedValues(values);
    submitPreserved(event);
  }

  function fieldError(field: string): string | undefined {
    if (!state || state.ok || state.field !== field) return undefined;
    return state.message;
  }

  function handleReset() {
    setValues(savedBaseline);
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="grid gap-4 lg:grid-cols-3 lg:items-start"
    >
      <div className="flex min-w-0 flex-col gap-4 lg:col-span-2">
        <SettingsSection
          icon={Building2}
          title={pageTranslations("cardTitle")}
          description={pageTranslations("cardDescription")}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              label={translations("name")}
              htmlFor="org-name"
              error={fieldError("name")}
            >
              <Input
                id="org-name"
                name="name"
                dir="auto"
                value={values.name}
                onChange={(event) =>
                  setValues((previous) => ({
                    ...previous,
                    name: event.target.value,
                  }))
                }
                required
              />
            </FormField>
            <FormField
              label={translations("supportEmail")}
              htmlFor="org-support-email"
              error={fieldError("supportEmail")}
            >
              <Input
                id="org-support-email"
                name="supportEmail"
                type="email"
                value={values.supportEmail}
                onChange={(event) =>
                  setValues((previous) => ({
                    ...previous,
                    supportEmail: event.target.value,
                  }))
                }
              />
            </FormField>
            <FormField
              label={translations("defaultLanguage")}
              htmlFor="org-default-locale"
              helpText={translations("defaultLanguageHint")}
            >
              {(controlProps) => (
                <Select
                  name="defaultLocale"
                  value={values.defaultLocale}
                  onValueChange={(value) => {
                    if (!isLocale(value)) return;
                    setValues((previous) => ({
                      ...previous,
                      defaultLocale: value,
                    }));
                  }}
                >
                  <SelectTrigger {...controlProps}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {LOCALES.map((locale) => (
                      <SelectItem key={locale} value={locale}>
                        {LOCALE_LABELS[locale]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </FormField>
          </div>
        </SettingsSection>
      </div>

      <aside className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-[calc(var(--app-header-height)+1rem)]">
        <SectionCard title={pageTranslations("preview.title")}>
          <div className="border-border/60 bg-muted/20 rounded-xl border p-4">
            <BrandMark
              orgName={values.name.trim() || name}
              hasLogo={hasLogo}
              logoKey={logoKey}
            />
            <dl className="mt-4 grid gap-2 text-sm">
              <div>
                <dt className="text-muted-foreground text-xs">
                  {translations("supportEmail")}
                </dt>
                <dd className="break-words" dir="auto">
                  {values.supportEmail.trim() || "—"}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground text-xs">
                  {translations("defaultLanguage")}
                </dt>
                <dd>{LOCALE_LABELS[values.defaultLocale]}</dd>
              </div>
            </dl>
          </div>
        </SectionCard>

        <SectionCard title={pageTranslations("quickLinks.title")}>
          <ul className="divide-border/60 divide-y">
            <QuickLink
              href="/admin/appearance"
              icon={Palette}
              title={navTranslations("sections.appearance")}
              hint={pageTranslations("quickLinks.appearanceHint")}
            />
            {canManageEmail ? (
              <QuickLink
                href="/admin/email"
                icon={Mail}
                title={navTranslations("sections.email")}
                hint={pageTranslations("quickLinks.emailHint")}
              />
            ) : null}
            {canManageTrustCenter ? (
              <QuickLink
                href="/trust-center"
                icon={ShieldEllipsis}
                title={workspaceTranslations("trustCenter")}
                hint={pageTranslations("quickLinks.trustCenterHint")}
              />
            ) : null}
          </ul>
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
