"use client";

import { useActionState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { SectionCard } from "@/components/section-card";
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
          <div className="w-64 max-w-full">
            <FormField
              label={translations("label")}
              htmlFor="portal-password"
              error={state?.message}
            >
              <Input
                id="portal-password"
                name="password"
                type="password"
                placeholder={translations("placeholder")}
                autoFocus
                required
              />
            </FormField>
          </div>
          <Button type="submit" disabled={isPending}>
            {isPending ? translations("verifying") : translations("continue")}
          </Button>
        </div>
      </SectionCard>
    </form>
  );
}
