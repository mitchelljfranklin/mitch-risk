"use client";

import {
  type ReactNode,
  type Ref,
  useActionState,
  useRef,
  useState,
} from "react";
import { useTranslations } from "next-intl";
import { Save } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { CopyLink } from "@/components/copy-link";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { SecretStatusBadge } from "@/components/ui/secret-status-badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import {
  type SettingsActionState,
  generateBreakGlassUrlAction,
  saveSsoSettings,
} from "./actions";
import { useActionFeedback } from "@/hooks/use-action-feedback";
import { usePreservedFormSubmit } from "@/hooks/use-preserved-form-submit";
import {
  NO_AUTO_PROVISION_ROLE_VALUE,
  PRESERVE_AUTO_PROVISION_ROLE_VALUE,
} from "@/lib/sso-constants";

type SsoFormProps = {
  entraIdEnabled: boolean;
  entraIdClientId: string;
  entraIdSecretConfigured: boolean;
  googleEnabled: boolean;
  googleClientId: string;
  googleSecretConfigured: boolean;
  oidcEnabled: boolean;
  oidcName: string;
  oidcIssuer: string;
  oidcClientId: string;
  oidcSecretConfigured: boolean;
  autoProvisionRoleId: string;
  autoProvisionRoleLocked: boolean;
  autoProvisionRoleName: string;
  roles: { id: string; name: string }[];
  allowedDomain: string;
  disableLocalAuth: boolean;
  breakGlassConfigured: boolean;
};

const initialState: SettingsActionState = undefined;

const breakGlassInitialState:
  { ok: boolean; message: string; url?: string } | undefined = undefined;

function BreakGlassSection({
  breakGlassConfigured,
}: {
  breakGlassConfigured: boolean;
}) {
  const translations = useTranslations("Admin.signIn.breakGlass");
  const [state, formAction, isPending] = useActionState(
    generateBreakGlassUrlAction,
    breakGlassInitialState,
  );
  useActionFeedback(state);

  return (
    <section
      aria-label={translations("title")}
      className="grid gap-3 rounded-xl border p-4"
    >
      <p className="text-sm font-semibold">{translations("title")}</p>
      <p className="text-muted-foreground text-xs">
        {translations("description")}{" "}
        {breakGlassConfigured
          ? translations("configured")
          : translations("notConfigured")}
      </p>
      {state?.ok && state.url ? <CopyLink value={state.url} /> : null}
      <form action={formAction}>
        <Button type="submit" variant="outline" size="sm" disabled={isPending}>
          {isPending
            ? translations("generating")
            : breakGlassConfigured
              ? translations("regenerate")
              : translations("generate")}
        </Button>
      </form>
    </section>
  );
}

function ProviderSection({
  label,
  enabledName,
  enabledDefault,
  clientIdName,
  clientIdDefault,
  clientSecretName,
  secretConfigured,
  clientIdError,
  clientSecretError,
  clientSecretRef,
  children,
}: {
  label: string;
  enabledName: string;
  enabledDefault: boolean;
  clientIdName: string;
  clientIdDefault: string;
  clientSecretName: string;
  secretConfigured: boolean;
  clientIdError?: string;
  clientSecretError?: string;
  clientSecretRef?: Ref<HTMLInputElement>;
  children?: ReactNode;
}) {
  const translations = useTranslations("Admin.signIn.sso");
  const [enabled, setEnabled] = useState(enabledDefault);

  return (
    <section aria-label={label} className="grid gap-3 rounded-xl border p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold">{label}</span>
          <Badge
            className={
              enabled
                ? "bg-success/10 text-success-text"
                : "bg-muted text-muted-foreground"
            }
          >
            {enabled ? translations("enabled") : translations("disabled")}
          </Badge>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <Checkbox
            key={String(enabledDefault)}
            name={enabledName}
            checked={enabled}
            onCheckedChange={(checked) => setEnabled(Boolean(checked))}
          />
          {translations("enabled")}
        </label>
      </div>
      <fieldset
        disabled={!enabled}
        className={
          enabled
            ? children
              ? "m-0 grid min-w-0 gap-3 border-0 p-0"
              : "m-0 grid min-w-0 gap-4 border-0 p-0 sm:grid-cols-2"
            : "hidden"
        }
        aria-hidden={!enabled ? true : undefined}
      >
        {children ? (
          children
        ) : (
          <>
            <FormField
              label={translations("clientId")}
              htmlFor={clientIdName}
              error={clientIdError}
            >
              <Input
                id={clientIdName}
                name={clientIdName}
                defaultValue={clientIdDefault}
              />
            </FormField>
            <FormField
              label={
                <span className="flex flex-wrap items-center gap-2">
                  {translations("clientSecret")}
                  <SecretStatusBadge
                    configured={secretConfigured}
                    configuredLabel={translations("secretConfigured")}
                    notConfiguredLabel={translations("secretNotSet")}
                  />
                </span>
              }
              htmlFor={clientSecretName}
              error={clientSecretError}
              helpText={translations("secretHint")}
            >
              <Input
                ref={clientSecretRef}
                id={clientSecretName}
                name={clientSecretName}
                type="password"
                aria-label={translations("clientSecret")}
                autoComplete="off"
                placeholder={
                  secretConfigured
                    ? translations("secretKeep")
                    : translations("secretEnter")
                }
              />
            </FormField>
          </>
        )}
      </fieldset>
    </section>
  );
}

export function SsoForm({
  entraIdEnabled,
  entraIdClientId,
  entraIdSecretConfigured,
  googleEnabled,
  googleClientId,
  googleSecretConfigured,
  oidcEnabled,
  oidcName,
  oidcIssuer,
  oidcClientId,
  oidcSecretConfigured,
  autoProvisionRoleId,
  autoProvisionRoleLocked,
  autoProvisionRoleName,
  roles,
  allowedDomain,
  disableLocalAuth,
  breakGlassConfigured,
}: SsoFormProps) {
  const translations = useTranslations("Admin.signIn.sso");
  const entraSecretRef = useRef<HTMLInputElement>(null);
  const googleSecretRef = useRef<HTMLInputElement>(null);
  const oidcSecretRef = useRef<HTMLInputElement>(null);
  const [state, formAction, isPending] = useActionState(
    async (
      previousState: Parameters<typeof saveSsoSettings>[0],
      formData: FormData,
    ) => {
      const result = await saveSsoSettings(previousState, formData);
      if (result?.ok) {
        if (entraSecretRef.current) entraSecretRef.current.value = "";
        if (googleSecretRef.current) googleSecretRef.current.value = "";
        if (oidcSecretRef.current) oidcSecretRef.current.value = "";
      }
      return result;
    },
    initialState,
  );
  const handleSubmit = usePreservedFormSubmit(formAction);
  useActionFeedback(state);

  function fieldError(field: string): string | undefined {
    if (!state || state.ok || state.field !== field) return undefined;
    return state.message;
  }

  return (
    <div className="grid gap-6">
      <form onSubmit={handleSubmit} className="grid gap-4">
        {state && !state.ok && !state.field ? (
          <p className="text-destructive text-sm" role="alert">
            {state.message}
          </p>
        ) : null}
        <ProviderSection
          label={translations("entraId")}
          enabledName="entraIdEnabled"
          enabledDefault={entraIdEnabled}
          clientIdName="entraIdClientId"
          clientIdDefault={entraIdClientId}
          clientSecretName="entraIdClientSecret"
          secretConfigured={entraIdSecretConfigured}
          clientIdError={fieldError("entraIdClientId")}
          clientSecretError={fieldError("entraIdClientSecret")}
          clientSecretRef={entraSecretRef}
        />

        <ProviderSection
          label={translations("google")}
          enabledName="googleEnabled"
          enabledDefault={googleEnabled}
          clientIdName="googleClientId"
          clientIdDefault={googleClientId}
          clientSecretName="googleClientSecret"
          secretConfigured={googleSecretConfigured}
          clientIdError={fieldError("googleClientId")}
          clientSecretError={fieldError("googleClientSecret")}
          clientSecretRef={googleSecretRef}
        />

        <ProviderSection
          label={translations("oidc")}
          enabledName="oidcEnabled"
          enabledDefault={oidcEnabled}
          clientIdName="oidcClientId"
          clientIdDefault={oidcClientId}
          clientSecretName="oidcClientSecret"
          secretConfigured={oidcSecretConfigured}
          clientIdError={fieldError("oidcClientId")}
          clientSecretError={fieldError("oidcClientSecret")}
        >
          <FormField
            label={translations("displayName")}
            htmlFor="oidcName"
            error={fieldError("oidcName")}
          >
            <Input
              id="oidcName"
              name="oidcName"
              defaultValue={oidcName}
              placeholder={translations("displayNamePlaceholder")}
            />
          </FormField>
          <FormField
            label={translations("issuerUrl")}
            htmlFor="oidcIssuer"
            error={fieldError("oidcIssuer")}
          >
            <Input
              id="oidcIssuer"
              name="oidcIssuer"
              defaultValue={oidcIssuer}
              placeholder={translations("issuerPlaceholder")}
            />
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              label={translations("clientId")}
              htmlFor="oidcClientId"
              error={fieldError("oidcClientId")}
            >
              <Input
                id="oidcClientId"
                name="oidcClientId"
                defaultValue={oidcClientId}
              />
            </FormField>
            <FormField
              label={
                <span className="flex flex-wrap items-center gap-2">
                  {translations("clientSecret")}
                  <SecretStatusBadge
                    configured={oidcSecretConfigured}
                    configuredLabel={translations("secretConfigured")}
                    notConfiguredLabel={translations("secretNotSet")}
                  />
                </span>
              }
              htmlFor="oidcClientSecret"
              error={fieldError("oidcClientSecret")}
              helpText={translations("secretHint")}
            >
              <Input
                ref={oidcSecretRef}
                id="oidcClientSecret"
                name="oidcClientSecret"
                type="password"
                aria-label={translations("clientSecret")}
                autoComplete="off"
                placeholder={
                  oidcSecretConfigured
                    ? translations("secretKeep")
                    : translations("secretEnter")
                }
              />
            </FormField>
          </div>
        </ProviderSection>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            label={translations("defaultRole")}
            htmlFor="autoProvisionRoleId"
            error={fieldError("autoProvisionRoleId")}
          >
            {(controlProps) => (
              <Select
                key={`${autoProvisionRoleId}-${autoProvisionRoleLocked}`}
                name="autoProvisionRoleId"
                defaultValue={
                  autoProvisionRoleLocked
                    ? PRESERVE_AUTO_PROVISION_ROLE_VALUE
                    : autoProvisionRoleId || NO_AUTO_PROVISION_ROLE_VALUE
                }
              >
                <SelectTrigger {...controlProps}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {autoProvisionRoleLocked ? (
                    <SelectItem value={PRESERVE_AUTO_PROVISION_ROLE_VALUE}>
                      {autoProvisionRoleName}
                    </SelectItem>
                  ) : null}
                  <SelectItem value={NO_AUTO_PROVISION_ROLE_VALUE}>
                    {translations("noAutoProvision")}
                  </SelectItem>
                  {roles.map((role) => (
                    <SelectItem key={role.id} value={role.id}>
                      {role.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </FormField>
          <FormField
            label={translations("allowedDomain")}
            htmlFor="allowedDomain"
            error={fieldError("allowedDomain")}
          >
            <Input
              id="allowedDomain"
              name="allowedDomain"
              placeholder={translations("allowedDomainPlaceholder")}
              defaultValue={allowedDomain}
            />
          </FormField>
        </div>

        <div className="grid gap-2 rounded-md border p-3">
          <label className="flex items-center gap-2 text-sm font-medium">
            <Checkbox
              key={String(disableLocalAuth)}
              name="disableLocalAuth"
              defaultChecked={disableLocalAuth}
            />
            {translations("disableLocalAuth")}
          </label>
          <p className="text-muted-foreground text-xs">
            {translations("disableLocalAuthHint")}
          </p>
          {fieldError("disableLocalAuth") ? (
            <p className="text-destructive text-xs">
              {fieldError("disableLocalAuth")}
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={isPending} size="sm">
            <Save aria-hidden="true" className="size-4" />
            {isPending ? translations("saving") : translations("save")}
          </Button>
        </div>
      </form>

      <BreakGlassSection breakGlassConfigured={breakGlassConfigured} />
    </div>
  );
}
