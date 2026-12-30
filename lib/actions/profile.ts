"use server";

import bcrypt from "bcryptjs";
import { getTranslations } from "next-intl/server";

import { getCurrentUser, requirePermission, signOut } from "@/lib/auth";
import { PERMISSIONS } from "@/lib/permissions";
import {
  findUserByEmail,
  getUserPasswordHash,
  hasLocalPassword,
  updateUserDisplayName,
  updateUserProfileDetails,
} from "@/lib/db/users";
import { AUDIT_ACTIONS } from "@/lib/db/audit";
import { logAuditBestEffort } from "@/lib/audit-best-effort";
import { auditChangesMeta, auditChangeValues } from "@/lib/audit-changes";
import { isPrismaUniqueConstraintError } from "@/lib/prisma-errors";
import { rateLimit } from "@/lib/rate-limit";
import { profileNameSchema, profileUpdateSchema } from "@/lib/schemas/auth";
import { getAssessmentSettings } from "@/lib/settings";

export type ProfileState =
  { ok: boolean; message: string; field?: string } | undefined;

export async function updateProfileAction(
  previousState: ProfileState,
  formData: FormData,
): Promise<ProfileState> {
  await requirePermission(PERMISSIONS.PROFILE_VIEW);
  const translations = await getTranslations("Profile");
  const user = await getCurrentUser();
  if (!user) {
    return { ok: false, message: translations("errors.notAuthenticated") };
  }

  const passwordHash = await getUserPasswordHash(user.id);
  if (passwordHash === undefined) {
    return { ok: false, message: translations("errors.accountNotFound") };
  }
  const existing = { passwordHash };

  // SSO-only accounts have no local password; their credentials (and email) are
  // managed by the identity provider. Allow updating the display name only.
  if (!hasLocalPassword(existing.passwordHash)) {
    const parsedName = profileNameSchema.safeParse({
      name: formData.get("name"),
    });
    if (!parsedName.success) {
      const nameIssue = parsedName.error.issues[0];
      return {
        ok: false,
        message:
          nameIssue?.path[0] === "name"
            ? translations(
                nameIssue.code === "too_big"
                  ? "errors.nameTooLong"
                  : "errors.nameRequired",
              )
            : translations("errors.invalidInput"),
        field: nameIssue?.path[0] === "name" ? "name" : undefined,
      };
    }

    if (parsedName.data.name !== user.name) {
      if (!(await updateUserDisplayName(user.id, parsedName.data.name))) {
        return { ok: false, message: translations("errors.accountNotFound") };
      }
      await logAuditBestEffort(
        user.id,
        AUDIT_ACTIONS.UPDATE_PROFILE,
        "User",
        user.id,
        {
          changes: ["name"],
          values: {
            name: { from: user.name ?? null, to: parsedName.data.name },
          },
        },
        parsedName.data.name || user.email || undefined,
      );
    }

    // Result feeds useActionState; the client refreshes (useActionFeedback)
    // rather than revalidating the current route, which drops the toast in prod.
    return { ok: true, message: translations("errors.success") };
  }

  const parsed = profileUpdateSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    currentPassword: formData.get("currentPassword"),
    newPassword: formData.get("newPassword"),
    confirmNewPassword: formData.get("confirmNewPassword"),
  });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    let messageKey = "errors.invalidInput";
    let field: string | undefined;
    if (issue?.path[0] === "name") {
      messageKey =
        issue.code === "too_big" ? "errors.nameTooLong" : "errors.nameRequired";
      field = "name";
    } else if (issue?.path[0] === "email") {
      messageKey = "errors.emailInvalid";
      field = "email";
    } else if (issue?.path[0] === "currentPassword") {
      messageKey =
        issue.message === "passwordTooLong"
          ? "errors.invalidInput"
          : "errors.currentPasswordRequired";
      field = "currentPassword";
    } else if (issue?.path[0] === "newPassword") {
      messageKey =
        issue.message === "passwordTooLong"
          ? "errors.invalidInput"
          : "errors.passwordTooShort";
      field = "newPassword";
    } else if (issue?.path[0] === "confirmNewPassword") {
      messageKey = "errors.passwordMismatch";
      field = "confirmNewPassword";
    }
    return { ok: false, message: translations(messageKey), field };
  }

  const { name, email, currentPassword, newPassword } = parsed.data;

  const { loginRateLimitPerMin } = await getAssessmentSettings();
  if (!rateLimit("profile-password", user.id, loginRateLimitPerMin)) {
    return {
      ok: false,
      message: translations("errors.tooManyAttempts"),
      field: "currentPassword",
    };
  }

  // Verify current password.
  if (!(await bcrypt.compare(currentPassword, existing.passwordHash))) {
    return {
      ok: false,
      message: translations("errors.currentPasswordIncorrect"),
      field: "currentPassword",
    };
  }

  const updates: Record<string, unknown> = {};
  if (name !== user.name) updates.name = name;
  if (email.toLowerCase() !== user.email?.toLowerCase()) {
    const duplicate = await findUserByEmail(email);
    if (duplicate && duplicate.id !== user.id) {
      return {
        ok: false,
        message: translations("errors.emailTaken"),
        field: "email",
      };
    }
    updates.email = email.toLowerCase();
  }

  let updated = false;
  try {
    updated = await updateUserProfileDetails({
      userId: user.id,
      ...(updates.name !== undefined ? { name: String(updates.name) } : {}),
      ...(updates.email !== undefined ? { email: String(updates.email) } : {}),
      ...(newPassword && newPassword.length > 0 ? { newPassword } : {}),
    });
  } catch (error: unknown) {
    if (updates.email !== undefined && isPrismaUniqueConstraintError(error)) {
      return {
        ok: false,
        message: translations("errors.emailTaken"),
        field: "email",
      };
    }
    throw error;
  }
  if (!updated) {
    return { ok: false, message: translations("errors.accountNotFound") };
  }

  const changes: string[] = [];
  if (name !== user.name) changes.push("name");
  if (email.toLowerCase() !== user.email?.toLowerCase()) changes.push("email");
  if (newPassword && newPassword.length > 0) changes.push("password");
  const meta = auditChangesMeta(
    changes,
    auditChangeValues(
      { name: user.name ?? null, email: user.email ?? null },
      { name, email },
      changes,
    ),
  );
  if (meta) {
    await logAuditBestEffort(
      user.id,
      AUDIT_ACTIONS.UPDATE_PROFILE,
      "User",
      user.id,
      meta,
      name || user.email || undefined,
    );
  }

  // If the email or password changed, sign out so the new identity takes effect.
  if (updates.email || (newPassword && newPassword.length > 0)) {
    await signOut({ redirectTo: "/login?updated=1" });
  }

  // See above: the client refreshes rather than revalidating the current route.
  return { ok: true, message: translations("errors.success") };
}
