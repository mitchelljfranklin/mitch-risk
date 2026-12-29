import { cookies } from "next/headers";

import { hashWithSecret } from "@/lib/crypto";
import { getAssessmentForToken, isTokenExpired } from "@/lib/db/assessments";
import { timingSafeEqualString } from "@/lib/timing-safe";

export const PORTAL_AUTH_COOKIE_PREFIX = "portal-auth";

export function portalAuthCookieName(token: string): string {
  return `${PORTAL_AUTH_COOKIE_PREFIX}-${hashWithSecret(token).slice(0, 16)}`;
}

export function shouldUseSecurePortalCookie(
  originHeader: string | null | undefined,
  appUrl: string,
): boolean {
  if (originHeader) {
    try {
      const originUrl = new URL(originHeader);
      if (originUrl.protocol === "https:") return true;
      if (originUrl.protocol === "http:") return false;
    } catch {
      // Fall back to APP_URL below when the header is malformed.
    }
  }
  return appUrl.startsWith("https://");
}

type PortalAssessment = NonNullable<
  Awaited<ReturnType<typeof getAssessmentForToken>>
>;

export type PortalAccess =
  | { ok: true; assessment: PortalAssessment }
  | { ok: false; reason: "invalid" | "expired" | "password" };

export function portalGateCookieValue(
  token: string,
  passwordHash: string | null,
): string {
  return hashWithSecret(passwordHash ? `${token}:${passwordHash}` : token);
}

export function isPortalGateSatisfied(
  token: string,
  passwordHash: string | null,
  cookieValue: string | undefined,
): boolean {
  if (!passwordHash) {
    return true;
  }
  if (!cookieValue) {
    return false;
  }
  return timingSafeEqualString(
    cookieValue,
    portalGateCookieValue(token, passwordHash),
  );
}

export async function getPortalAccessFromCookie(
  token: string,
  cookieValue: string | undefined,
): Promise<PortalAccess> {
  const assessment = await getAssessmentForToken(token);
  if (!assessment) {
    return { ok: false, reason: "invalid" };
  }
  if (isTokenExpired(assessment.tokenExpiresAt)) {
    return { ok: false, reason: "expired" };
  }
  if (
    !isPortalGateSatisfied(token, assessment.portalPasswordHash, cookieValue)
  ) {
    return { ok: false, reason: "password" };
  }
  return { ok: true, assessment };
}

export async function authorizePortalAccess(
  token: string,
): Promise<PortalAccess> {
  const cookieStore = await cookies();
  return getPortalAccessFromCookie(
    token,
    cookieStore.get(portalAuthCookieName(token))?.value,
  );
}
