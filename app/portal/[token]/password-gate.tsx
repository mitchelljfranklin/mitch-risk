"use client";

import { useActionState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { SectionCard } from "@/components/section-card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { validatePortalPassword } from "./actions";

type PasswordGateProps = {
  token: string;
};

export function PasswordGate({ token }: PasswordGateProps) {
  const translations = useTranslations("Portal.password");
  const router = useRouter();
  const [state, formAction, isPending] = useActionState(
    async (
      previousState: { ok: boolean; message?: string } | undefined,
      formData: FormData,
    ) => {
      const password = (formData.get("password") as string) || "";
      const result = await validatePortalPassword(token, password);
      if (result.ok) {
        router.refresh();
      }
      return result;
    },
    undefined,
  );

  return (
    <form action={formAction} className="flex flex-col items-center gap-4">
      <SectionCard className="w-full max-w-sm">
        <div className="flex flex-col items-center gap-4">
          <h1 className="text-2xl font-semibold tracking-tight">
            {translations("title")}
          </h1>
          <p className="text-muted-foreground text-center text-sm">
            {translations("description")}
          </p>
          <div className="flex w-64 flex-col gap-2">
            <Label htmlFor="portal-password" className="sr-only">
              {translations("label")}
            </Label>
            <Input
              id="portal-password"
              name="password"
              type="password"
              placeholder={translations("placeholder")}
              autoFocus
              required
            />
          </div>
          {state?.message ? (
            <p className="text-destructive text-sm" role="alert">
              {state.message}
            </p>
          ) : null}
          <Button type="submit" disabled={isPending}>
            {isPending ? translations("verifying") : translations("continue")}
          </Button>
        </div>
      </SectionCard>
    </form>
  );
}
