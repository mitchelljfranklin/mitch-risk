"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Link } from "@/components/ui/link";
import {
  type ResetPasswordState,
  resetPasswordAction,
} from "@/lib/actions/auth";

const initialState: ResetPasswordState = undefined;

export function ResetPasswordForm({ token }: { token: string }) {
  const translations = useTranslations("Auth.reset");
  const [state, formAction, isPending] = useActionState(
    resetPasswordAction,
    initialState,
  );

  return (
    <form action={formAction} className="grid gap-4">
      <input type="hidden" name="token" value={token} />
      <FormField label={translations("newPassword")} htmlFor="password">
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={12}
          required
        />
      </FormField>
      <FormField
        label={translations("confirmPassword")}
        htmlFor="confirmPassword"
      >
        <Input
          id="confirmPassword"
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          minLength={12}
          required
        />
      </FormField>
      {state?.ok ? (
        <p className="text-success-text text-sm" role="alert">
          {state.message}
        </p>
      ) : null}
      {!state?.ok && state?.message ? (
        <p className="text-destructive text-sm" role="alert">
          {state.message}
        </p>
      ) : null}
      {!state?.ok ? (
        <>
          <Button type="submit" disabled={isPending}>
            {isPending ? translations("submitting") : translations("submit")}
          </Button>
          <Link
            href="/login"
            variant="muted"
            className="text-center text-xs hover:underline"
          >
            {translations("back")}
          </Link>
        </>
      ) : null}
    </form>
  );
}
