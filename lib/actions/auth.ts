"use server";

import { headers } from "next/headers";
import { after } from "next/server";
import { getTranslations } from "next-intl/server";
import { getCurrentUser, signOut } from "@/lib/auth";
import {
  createPasswordResetToken,
  consumeResetToken,
  findUserByEmail,
  hasLocalPassword,
  markUserActive,
  resetUserPassword,
} from "@/lib/db/users";
import { getClientIp } from "@/lib/client-ip";
import { sendEmail } from "@/lib/email/mailer";
import { env } from "@/lib/env";
import { rateLimit } from "@/lib/rate-limit";
import { forgotPasswordSchema, resetPasswordSchema } from "@/lib/schemas/auth";
import { getAssessmentSettings, getOrganizationSettings } from "@/lib/settings";
import { redirect } from "next/navigation";

export async function signOutAction() {
  await signOut({ redirectTo: "/login" });
}

export async function refreshSessionActivityAction(): Promise<boolean> {
  const user = await getCurrentUser();
  if (!user) {
    return false;
  }
  await markUserActive(user.id);
  return true;
}

export type ForgotPasswordState = { ok: boolean; message: string } | undefined;

export async function sendResetEmailAction(
  previousState: ForgotPasswordState,
  formData: FormData,
): Promise<ForgotPasswordState> {
  const translations = await getTranslations("Auth.forgot");
  const parsed = forgotPasswordSchema.safeParse({
    email: formData.get("email"),
  });
  if (!parsed.success) {
    return {
      ok: false,
      message: translations("invalidEmail"),
    };
  }

  const { email } = parsed.data;

  const requestHeaders = await headers();
  const clientIp = getClientIp(requestHeaders);
  if (!rateLimit("resetPasswordIp", clientIp, 10)) {
    return {
      ok: true,
      message: translations("rateLimited"),
    };
  }

  const { passwordResetPerMin } = await getAssessmentSettings();
  const normalizedEmail = email.toLowerCase();
  if (
    !rateLimit(
      "resetPassword",
      `${normalizedEmail}:${clientIp}`,
      passwordResetPerMin,
    ) ||
    !rateLimit("resetPasswordTarget", normalizedEmail, passwordResetPerMin)
  ) {
    return {
      ok: true,
      message: translations("rateLimited"),
    };
  }

  const user = await findUserByEmail(email);
  if (user && hasLocalPassword(user.passwordHash)) {
    const userId = user.id;
    after(async () => {
      try {
        const token = await createPasswordResetToken(userId);
        const organization = await getOrganizationSettings();
        const resetUrl = `${env.APP_URL}/reset-password?token=${token}`;
        await sendEmail(email, "reset", {
          appName: organization.name,
          resetUrl,
          expiresIn: "1 hour",
        });
      } catch (error: unknown) {
        console.error(
          "Failed to issue password reset email:",
          error instanceof Error ? error.message : String(error),
        );
      }
    });
  }

  return {
    ok: true,
    message: translations("sent"),
  };
}

export type ResetPasswordState = { ok: boolean; message: string } | undefined;

export async function resetPasswordAction(
  previousState: ResetPasswordState,
  formData: FormData,
): Promise<ResetPasswordState> {
  const translations = await getTranslations("Auth.reset");
  const token = formData.get("token") as string;
  if (!token) {
    return { ok: false, message: translations("invalidLink") };
  }

  const parsed = resetPasswordSchema.safeParse({
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  });
  if (!parsed.success) {
    return {
      ok: false,
      message: translations("invalidPassword"),
    };
  }

  const userId = await consumeResetToken(token);
  if (!userId) {
    return { ok: false, message: translations("expiredToken") };
  }

  await resetUserPassword(userId, parsed.data.password);
  redirect("/login?reset=1");
}
