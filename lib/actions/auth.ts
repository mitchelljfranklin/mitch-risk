"use server";

import bcrypt from "bcryptjs";
import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";
import { signOut } from "@/lib/auth";
import {
  createPasswordResetToken,
  consumeResetToken,
  findUserByEmail,
  hasLocalPassword,
  resetUserPassword,
} from "@/lib/db/users";
import { getClientIp } from "@/lib/client-ip";
import { sendEmail } from "@/lib/email/mailer";
import { env } from "@/lib/env";
import { rateLimit } from "@/lib/rate-limit";
import { forgotPasswordSchema, resetPasswordSchema } from "@/lib/schemas/auth";
import { getAssessmentSettings, getOrganizationSettings } from "@/lib/settings";
import { generateAccessToken } from "@/lib/tokens";
import { redirect } from "next/navigation";

export async function signOutAction() {
  await signOut({ redirectTo: "/login" });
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
  if (
    !rateLimit(
      "resetPassword",
      `${email.toLowerCase()}:${clientIp}`,
      passwordResetPerMin,
    )
  ) {
    return {
      ok: true,
      message: translations("rateLimited"),
    };
  }

  const user = await findUserByEmail(email);
  if (!user || !hasLocalPassword(user.passwordHash)) {
    await bcrypt.hash(generateAccessToken(), 12);
    // Silent — don't leak account existence or whether it is SSO-managed.
    // SSO-only accounts have no local password to reset; that is the IdP's role.
    return {
      ok: true,
      message: translations("sent"),
    };
  }

  const token = await createPasswordResetToken(user.id);
  const organization = await getOrganizationSettings();
  const resetUrl = `${env.APP_URL}/reset-password?token=${token}`;

  await sendEmail(email, "reset", {
    appName: organization.name,
    resetUrl,
    expiresIn: "1 hour",
  });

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
