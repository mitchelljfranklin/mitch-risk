import { decryptAccessToken, isTokenExpired } from "@/lib/tokens";
import {
  emailRetryRequiresPortalToken,
  type EmailRetryTarget,
} from "@/lib/email/retry-policy";

export type EmailRetryAssessment = {
  accessToken: string | null;
  tokenHash: string | null;
  tokenExpiresAt: Date | null;
};

export type EmailRetryTargetResolution = {
  target: EmailRetryTarget;
  portalToken: string | null;
};

export function resolveEmailRetryTarget(
  type: string,
  assessment: EmailRetryAssessment | null,
  nowMs: number = Date.now(),
): EmailRetryTargetResolution {
  if (!assessment) {
    return {
      target: { hasAssessment: false, hasUsablePortalToken: false },
      portalToken: null,
    };
  }
  const portalToken = decryptAccessToken(assessment.accessToken);
  const hasUsablePortalToken =
    emailRetryRequiresPortalToken(type) &&
    Boolean(
      portalToken &&
      assessment.tokenHash &&
      !isTokenExpired(assessment.tokenExpiresAt, nowMs),
    );
  return {
    target: { hasAssessment: true, hasUsablePortalToken },
    portalToken,
  };
}
