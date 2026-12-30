"use client";

import { type ReactNode, useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { Save } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { CopyLink } from "@/components/copy-link";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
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
import { NO_AUTO_PROVISION_ROLE_VALUE } from "@/lib/sso-constants";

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
    <div className="grid gap-3 rounded-md border p-3">
      <p className="text-sm font-medium">{translations("title")}</p>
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
    </div>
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
  children?: ReactNode;
}) {
  const translations = useTranslations("Admin.signIn.sso");
  const [enabled, setEnabled] = useState(enabledDefault);

  return (
    <div className="grid gap-3 rounded-md border p-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium">{label}</p>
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
              label={translations("clientSecret")}
              htmlFor={clientSecretName}
              helpText={translations("secretHint")}
            >
              <Input
                id={clientSecretName}
                name={clientSecretName}
                type="password"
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
    </div>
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
  roles,
  allowedDomain,
  disableLocalAuth,
  breakGlassConfigured,
}: SsoFormProps) {
  const translations = useTranslations("Admin.signIn.sso");
  const [state, formAction, isPending] = useActionState(
    saveSsoSettings,
    initialState,
  );
  useActionFeedback(state);

  function fieldError(field: string): string | undefined {
    if (!state || state.ok || state.field !== field) return undefined;
    return state.message;
  }

  return (
    <div className="grid gap-6">
      <form action={formAction} className="grid gap-4">
        <ProviderSection
          label={translations("entraId")}
          enabledName="entraIdEnabled"
          enabledDefault={entraIdEnabled}
          clientIdName="entraIdClientId"
          clientIdDefault={entraIdClientId}
          clientSecretName="entraIdClientSecret"
          secretConfigured={entraIdSecretConfigured}
          clientIdError={fieldError("entraIdClientId")}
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
              label={translations("clientSecret")}
              htmlFor="oidcClientSecret"
              helpText={translations("secretHint")}
            >
              <Input
                id="oidcClientSecret"
                name="oidcClientSecret"
                type="password"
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
                key={autoProvisionRoleId}
                name="autoProvisionRoleId"
                defaultValue={
                  autoProvisionRoleId || NO_AUTO_PROVISION_ROLE_VALUE
                }
              >
                <SelectTrigger {...controlProps}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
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
