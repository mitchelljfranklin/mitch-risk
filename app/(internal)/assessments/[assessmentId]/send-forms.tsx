"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";

import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/submit-button";
import { useActionFeedback } from "@/hooks/use-action-feedback";
import { usePreservedFormSubmit } from "@/hooks/use-preserved-form-submit";
import {
  generateLinkAction,
  sendAssessmentAction,
  sendToCustomEmailAction,
} from "@/lib/actions/assessments";
import { isPasswordWithinMaxBytes } from "@/lib/password-limits";

type SendFormState = { ok: boolean; message?: string } | undefined;

async function submitSendAssessment(
  _previousState: SendFormState,
  formData: FormData,
): Promise<SendFormState> {
  return sendAssessmentAction(formData);
}

async function submitGenerateLink(
  _previousState: SendFormState,
  formData: FormData,
): Promise<SendFormState> {
  return generateLinkAction(formData);
}

async function submitCustomEmail(
  _previousState: SendFormState,
  formData: FormData,
): Promise<SendFormState> {
  return sendToCustomEmailAction(formData);
}

type SendFormsProps = {
  assessmentId: string;
  canEdit: boolean;
};

export function SendForms({ assessmentId, canEdit }: SendFormsProps) {
  const translations = useTranslations("Assessments.detail.sender");
  const errorTranslations = useTranslations("Assessments.errors");
  const [password, setPassword] = useState("");
  const [sendState, sendFormAction] = useActionState(
    submitSendAssessment,
    undefined,
  );
  const [linkState, linkFormAction] = useActionState(
    submitGenerateLink,
    undefined,
  );
  const [customState, customFormAction] = useActionState(
    submitCustomEmail,
    undefined,
  );
  useActionFeedback(sendState);
  useActionFeedback(linkState);
  useActionFeedback(customState);
  const handleSendSubmit = usePreservedFormSubmit(sendFormAction);
  const handleLinkSubmit = usePreservedFormSubmit(linkFormAction);
  const handleCustomSubmit = usePreservedFormSubmit(customFormAction);
  const passwordTooLong =
    password.length > 0 && !isPasswordWithinMaxBytes(password);

  return (
    <>
      <FormField
        label={translations("password")}
        htmlFor="portalPassword"
        helpText={translations("passwordHint")}
        error={
          passwordTooLong ? errorTranslations("passwordTooLong") : undefined
        }
      >
        <Input
          id="portalPassword"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder={translations("passwordPlaceholder")}
          className="w-full max-w-72"
        />
      </FormField>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <form onSubmit={handleSendSubmit} className="flex items-center gap-2">
          <input type="hidden" name="assessmentId" value={assessmentId} />
          <input type="hidden" name="portalPassword" value={password} />
          <SubmitButton type="submit" size="sm" disabled={passwordTooLong}>
            {translations("sendToVendor")}
          </SubmitButton>
        </form>

        {canEdit ? (
          <form onSubmit={handleLinkSubmit} className="flex items-center gap-2">
            <input type="hidden" name="assessmentId" value={assessmentId} />
            <input type="hidden" name="portalPassword" value={password} />
            <SubmitButton
              type="submit"
              variant="outline"
              size="sm"
              disabled={passwordTooLong}
            >
              {translations("generateOnly")}
            </SubmitButton>
          </form>
        ) : null}

        <form onSubmit={handleCustomSubmit} className="flex items-center gap-2">
          <input type="hidden" name="assessmentId" value={assessmentId} />
          <input type="hidden" name="portalPassword" value={password} />
          <Input
            type="email"
            name="customEmail"
            aria-label={translations("customEmailPlaceholder")}
            placeholder={translations("customEmailPlaceholder")}
            className="h-9 w-48"
          />
          <SubmitButton
            type="submit"
            variant="outline"
            size="sm"
            disabled={passwordTooLong}
          >
            {translations("sendTo")}
          </SubmitButton>
        </form>
      </div>
    </>
  );
}
