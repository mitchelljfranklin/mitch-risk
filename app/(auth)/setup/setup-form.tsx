"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";

import { createInitialAdmin, type SetupState } from "./actions";

const initialState: SetupState = undefined;

export function SetupForm() {
  const translations = useTranslations("Auth.setup");
  const [state, formAction, isPending] = useActionState(
    createInitialAdmin,
    initialState,
  );

  return (
    <form action={formAction} className="grid gap-4">
      <FormField label={translations("fullName")} htmlFor="name">
        <Input id="name" name="name" autoComplete="name" required />
      </FormField>
      <FormField label={translations("email")} htmlFor="email">
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
        />
      </FormField>
      <FormField
        label={translations("password")}
        htmlFor="password"
        helpText={translations("passwordHint")}
      >
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={12}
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
