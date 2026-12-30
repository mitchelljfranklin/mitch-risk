"use client";

import { useEffect, useState } from "react";
import { useActionState } from "react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { attachEvidenceToCertificationAction } from "@/lib/actions/vendors";
import { getFrameworkOptionsAction } from "@/lib/actions/certifications";
import { useActionFeedback } from "@/hooks/use-action-feedback";
import {
  ATTACHMENT_DISPLAY_NAME_MAX_LENGTH,
  ATTACHMENT_NOTES_MAX_LENGTH,
} from "@/lib/schemas/vendor";
import { Paperclip } from "lucide-react";

const initialState: { ok: boolean; message: string } | undefined = undefined;

export function AttachEvidenceButton({
  evidenceId,
  fileName,
}: {
  evidenceId: string;
  fileName: string;
}) {
  const translations = useTranslations("Assessments.detail.attachEvidence");
  const [open, setOpen] = useState(false);
  const [attachType, setAttachType] = useState<"certification" | "general">(
    "certification",
  );
  const [complianceEnabled, setComplianceEnabled] = useState(false);
  const [selectedFramework, setSelectedFramework] = useState("");
  const [frameworkOptions, setFrameworkOptions] = useState<{ name: string }[]>(
    [],
  );
  const [state, formAction, isPending] = useActionState(
    async (
      previousState: { ok: boolean; message: string } | undefined,
      formData: FormData,
    ) => {
      const result = await attachEvidenceToCertificationAction(
        previousState,
        formData,
      );
      if (result?.ok) {
        setOpen(false);
        setAttachType("certification");
        setComplianceEnabled(false);
        setSelectedFramework("");
      }
      return result;
    },
    initialState,
  );
  useActionFeedback(state);

  useEffect(() => {
    if (
      !open ||
      attachType !== "certification" ||
      frameworkOptions.length > 0
    ) {
      return;
    }
    let cancelled = false;
    void getFrameworkOptionsAction()
      .then((options) => {
        if (!cancelled) setFrameworkOptions(options);
      })
      .catch(() => {
        if (!cancelled) setFrameworkOptions([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open, attachType, frameworkOptions.length]);

  if (!open) {
    return (
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="h-6 px-1.5 text-xs"
        onClick={() => setOpen(true)}
      >
        <Paperclip aria-hidden="true" className="size-3" />
        {translations("trigger")}
      </Button>
    );
  }

  return (
    <form
      action={formAction}
      className="border-muted mt-1 flex flex-col gap-2 rounded-md border p-3"
    >
      <input type="hidden" name="evidenceId" value={evidenceId} />
      <input type="hidden" name="attachType" value={attachType} />
      <FormField
        label={translations("attachAs")}
        htmlFor={`attach-type-${evidenceId}`}
        className="gap-1"
      >
        {(controlProps) => (
          <Select
            value={attachType}
            onValueChange={(selectedValue) =>
              setAttachType(selectedValue as typeof attachType)
            }
          >
            <SelectTrigger id={controlProps.id} className="h-7 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="certification">
                {translations("certificationOption")}
              </SelectItem>
              <SelectItem value="general">
                {translations("generalOption")}
              </SelectItem>
            </SelectContent>
          </Select>
        )}
      </FormField>

      {attachType === "certification" ? (
        <>
          <FormField
            label={translations("certificationName")}
            htmlFor={`name-${evidenceId}`}
          >
            <Input
              id={`name-${evidenceId}`}
              name="name"
              required
              placeholder={translations("namePlaceholder")}
              className="h-7 text-xs"
            />
          </FormField>
          <FormField
            label={translations("issuer")}
            htmlFor={`issuer-${evidenceId}`}
          >
            <Input
              id={`issuer-${evidenceId}`}
              name="issuer"
              placeholder={translations("issuerPlaceholder")}
              className="h-7 text-xs"
            />
          </FormField>
          <FormField
            label={translations("expiryDate")}
            htmlFor={`expires-${evidenceId}`}
          >
            <Input
              id={`expires-${evidenceId}`}
              name="expiresDate"
              type="date"
              required
              className="h-7 text-xs"
            />
          </FormField>
          <FormField
            label={translations("displayNameForFile")}
            htmlFor={`displayName-${evidenceId}`}
          >
            <Input
              id={`displayName-${evidenceId}`}
              name="displayName"
              defaultValue={fileName}
              maxLength={ATTACHMENT_DISPLAY_NAME_MAX_LENGTH}
              className="h-7 text-xs"
            />
          </FormField>
          <FormField
            label={translations("notes")}
            htmlFor={`notes-${evidenceId}`}
          >
            <Textarea
              id={`notes-${evidenceId}`}
              name="notes"
              maxLength={ATTACHMENT_NOTES_MAX_LENGTH}
              rows={2}
              className="min-h-12 text-xs"
              placeholder={translations("notesPlaceholder")}
            />
          </FormField>

          {frameworkOptions.length > 0 ? (
            <div className="flex items-start gap-2">
              <Checkbox
                id={`compliance-${evidenceId}`}
                checked={complianceEnabled}
                onCheckedChange={(checked) =>
                  setComplianceEnabled(Boolean(checked))
                }
                className="mt-0.5"
              />
              <div className="grid flex-1 gap-1.5">
                <Label
                  htmlFor={`compliance-${evidenceId}`}
                  className="cursor-pointer text-xs font-normal"
                >
                  {translations("complianceActions")}
                </Label>
                {complianceEnabled ? (
                  <Select
                    name="frameworkName"
                    value={selectedFramework || undefined}
                    onValueChange={setSelectedFramework}
                  >
                    <SelectTrigger
                      id={`framework-${evidenceId}`}
                      aria-label={translations("selectFramework")}
                      className="h-7 text-xs"
                    >
                      <SelectValue
                        placeholder={translations("selectFramework")}
                      />
                    </SelectTrigger>
                    <SelectContent>
                      {frameworkOptions.map((option) => (
                        <SelectItem key={option.name} value={option.name}>
                          {option.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : null}
              </div>
            </div>
          ) : null}
        </>
      ) : (
        <>
          <FormField
            label={translations("displayName")}
            htmlFor={`displayName-${evidenceId}`}
          >
            <Input
              id={`displayName-${evidenceId}`}
              name="displayName"
              defaultValue={fileName}
              maxLength={ATTACHMENT_DISPLAY_NAME_MAX_LENGTH}
              className="h-7 text-xs"
            />
          </FormField>
          <FormField
            label={translations("notes")}
            htmlFor={`notes-${evidenceId}`}
          >
            <Textarea
              id={`notes-${evidenceId}`}
              name="notes"
              maxLength={ATTACHMENT_NOTES_MAX_LENGTH}
              rows={2}
              className="min-h-12 text-xs"
              placeholder={translations("generalNotesPlaceholder")}
            />
          </FormField>
        </>
      )}

      {state && !state.ok ? (
        <p className="text-destructive text-xs" role="alert">
          {state.message}
        </p>
      ) : null}
      <div className="flex items-center gap-2">
        <Button
          type="submit"
          size="sm"
          className="h-7 text-xs"
          disabled={isPending}
        >
          {isPending
            ? translations("adding")
            : attachType === "certification"
              ? translations("addCertification")
              : translations("attachToVendor")}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 text-xs"
          onClick={() => setOpen(false)}
        >
          {translations("cancel")}
        </Button>
      </div>
    </form>
  );
}
