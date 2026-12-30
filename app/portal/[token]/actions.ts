"use server";

import bcrypt from "bcryptjs";
import { cookies, headers } from "next/headers";
import { getTranslations } from "next-intl/server";

import {
  portalAuthCookieName,
  portalGateCookieValue,
  shouldUseSecurePortalCookie,
} from "@/lib/portal-access";
import { getClientIp } from "@/lib/client-ip";
import { getAssessmentByToken, isTokenExpired } from "@/lib/db/assessments";
import { env } from "@/lib/env";
import { rateLimit } from "@/lib/rate-limit";
import { isPasswordWithinMaxBytes } from "@/lib/schemas/auth";
import { getAssessmentSettings } from "@/lib/settings";

export async function validatePortalPassword(
  token: string,
  password: string,
): Promise<{ ok: boolean; message?: string }> {
  const translations = await getTranslations("Portal.password");
  const portalTranslations = await getTranslations("Portal");
  const { portalPasswordAttemptsPerMin } = await getAssessmentSettings();
  const requestHeaders = await headers();
  const clientIp = getClientIp(requestHeaders);
  if (
    !rateLimit("portal-password-client", clientIp, portalPasswordAttemptsPerMin)
  ) {
    return { ok: false, message: translations("tooMany") };
  }

  const assessment = await getAssessmentByToken(token);
  if (!assessment) {
    return { ok: false, message: translations("notSet") };
  }
  if (isTokenExpired(assessment.tokenExpiresAt)) {
    return { ok: false, message: portalTranslations("linkExpiredTitle") };
  }
  if (!assessment.portalPasswordHash) {
    return { ok: false, message: translations("notSet") };
  }

  if (
    !rateLimit(
      "portal-password-client-assessment",
      `${assessment.id}:${clientIp}`,
      portalPasswordAttemptsPerMin,
    )
  ) {
    return { ok: false, message: translations("tooMany") };
  }
  const assessmentRateLimit = Math.min(
    portalPasswordAttemptsPerMin * 10,
    Number.MAX_SAFE_INTEGER,
  );
  if (
    !rateLimit("portal-password-assessment", assessment.id, assessmentRateLimit)
  ) {
    return { ok: false, message: translations("tooMany") };
  }
  if (!isPasswordWithinMaxBytes(password)) {
    return { ok: false, message: translations("incorrect") };
  }

  const valid = await bcrypt.compare(password, assessment.portalPasswordHash);
  if (!valid) {
    return { ok: false, message: translations("incorrect") };
  }

  // The cookie must not simply echo the token — the token is public (it is
  // the URL), so echoing it would let anyone bypass this gate with a
  // hand-set cookie. Store a keyed HMAC bound to the current password hash:
  // only this server can mint it, and changing the password invalidates it.
  const cookieStore = await cookies();
  const FALLBACK_MAX_AGE = 60 * 60 * 24; // 24 hours
  const remainingSeconds = assessment.tokenExpiresAt
    ? Math.floor((assessment.tokenExpiresAt.getTime() - Date.now()) / 1000)
    : FALLBACK_MAX_AGE;
  // Never let the auth cookie outlive the token; cap at the 24h fallback.
  const maxAge = Math.max(0, Math.min(remainingSeconds, FALLBACK_MAX_AGE));
  cookieStore.set(
    portalAuthCookieName(token),
    portalGateCookieValue(token, assessment.portalPasswordHash),
    {
      httpOnly: true,
      secure: shouldUseSecurePortalCookie(
        requestHeaders.get("origin"),
        env.APP_URL,
      ),
      sameSite: "lax",
      path: "/",
      expires: assessment.tokenExpiresAt ?? undefined,
      maxAge,
    },
  );

  return { ok: true };
}
