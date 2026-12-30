"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Save } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { saveUploadSettings } from "./actions";
import { useActionFeedback } from "@/hooks/use-action-feedback";
import { usePreservedFormSubmit } from "@/hooks/use-preserved-form-submit";
import { MAX_UPLOAD_MB, UPLOAD_EXTENSIONS } from "@/lib/upload-limits";

type UploadsFormProps = {
  maxUploadMb: number;
  allowedExtensions: string[];
};

export function UploadsForm({
  maxUploadMb,
  allowedExtensions,
}: UploadsFormProps) {
  const translations = useTranslations("Admin.storage.uploads");
  const [state, action, isPending] = useActionState(
    saveUploadSettings,
    undefined,
  );
  const handleSubmit = usePreservedFormSubmit(action);
  useActionFeedback(state);
  const error =
    state && !state.ok && state.field === "maxUploadMb"
      ? state.message
      : undefined;
  const extensionsError =
    state && !state.ok && state.field === "allowedExtensions"
      ? state.message
      : undefined;

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-6">
      <FormField
        label={translations("maxSize")}
        htmlFor="maxUploadMb"
        helpText={translations("maxSizeHint")}
        error={error}
      >
        <Input
          id="maxUploadMb"
          name="maxUploadMb"
          type="number"
          min={1}
          max={MAX_UPLOAD_MB}
          defaultValue={maxUploadMb}
          className="w-32"
        />
      </FormField>

      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium">
          {translations("allowedExtensions")}
        </legend>
        <p className="text-muted-foreground text-xs">
          {translations("allowedHint")}
        </p>
        <div className="flex flex-wrap gap-3">
          {UPLOAD_EXTENSIONS.map((ext) => {
            const checked = allowedExtensions.includes(ext);
            return (
              <label key={ext} className="flex items-center gap-2 text-sm">
                <Checkbox
                  key={`${ext}-${checked}`}
                  name="allowedExtensions"
                  value={ext}
                  defaultChecked={checked}
                />
                .{ext}
              </label>
            );
          })}
        </div>
        {extensionsError ? (
          <p className="text-destructive text-xs" role="alert">
            {extensionsError}
          </p>
        ) : null}
      </fieldset>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={isPending} size="sm">
          <Save aria-hidden="true" className="size-4" />
          {isPending ? translations("saving") : translations("save")}
        </Button>
      </div>
    </form>
  );
}
