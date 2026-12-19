"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Save } from "lucide-react";

import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { SectionCard } from "@/components/section-card";
import { type ProfileState, updateProfileAction } from "@/lib/actions/profile";
import { useActionFeedback } from "@/hooks/use-action-feedback";

const initialState: ProfileState = undefined;

type ProfileFormProps = {
  name: string;
  email: string;
  hasLocalPassword: boolean;
  isSsoUser: boolean;
};

export function ProfileForm({
  name,
  email,
  hasLocalPassword,
  isSsoUser,
}: ProfileFormProps) {
  const translations = useTranslations("Profile");
  const [state, formAction, isPending] = useActionState(
    updateProfileAction,
    initialState,
  );
  useActionFeedback(state);

  function fieldError(field: string): string | undefined {
    if (!state || state.ok || state.field !== field) {
      return undefined;
    }
    return state.message;
  }

  const generalError =
    state?.message && !state.ok && !state.field ? state.message : undefined;

  return (
    <form action={formAction} className="flex flex-col gap-6">
      <SectionCard
        title={translations("accountDetails")}
        description={
          isSsoUser
            ? translations("ssoDescription")
            : translations("localDescription")
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            label={translations("name")}
            htmlFor="name"
            error={fieldError("name")}
          >
            <Input
              id="name"
              name="name"
              defaultValue={name}
              dir="auto"
              required
            />
          </FormField>
          <FormField
            label={translations("email")}
            htmlFor="email"
            error={fieldError("email")}
          >
            <Input
              id="email"
              name="email"
              type="email"
              defaultValue={email}
              dir="auto"
              required={hasLocalPassword}
              readOnly={!hasLocalPassword}
              aria-readonly={!hasLocalPassword}
              className={
                !hasLocalPassword ? "text-muted-foreground" : undefined
              }
            />
          </FormField>
        </div>
      </SectionCard>

      {hasLocalPassword ? (
        <SectionCard
          title={translations("passwordTitle")}
          description={translations("passwordDescription")}
        >
          <div className="grid gap-4">
            <FormField
              label={translations("currentPassword")}
              htmlFor="currentPassword"
              error={fieldError("currentPassword")}
            >
              <Input
                id="currentPassword"
                name="currentPassword"
                type="password"
                autoComplete="current-password"
                required
              />
            </FormField>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                label={
                  <>
                    {translations("newPassword")}{" "}
                    <span className="text-muted-foreground font-normal">
                      {translations("optional")}
                    </span>
                  </>
                }
                htmlFor="newPassword"
                error={fieldError("newPassword")}
              >
                <Input
                  id="newPassword"
                  name="newPassword"
                  type="password"
                  autoComplete="new-password"
                  minLength={12}
                />
              </FormField>
              <FormField
                label={translations("confirmNewPassword")}
                htmlFor="confirmNewPassword"
                error={fieldError("confirmNewPassword")}
              >
                <Input
                  id="confirmNewPassword"
                  name="confirmNewPassword"
                  type="password"
                  autoComplete="new-password"
                  minLength={12}
                />
              </FormField>
            </div>
          </div>
        </SectionCard>
      ) : (
        <p className="text-muted-foreground text-sm">
          {translations("ssoPasswordNote")}
        </p>
      )}

      {generalError ? (
        <p className="text-destructive text-sm" role="alert">
          {generalError}
        </p>
      ) : null}

      <div className="flex items-center gap-3">
        <Button type="submit" disabled={isPending}>
          <Save aria-hidden="true" className="size-4" />
          {isPending ? translations("saving") : translations("saveChanges")}
        </Button>
      </div>
    </form>
  );
}
