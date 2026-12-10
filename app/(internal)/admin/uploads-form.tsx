"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Save } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { saveUploadSettings } from "./actions";
import { useActionFeedback } from "@/hooks/use-action-feedback";
import { MAX_UPLOAD_MB } from "@/lib/upload-limits";

type UploadsFormProps = {
  maxUploadMb: number;
  allowedExtensions: string[];
};

const ALL_EXTENSIONS = [
  "pdf",
  "png",
  "jpg",
  "jpeg",
  "docx",
  "xlsx",
  "csv",
  "txt",
  "zip",
  "pptx",
];

export function UploadsForm({
  maxUploadMb,
  allowedExtensions,
}: UploadsFormProps) {
  const translations = useTranslations("Admin.storage.uploads");
  const [state, action, isPending] = useActionState(
    saveUploadSettings,
    undefined,
  );
  useActionFeedback(state);

  return (
    <form action={action} className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <Label htmlFor="maxUploadMb">{translations("maxSize")}</Label>
        <p className="text-muted-foreground text-xs">
          {translations("maxSizeHint")}
        </p>
        <Input
          id="maxUploadMb"
          name="maxUploadMb"
          type="number"
          min={1}
          max={MAX_UPLOAD_MB}
          defaultValue={maxUploadMb}
          className="w-32"
        />
      </div>

      <div className="flex flex-col gap-2">
        <Label>{translations("allowedExtensions")}</Label>
        <p className="text-muted-foreground text-xs">
          {translations("allowedHint")}
        </p>
        <div className="flex flex-wrap gap-3">
          {ALL_EXTENSIONS.map((ext) => {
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
      </div>

      <div className="flex items-center gap-3">
        <Button type="submit" disabled={isPending} size="sm">
          <Save aria-hidden="true" className="size-4" />
          {isPending ? translations("saving") : translations("save")}
        </Button>
      </div>
    </form>
  );
}
