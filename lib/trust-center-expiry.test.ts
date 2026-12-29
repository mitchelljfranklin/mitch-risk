import { describe, expect, it } from "vitest";

import { getTrustBadgeExpiryState } from "@/lib/trust-center-expiry";

describe("getTrustBadgeExpiryState", () => {
  const now = new Date("2026-09-10T18:00:00.000Z");

  it("treats the expiry day as valid until the end of the UTC day", () => {
    expect(
      getTrustBadgeExpiryState(new Date("2026-09-10T00:00:00.000Z"), now),
    ).toEqual({ expired: false, expiringSoon: true });
  });

  it("marks the badge expired on the following UTC day", () => {
    expect(
      getTrustBadgeExpiryState(new Date("2026-09-09T00:00:00.000Z"), now),
    ).toEqual({ expired: true, expiringSoon: false });
  });

  it("includes exactly 30 days ahead as expiring soon", () => {
    expect(
      getTrustBadgeExpiryState(new Date("2026-10-10T00:00:00.000Z"), now),
    ).toEqual({ expired: false, expiringSoon: true });
    expect(
      getTrustBadgeExpiryState(new Date("2026-10-11T00:00:00.000Z"), now),
    ).toEqual({ expired: false, expiringSoon: false });
  });

  it("handles badges without an expiry date", () => {
    expect(getTrustBadgeExpiryState(null, now)).toEqual({
      expired: false,
      expiringSoon: false,
    });
  });
});
