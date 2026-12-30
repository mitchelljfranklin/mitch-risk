"use client";

import { useActionState, useRef } from "react";
import { useTranslations } from "next-intl";
import { Save } from "lucide-react";

import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";

import {
  saveEmailSettings,
  sendSmtpTestAction,
  type SettingsActionState,
} from "./actions";
import { useActionFeedback } from "@/hooks/use-action-feedback";
import { usePreservedFormSubmit } from "@/hooks/use-preserved-form-submit";

type EmailFormProps = {
  smtpHost: string;
  smtpPort: number;
  smtpUser: string;
  fromAddress: string;
  fromName: string;
  smtpPasswordConfigured: boolean;
};

const initialState: SettingsActionState = undefined;

export function EmailForm({
  smtpHost,
  smtpPort,
  smtpUser,
  fromAddress,
  fromName,
  smtpPasswordConfigured,
}: EmailFormProps) {
  const translations = useTranslations("Admin.email.form");
  const passwordInputRef = useRef<HTMLInputElement>(null);
  const [state, formAction, isPending] = useActionState(
    async (
      previousState: Parameters<typeof saveEmailSettings>[0],
      formData: FormData,
    ) => {
      const result = await saveEmailSettings(previousState, formData);
      if (result?.ok && passwordInputRef.current) {
        passwordInputRef.current.value = "";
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
    <form onSubmit={handleSubmit} className="grid max-w-md gap-4">
      <FormField
        label={translations("host")}
        htmlFor="smtp-host"
        error={fieldError("smtpHost")}
      >
        <Input id="smtp-host" name="smtpHost" defaultValue={smtpHost} />
      </FormField>
      <FormField
        label={translations("port")}
        htmlFor="smtp-port"
        error={fieldError("smtpPort")}
      >
        <Input
          id="smtp-port"
          name="smtpPort"
          type="number"
          min={1}
          max={65535}
          defaultValue={smtpPort}
        />
      </FormField>
      <FormField
        label={translations("username")}
        htmlFor="smtp-user"
        error={fieldError("smtpUser")}
      >
        <Input id="smtp-user" name="smtpUser" defaultValue={smtpUser} />
      </FormField>
      <FormField
        label={translations("password")}
        htmlFor="smtp-password"
        helpText={translations("passwordHint")}
        error={fieldError("smtpPassword")}
      >
        <Input
          ref={passwordInputRef}
          id="smtp-password"
          name="smtpPassword"
          type="password"
          autoComplete="off"
          placeholder={
            smtpPasswordConfigured
              ? translations("passwordKeep")
              : translations("passwordEnter")
          }
        />
      </FormField>
      <FormField
        label={translations("fromAddress")}
        htmlFor="from-address"
        error={fieldError("fromAddress")}
      >
        <Input
          id="from-address"
          name="fromAddress"
          type="email"
          defaultValue={fromAddress}
        />
      </FormField>
      <FormField
        label={translations("fromName")}
        htmlFor="from-name"
        error={fieldError("fromName")}
      >
        <Input id="from-name" name="fromName" defaultValue={fromName} />
      </FormField>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={isPending} size="sm">
          <Save aria-hidden="true" className="size-4" />
          {isPending ? translations("saving") : translations("save")}
        </Button>
      </div>
    </form>
  );
}

export function SmtpTestForm({
  currentUserEmail,
}: {
  currentUserEmail: string;
}) {
  const translations = useTranslations("Admin.email.test");
  const [testState, testAction, isTesting] = useActionState(
    sendSmtpTestAction,
    initialState,
  );
  const handleTestSubmit = usePreservedFormSubmit(testAction);
  useActionFeedback(testState);
  const error =
    testState && !testState.ok && testState.field === "recipient"
      ? testState.message
      : undefined;

  return (
    <form onSubmit={handleTestSubmit} className="grid max-w-md gap-2">
      <FormField
        label={translations("label")}
        htmlFor="test-recipient"
        helpText={translations("hint")}
        error={error}
      >
        {(controlProps) => (
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Input
              {...controlProps}
              name="recipient"
              type="email"
              defaultValue={currentUserEmail}
              placeholder={translations("placeholder")}
            />
            <Button
              type="submit"
              variant="secondary"
              size="sm"
              disabled={isTesting}
              className="sm:w-auto"
            >
              {isTesting ? translations("sending") : translations("send")}
            </Button>
          </div>
        )}
      </FormField>
    </form>
  );
}
