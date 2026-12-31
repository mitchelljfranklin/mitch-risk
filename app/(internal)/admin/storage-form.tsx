"use client";

import { useActionState, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import {
  CheckCircle2,
  Cloud,
  HardDrive,
  Save,
  Send,
  ShieldCheck,
} from "lucide-react";

import { InfoCallout } from "@/components/info-callout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useActionFeedback } from "@/hooks/use-action-feedback";
import { usePreservedFormSubmit } from "@/hooks/use-preserved-form-submit";
import type { StorageSettingsView } from "@/lib/settings";
import {
  saveStorageSettings,
  testStorageConnectionAction,
  type SettingsActionState,
} from "./actions";

type StorageFormProps = {
  defaults: StorageSettingsView;
};

type StorageProvider = StorageSettingsView["provider"];

const initialState: SettingsActionState = undefined;

export function StorageForm(props: StorageFormProps) {
  const fingerprint = JSON.stringify(props.defaults);
  return <StorageFormInner key={fingerprint} {...props} />;
}

function SecretStatus({ configured }: { configured: boolean }) {
  const translations = useTranslations("Admin.storage.form");
  return (
    <Badge
      className={
        configured
          ? "bg-success/10 text-success-text"
          : "bg-muted text-muted-foreground"
      }
    >
      {configured ? translations("configured") : translations("notSet")}
    </Badge>
  );
}

function StorageFormInner({ defaults }: StorageFormProps) {
  const translations = useTranslations("Admin.storage.form");
  const s3SecretRef = useRef<HTMLInputElement>(null);
  const azureConnectionStringRef = useRef<HTMLInputElement>(null);
  const [state, formAction, isPending] = useActionState(
    async (
      previousState: Parameters<typeof saveStorageSettings>[0],
      formData: FormData,
    ) => {
      const result = await saveStorageSettings(previousState, formData);
      if (result?.ok) {
        if (s3SecretRef.current) s3SecretRef.current.value = "";
        if (azureConnectionStringRef.current) {
          azureConnectionStringRef.current.value = "";
        }
      }
      return result;
    },
    initialState,
  );
  const handleSaveSubmit = usePreservedFormSubmit(formAction);
  useActionFeedback(state);

  const [testState, testAction, isTesting] = useActionState(
    testStorageConnectionAction,
    initialState,
  );
  const handleTestSubmit = usePreservedFormSubmit(testAction);
  useActionFeedback(testState);

  const [provider, setProvider] = useState<StorageProvider>(defaults.provider);

  const providerOptions: {
    value: StorageProvider;
    title: string;
    description: string;
    security: string;
  }[] = [
    {
      value: "local",
      title: translations("local"),
      description: translations("providerLocalDesc"),
      security: translations("providerLocalSecurity"),
    },
    {
      value: "s3",
      title: translations("s3"),
      description: translations("providerS3Desc"),
      security: translations("providerS3Security"),
    },
    {
      value: "azure",
      title: translations("azure"),
      description: translations("providerAzureDesc"),
      security: translations("providerAzureSecurity"),
    },
  ];

  function fieldError(field: string): string | undefined {
    if (!state || state.ok || state.field !== field) return undefined;
    return state.message;
  }

  const providerError = fieldError("provider");

  return (
    <div className="flex flex-col gap-6">
      <form onSubmit={handleSaveSubmit} className="flex flex-col gap-6">
        <fieldset className="flex flex-col gap-3">
          <legend className="text-sm font-medium">
            {translations("providerLegend")}
          </legend>
          <div className="grid gap-3 md:grid-cols-3">
            {providerOptions.map((option) => {
              const selected = provider === option.value;
              const Icon = option.value === "local" ? HardDrive : Cloud;
              return (
                <label
                  key={option.value}
                  className={cn(
                    "focus-within:ring-ring/50 flex cursor-pointer flex-col gap-2 rounded-xl border p-4 transition-colors focus-within:ring-2",
                    selected
                      ? "border-primary bg-primary/5"
                      : "border-border/60 hover:bg-muted/40",
                  )}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 text-sm font-semibold">
                      <input
                        type="radio"
                        name="provider"
                        value={option.value}
                        checked={selected}
                        onChange={() => setProvider(option.value)}
                        className="accent-primary size-4"
                      />
                      <Icon className="size-4" aria-hidden="true" />
                      {option.title}
                    </span>
                    {selected ? (
                      <CheckCircle2
                        className="text-primary-text size-4"
                        aria-hidden="true"
                      />
                    ) : null}
                  </span>
                  <span className="text-muted-foreground text-xs">
                    {option.description}
                  </span>
                  <span className="text-muted-foreground flex items-start gap-1.5 text-xs">
                    <ShieldCheck
                      className="mt-0.5 size-3.5 shrink-0"
                      aria-hidden="true"
                    />
                    {option.security}
                  </span>
                </label>
              );
            })}
          </div>
          <p className="text-muted-foreground text-xs">
            {translations("providerHint")}
          </p>
          {providerError ? (
            <p className="text-destructive text-xs" role="alert">
              {providerError}
            </p>
          ) : null}
        </fieldset>

        <InfoCallout tone="warning" title={translations("migrationTitle")}>
          {translations("migrationNote")}
        </InfoCallout>

        {provider === "local" ? (
          <p className="text-muted-foreground border-border/60 border-t pt-6 text-sm">
            {translations("local")} — {translations("providerLocalSecurity")}
          </p>
        ) : null}

        {provider === "s3" ? (
          <div className="border-border/60 flex min-w-0 flex-col gap-4 border-t pt-6">
            <h3 className="text-sm font-semibold">{translations("s3Title")}</h3>
            <div className="grid max-w-2xl gap-4 sm:grid-cols-2">
              <FormField
                label={translations("bucket")}
                htmlFor="s3-bucket"
                error={fieldError("s3Bucket")}
              >
                <Input
                  id="s3-bucket"
                  name="s3Bucket"
                  defaultValue={defaults.s3Bucket}
                />
              </FormField>
              <FormField
                label={translations("region")}
                htmlFor="s3-region"
                error={fieldError("s3Region")}
              >
                <Input
                  id="s3-region"
                  name="s3Region"
                  defaultValue={defaults.s3Region}
                  placeholder={translations("regionPlaceholder")}
                />
              </FormField>
              <FormField
                label={translations("accessKeyId")}
                htmlFor="s3-accessKeyId"
                error={fieldError("s3AccessKeyId")}
              >
                <Input
                  id="s3-accessKeyId"
                  name="s3AccessKeyId"
                  defaultValue={defaults.s3AccessKeyId}
                />
              </FormField>
              <FormField
                label={
                  <span className="flex flex-wrap items-center gap-2">
                    {translations("secretAccessKey")}
                    <SecretStatus configured={defaults.s3SecretConfigured} />
                  </span>
                }
                htmlFor="s3-secretAccessKey"
                helpText={translations("secretHint")}
                error={fieldError("s3SecretAccessKey")}
              >
                <Input
                  ref={s3SecretRef}
                  id="s3-secretAccessKey"
                  name="s3SecretAccessKey"
                  type="password"
                  defaultValue=""
                  autoComplete="off"
                  placeholder={defaults.s3SecretConfigured ? "········" : ""}
                />
              </FormField>
            </div>
          </div>
        ) : null}

        {provider === "azure" ? (
          <div className="border-border/60 flex min-w-0 flex-col gap-4 border-t pt-6">
            <h3 className="text-sm font-semibold">
              {translations("azureTitle")}
            </h3>
            <div className="grid max-w-2xl gap-4 sm:grid-cols-2">
              <FormField
                label={translations("containerName")}
                htmlFor="azure-containerName"
                error={fieldError("azureContainerName")}
              >
                <Input
                  id="azure-containerName"
                  name="azureContainerName"
                  defaultValue={defaults.azureContainerName}
                />
              </FormField>
              <FormField
                label={
                  <span className="flex flex-wrap items-center gap-2">
                    {translations("connectionString")}
                    <SecretStatus
                      configured={defaults.azureConnectionStringConfigured}
                    />
                  </span>
                }
                htmlFor="azure-connectionString"
                helpText={translations("secretHint")}
                error={fieldError("azureConnectionString")}
              >
                <Input
                  ref={azureConnectionStringRef}
                  id="azure-connectionString"
                  name="azureConnectionString"
                  type="password"
                  defaultValue=""
                  autoComplete="off"
                  placeholder={
                    defaults.azureConnectionStringConfigured ? "········" : ""
                  }
                />
              </FormField>
            </div>
          </div>
        ) : null}

        {provider !== "s3" ? (
          <>
            <input type="hidden" name="s3Bucket" value={defaults.s3Bucket} />
            <input type="hidden" name="s3Region" value={defaults.s3Region} />
            <input
              type="hidden"
              name="s3AccessKeyId"
              value={defaults.s3AccessKeyId}
            />
          </>
        ) : null}
        {provider !== "azure" ? (
          <input
            type="hidden"
            name="azureContainerName"
            value={defaults.azureContainerName}
          />
        ) : null}

        <div className="border-border/60 flex items-center justify-end gap-2 border-t pt-4">
          <Button type="submit" disabled={isPending} className="w-fit">
            <Save aria-hidden="true" className="size-4" />
            {isPending ? translations("saving") : translations("save")}
          </Button>
        </div>
      </form>

      <form
        onSubmit={handleTestSubmit}
        className="border-border/60 flex flex-col gap-3 border-t pt-6"
      >
        <div>
          <h3 className="text-sm font-semibold">{translations("testTitle")}</h3>
          <p className="text-muted-foreground text-xs">
            {translations("testHint")}
          </p>
        </div>
        <Button
          type="submit"
          variant="outline"
          disabled={isTesting}
          className="w-fit"
        >
          <Send aria-hidden="true" className="size-4" />
          {isTesting ? translations("testing") : translations("test")}
        </Button>
        {testState && !testState.ok ? (
          <p className="text-destructive-text text-sm" role="alert">
            {testState.message}
          </p>
        ) : null}
        {testState && testState.ok ? (
          <p className="text-success-text text-sm" role="status">
            {testState.message}
          </p>
        ) : null}
      </form>
    </div>
  );
}
