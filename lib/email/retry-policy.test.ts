import { describe, expect, it } from "vitest";

import {
  NOTIFICATION_RETRY_CLAIM_STALE_MS,
  canRetryEmailLog,
  emailRetryRequiresPortalToken,
  isEmailRetryable,
  isEmailRetryTargetEligible,
  isNotificationRetryClaimStale,
} from "@/lib/email/retry-policy";

const NOW = new Date("2026-06-15T12:00:00.000Z").getTime();
const ELIGIBLE_TARGET = {
  hasAssessment: true,
  hasUsablePortalToken: true,
};
const MISSING_ASSESSMENT_TARGET = {
  hasAssessment: false,
  hasUsablePortalToken: false,
};
const UNUSABLE_TOKEN_TARGET = {
  hasAssessment: true,
  hasUsablePortalToken: false,
};

describe("email retry policy", () => {
  it("keeps the retryable type classification", () => {
    expect(isEmailRetryable("INVITE")).toBe(true);
    expect(isEmailRetryable("CLARIFICATION")).toBe(true);
    expect(isEmailRetryable("EXPIRY")).toBe(false);
    expect(isEmailRetryable("BOARD_PACK")).toBe(false);
  });

  it("identifies which retry types require a usable portal token", () => {
    expect(emailRetryRequiresPortalToken("INVITE")).toBe(true);
    expect(emailRetryRequiresPortalToken("REMINDER")).toBe(true);
    expect(emailRetryRequiresPortalToken("CLARIFICATION")).toBe(true);
    expect(emailRetryRequiresPortalToken("ESCALATION")).toBe(false);
    expect(emailRetryRequiresPortalToken("SUBMISSION")).toBe(false);
    expect(emailRetryRequiresPortalToken("TEST")).toBe(false);
  });

  it("allows failed retryable logs and hides fresh retrying claims", () => {
    expect(
      canRetryEmailLog(
        { status: "FAILED", type: "REMINDER", sentAt: new Date(NOW) },
        ELIGIBLE_TARGET,
        NOW,
      ),
    ).toBe(true);
    expect(
      canRetryEmailLog(
        { status: "RETRYING", type: "REMINDER", sentAt: new Date(NOW - 1000) },
        ELIGIBLE_TARGET,
        NOW,
      ),
    ).toBe(false);
  });

  it("allows retry only after the claim window has expired", () => {
    const boundary = new Date(NOW - NOTIFICATION_RETRY_CLAIM_STALE_MS);
    expect(isNotificationRetryClaimStale(boundary, NOW)).toBe(false);
    expect(
      canRetryEmailLog(
        { status: "RETRYING", type: "REMINDER", sentAt: boundary },
        ELIGIBLE_TARGET,
        NOW,
      ),
    ).toBe(false);

    const justStale = new Date(NOW - NOTIFICATION_RETRY_CLAIM_STALE_MS - 1);
    expect(isNotificationRetryClaimStale(justStale, NOW)).toBe(true);
    expect(
      canRetryEmailLog(
        { status: "RETRYING", type: "REMINDER", sentAt: justStale },
        ELIGIBLE_TARGET,
        NOW,
      ),
    ).toBe(true);
  });

  it("never allows retry for non-retryable types or sent logs", () => {
    for (const status of ["FAILED", "RETRYING", "SENT"]) {
      expect(
        canRetryEmailLog(
          {
            status,
            type: "EXPIRY",
            sentAt: new Date(NOW - NOTIFICATION_RETRY_CLAIM_STALE_MS - 1),
          },
          ELIGIBLE_TARGET,
          NOW,
        ),
      ).toBe(false);
    }
    expect(
      canRetryEmailLog(
        { status: "SENT", type: "REMINDER", sentAt: new Date(NOW) },
        ELIGIBLE_TARGET,
        NOW,
      ),
    ).toBe(false);
  });

  it("requires a live assessment and usable portal token for portal-link types", () => {
    expect(isEmailRetryTargetEligible("TEST", MISSING_ASSESSMENT_TARGET)).toBe(
      true,
    );
    expect(
      isEmailRetryTargetEligible("REMINDER", MISSING_ASSESSMENT_TARGET),
    ).toBe(false);
    expect(isEmailRetryTargetEligible("REMINDER", UNUSABLE_TOKEN_TARGET)).toBe(
      false,
    );
    expect(
      isEmailRetryTargetEligible("ESCALATION", UNUSABLE_TOKEN_TARGET),
    ).toBe(true);
    expect(isEmailRetryTargetEligible("REMINDER", ELIGIBLE_TARGET)).toBe(true);
    expect(
      canRetryEmailLog(
        { status: "FAILED", type: "REMINDER", sentAt: new Date(NOW) },
        UNUSABLE_TOKEN_TARGET,
        NOW,
      ),
    ).toBe(false);
  });
});
