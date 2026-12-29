"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";

import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/submit-button";
import {
  generateLinkAction,
  sendAssessmentAction,
  sendToCustomEmailAction,
} from "@/lib/actions/assessments";

type SendFormsProps = {
  assessmentId: string;
  canEdit: boolean;
};

export function SendForms({ assessmentId, canEdit }: SendFormsProps) {
  const translations = useTranslations("Assessments.detail.sender");
  const [password, setPassword] = useState("");

  return (
    <>
      <FormField
        label={translations("password")}
        htmlFor="portalPassword"
        helpText={translations("passwordHint")}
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
        <form action={sendAssessmentAction} className="flex items-center gap-2">
          <input type="hidden" name="assessmentId" value={assessmentId} />
          <input type="hidden" name="portalPassword" value={password} />
          <SubmitButton type="submit" size="sm">
            {translations("sendToVendor")}
          </SubmitButton>
        </form>

        {canEdit ? (
          <form action={generateLinkAction} className="flex items-center gap-2">
            <input type="hidden" name="assessmentId" value={assessmentId} />
            <input type="hidden" name="portalPassword" value={password} />
            <SubmitButton type="submit" variant="outline" size="sm">
              {translations("generateOnly")}
            </SubmitButton>
          </form>
        ) : null}

        <form
          action={sendToCustomEmailAction}
          className="flex items-center gap-2"
        >
          <input type="hidden" name="assessmentId" value={assessmentId} />
          <input type="hidden" name="portalPassword" value={password} />
          <Input
            type="email"
            name="customEmail"
            aria-label={translations("customEmailPlaceholder")}
            placeholder={translations("customEmailPlaceholder")}
            className="h-9 w-48"
          />
          <SubmitButton type="submit" variant="outline" size="sm">
            {translations("sendTo")}
          </SubmitButton>
        </form>
      </div>
    </>
  );
}
