"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";

import { authenticate, type LoginState } from "./actions";

const initialState: LoginState = undefined;

type LoginFormProps = {
  breakGlassToken?: string;
};

export function LoginForm({ breakGlassToken }: LoginFormProps) {
  const translations = useTranslations("Auth.login");
  const [state, formAction, isPending] = useActionState(
    authenticate,
    initialState,
  );

  return (
    <form action={formAction} className="grid gap-4">
      {breakGlassToken ? (
        <input type="hidden" name="breakGlassToken" value={breakGlassToken} />
      ) : null}
      <FormField label={translations("email")} htmlFor="email">
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
        />
      </FormField>
      <FormField label={translations("password")} htmlFor="password">
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
        />
      </FormField>
      {state?.error ? (
        <p className="text-destructive text-sm" role="alert">
          {state.error}
        </p>
      ) : null}
      <Button type="submit" disabled={isPending}>
        {isPending ? translations("submitting") : translations("submit")}
      </Button>
    </form>
  );
}
