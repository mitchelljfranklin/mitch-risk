"use server";

import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { after } from "next/server";
import { getTranslations } from "next-intl/server";
import { getCurrentUser, signOut } from "@/lib/auth";
import { AUDIT_ACTIONS } from "@/lib/db/audit";
import { logAuditBestEffort } from "@/lib/audit-best-effort";
import {
  createPasswordResetToken,
  findUserByEmail,
  findValidResetToken,
  hasLocalPassword,
  markUserActive,
  resetPasswordUsingToken,
} from "@/lib/db/users";
import { buildResetPasswordUrl } from "@/lib/auth-token-fragment";
import { getClientIp } from "@/lib/client-ip";
import { sendEmail } from "@/lib/email/mailer";
import { env } from "@/lib/env";
import { rateLimit } from "@/lib/rate-limit";
import { forgotPasswordSchema, resetPasswordSchema } from "@/lib/schemas/auth";
import { getAssessmentSettings, getOrganizationSettings } from "@/lib/settings";
import { getField } from "@/lib/utils";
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
      ok: false,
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
      ok: false,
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
        const resetUrl = buildResetPasswordUrl(env.APP_URL, token);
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

export type ResetTokenValidation =
  | { status: "missing" }
  | { status: "rateLimited" }
  | { status: "expired" }
  | { status: "valid"; email: string };

const RESET_TOKEN_VALIDATION_PER_MINUTE = 30;
const RESET_TOKEN_VALIDATION_PER_TOKEN_PER_MINUTE = 10;
const RESET_PASSWORD_SUBMISSION_PER_MINUTE = 10;
const RESET_PASSWORD_SUBMISSION_PER_TOKEN_PER_MINUTE = 5;

function resetTokenRateLimitKey(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function validateResetPasswordTokenAction(
  rawToken: unknown,
): Promise<ResetTokenValidation> {
  const token = typeof rawToken === "string" ? rawToken.trim() : "";
  if (!token) {
    return { status: "missing" };
  }
  const requestHeaders = await headers();
  const clientIp = getClientIp(requestHeaders);
  if (
    !rateLimit(
      "resetTokenValidationIp",
      clientIp,
      RESET_TOKEN_VALIDATION_PER_MINUTE,
    ) ||
    !rateLimit(
      "resetTokenValidationToken",
      resetTokenRateLimitKey(token),
      RESET_TOKEN_VALIDATION_PER_TOKEN_PER_MINUTE,
    )
  ) {
    return { status: "rateLimited" };
  }
  const user = await findValidResetToken(token);
  if (!user) {
    return { status: "expired" };
  }
  return { status: "valid", email: user.email };
}

export async function resetPasswordAction(
  previousState: ResetPasswordState,
  formData: FormData,
): Promise<ResetPasswordState> {
  const translations = await getTranslations("Auth.reset");
  const token = getField(formData, "token");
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

  const requestHeaders = await headers();
  const clientIp = getClientIp(requestHeaders);
  if (
    !rateLimit(
      "resetPasswordSubmissionIp",
      clientIp,
      RESET_PASSWORD_SUBMISSION_PER_MINUTE,
    ) ||
    !rateLimit(
      "resetPasswordSubmissionToken",
      resetTokenRateLimitKey(token),
      RESET_PASSWORD_SUBMISSION_PER_TOKEN_PER_MINUTE,
    )
  ) {
    const forgotTranslations = await getTranslations("Auth.forgot");
    return {
      ok: false,
      message: forgotTranslations("rateLimited"),
    };
  }

  const resetUserId = await resetPasswordUsingToken(
    token,
    parsed.data.password,
  );
  if (!resetUserId) {
    return { ok: false, message: translations("expiredToken") };
  }

  await logAuditBestEffort(
    resetUserId,
    AUDIT_ACTIONS.RESET_PASSWORD,
    "User",
    resetUserId,
    { via: "reset_link" },
  );

  redirect("/login?reset=1");
}
