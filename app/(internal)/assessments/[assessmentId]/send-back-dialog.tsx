"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { Undo2 } from "lucide-react";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { SubmitButton } from "@/components/ui/submit-button";
import { Textarea } from "@/components/ui/textarea";
import { useActionFeedback } from "@/hooks/use-action-feedback";
import { usePreservedFormSubmit } from "@/hooks/use-preserved-form-submit";
import { sendBackToVendorAction } from "@/lib/actions/collaboration";
import { COMMENT_MAX_LENGTH } from "@/lib/portal";

export function SendBackDialog({ assessmentId }: { assessmentId: string }) {
  const translations = useTranslations("Assessments.detail.sendBack");
  const errorTranslations = useTranslations("Assessments.errors");
  const [open, setOpen] = useState(false);
  const [state, formAction, isPending] = useActionState(
    sendBackToVendorAction,
    undefined,
  );
  useActionFeedback(state, () => {
    setOpen(false);
  });
  const handleSubmit = usePreservedFormSubmit(formAction);
  const formId = `send-back-${assessmentId}`;

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger asChild>
        <Button type="button" variant="outline" size="sm">
          <Undo2 aria-hidden="true" className="size-4" />
          {translations("trigger")}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{translations("title")}</AlertDialogTitle>
          <AlertDialogDescription>
            {translations("description")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <form id={formId} onSubmit={handleSubmit} className="grid gap-2">
          <input type="hidden" name="assessmentId" value={assessmentId} />
          <FormField
            label={translations("messageLabel")}
            htmlFor={`${formId}-message`}
          >
            <Textarea
              id={`${formId}-message`}
              name="message"
              placeholder={translations("messagePlaceholder")}
              maxLength={COMMENT_MAX_LENGTH}
              rows={4}
            />
          </FormField>
          {state && !state.ok ? (
            <p className="text-destructive text-xs" role="alert">
              {state.message ?? errorTranslations("invalidInput")}
            </p>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel type="button">
              {translations("cancel")}
            </AlertDialogCancel>
            <SubmitButton type="submit" disabled={isPending}>
              {translations("confirm")}
            </SubmitButton>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
