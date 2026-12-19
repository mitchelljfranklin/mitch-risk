"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Link } from "@/components/ui/link";
import {
  type ForgotPasswordState,
  sendResetEmailAction,
} from "@/lib/actions/auth";

const initialState: ForgotPasswordState = undefined;

export function ForgotPasswordForm() {
  const translations = useTranslations("Auth.forgot");
  const [state, formAction, isPending] = useActionState(
    sendResetEmailAction,
    initialState,
  );

  return (
    <form action={formAction} className="grid gap-4">
      {state?.ok ? (
        <p className="text-success-text text-sm">{state.message}</p>
      ) : (
        <>
          <FormField label={translations("email")} htmlFor="email">
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              required
            />
          </FormField>
          {state?.message ? (
            <p className="text-destructive text-sm" role="alert">
              {state.message}
            </p>
          ) : null}
          <Button type="submit" disabled={isPending}>
            {isPending ? translations("submitting") : translations("submit")}
          </Button>
        </>
      )}
      <Link
        href="/login"
        variant="muted"
        className="text-center text-xs hover:underline"
      >
        {translations("back")}
      </Link>
    </form>
  );
}
