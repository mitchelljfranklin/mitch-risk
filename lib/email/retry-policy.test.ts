import { describe, expect, it } from "vitest";

import {
  NOTIFICATION_RETRY_CLAIM_STALE_MS,
  canRetryEmailLog,
  isEmailRetryable,
  isNotificationRetryClaimStale,
} from "@/lib/email/retry-policy";

const NOW = new Date("2026-06-15T12:00:00.000Z").getTime();

describe("email retry policy", () => {
  it("keeps the retryable type classification", () => {
    expect(isEmailRetryable("INVITE")).toBe(true);
    expect(isEmailRetryable("CLARIFICATION")).toBe(true);
    expect(isEmailRetryable("EXPIRY")).toBe(false);
    expect(isEmailRetryable("BOARD_PACK")).toBe(false);
  });

  it("allows failed retryable logs and hides fresh retrying claims", () => {
    expect(
      canRetryEmailLog(
        { status: "FAILED", type: "REMINDER", sentAt: new Date(NOW) },
        NOW,
      ),
    ).toBe(true);
    expect(
      canRetryEmailLog(
        { status: "RETRYING", type: "REMINDER", sentAt: new Date(NOW - 1000) },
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
        NOW,
      ),
    ).toBe(false);

    const justStale = new Date(NOW - NOTIFICATION_RETRY_CLAIM_STALE_MS - 1);
    expect(isNotificationRetryClaimStale(justStale, NOW)).toBe(true);
    expect(
      canRetryEmailLog(
        { status: "RETRYING", type: "REMINDER", sentAt: justStale },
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
          NOW,
        ),
      ).toBe(false);
    }
    expect(
      canRetryEmailLog(
        { status: "SENT", type: "REMINDER", sentAt: new Date(NOW) },
        NOW,
      ),
    ).toBe(false);
  });
});
