"use client";

import { useActionState, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Save } from "lucide-react";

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
import { Separator } from "@/components/ui/separator";
import { saveStorageSettings } from "./actions";
import { useActionFeedback } from "@/hooks/use-action-feedback";
import { usePreservedFormSubmit } from "@/hooks/use-preserved-form-submit";
import type { StorageSettingsView } from "@/lib/settings";

type StorageFormProps = {
  defaults: StorageSettingsView;
};

const initialState:
  { ok: boolean; message: string; field?: string } | undefined = undefined;

type StorageProvider = StorageSettingsView["provider"];

export function StorageForm({ defaults }: StorageFormProps) {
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
  const handleSubmit = usePreservedFormSubmit(formAction);
  useActionFeedback(state);
  const [provider, setProvider] = useState<StorageProvider>(defaults.provider);

  function fieldError(field: string): string | undefined {
    if (!state || state.ok || state.field !== field) return undefined;
    return state.message;
  }

  return (
    <form onSubmit={handleSubmit} className="grid gap-6">
      <div className="grid gap-4 sm:max-w-md">
        <FormField
          label={translations("provider")}
          htmlFor="storage-provider"
          helpText={translations("providerHint")}
          error={fieldError("provider")}
        >
          {(controlProps) => (
            <Select
              name="provider"
              value={provider}
              onValueChange={(value) =>
                setProvider(
                  value === "s3" || value === "azure" ? value : "local",
                )
              }
            >
              <SelectTrigger {...controlProps}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="local">{translations("local")}</SelectItem>
                <SelectItem value="s3">{translations("s3")}</SelectItem>
                <SelectItem value="azure">{translations("azure")}</SelectItem>
              </SelectContent>
            </Select>
          )}
        </FormField>
      </div>

      <div
        className={provider === "s3" ? "grid gap-6" : "hidden"}
        aria-hidden={provider !== "s3" ? true : undefined}
      >
        <Separator />
        <div className="grid gap-4 sm:max-w-md">
          <h3 className="text-sm font-medium">{translations("s3Title")}</h3>
          <FormField
            label={translations("bucket")}
            htmlFor="s3-bucket"
            error={fieldError("s3Bucket")}
          >
            <Input
              id="s3-bucket"
              name="s3Bucket"
              defaultValue={defaults.s3Bucket}
              disabled={provider !== "s3"}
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
              disabled={provider !== "s3"}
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
              disabled={provider !== "s3"}
            />
          </FormField>
          <FormField
            label={translations("secretAccessKey")}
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
              placeholder={defaults.s3SecretConfigured ? "········" : ""}
              disabled={provider !== "s3"}
            />
          </FormField>
        </div>
      </div>

      <div
        className={provider === "azure" ? "grid gap-6" : "hidden"}
        aria-hidden={provider !== "azure" ? true : undefined}
      >
        <Separator />
        <div className="grid gap-4 sm:max-w-md">
          <h3 className="text-sm font-medium">{translations("azureTitle")}</h3>
          <FormField
            label={translations("containerName")}
            htmlFor="azure-containerName"
            error={fieldError("azureContainerName")}
          >
            <Input
              id="azure-containerName"
              name="azureContainerName"
              defaultValue={defaults.azureContainerName}
              disabled={provider !== "azure"}
            />
          </FormField>
          <FormField
            label={translations("connectionString")}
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
              placeholder={
                defaults.azureConnectionStringConfigured ? "········" : ""
              }
              disabled={provider !== "azure"}
            />
          </FormField>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={isPending} className="w-fit">
          <Save aria-hidden="true" className="size-4" />
          {isPending ? translations("saving") : translations("save")}
        </Button>
      </div>
    </form>
  );
}
