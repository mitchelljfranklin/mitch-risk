import { describe, expect, it } from "vitest";

import { resolveEmailRetryTarget } from "@/lib/email/retry-target";
import { isEmailRetryTargetEligible } from "@/lib/email/retry-policy";

const NOW = new Date("2026-06-15T12:00:00.000Z").getTime();

function assessment(
  overrides: Partial<{
    accessToken: string | null;
    tokenHash: string | null;
    tokenExpiresAt: Date | null;
  }> = {},
) {
  return {
    accessToken: "portal-token",
    tokenHash: "portal-token-hash",
    tokenExpiresAt: new Date(NOW + 60_000),
    ...overrides,
  };
}

describe("resolveEmailRetryTarget", () => {
  it("resolves an eligible portal-link target with a usable token", () => {
    const resolved = resolveEmailRetryTarget("REMINDER", assessment(), NOW);

    expect(resolved.portalToken).toBe("portal-token");
    expect(resolved.target).toEqual({
      hasAssessment: true,
      hasUsablePortalToken: true,
    });
    expect(isEmailRetryTargetEligible("REMINDER", resolved.target)).toBe(true);
  });

  it("rejects missing, unhashed, or expired portal tokens for portal-link types", () => {
    for (const invalid of [
      assessment({ accessToken: null }),
      assessment({ tokenHash: null }),
      assessment({ tokenExpiresAt: null }),
      assessment({ tokenExpiresAt: new Date(NOW - 1) }),
    ]) {
      const resolved = resolveEmailRetryTarget("INVITE", invalid, NOW);
      expect(resolved.target).toEqual({
        hasAssessment: true,
        hasUsablePortalToken: false,
      });
      expect(isEmailRetryTargetEligible("INVITE", resolved.target)).toBe(false);
    }
  });

  it("keeps non-portal types eligible without a usable portal token", () => {
    const resolved = resolveEmailRetryTarget(
      "ESCALATION",
      assessment({ tokenExpiresAt: new Date(NOW - 1) }),
      NOW,
    );

    expect(resolved.portalToken).toBe("portal-token");
    expect(resolved.target).toEqual({
      hasAssessment: true,
      hasUsablePortalToken: false,
    });
    expect(isEmailRetryTargetEligible("ESCALATION", resolved.target)).toBe(
      true,
    );
  });

  it("reports no assessment when the relation is absent", () => {
    expect(resolveEmailRetryTarget("REMINDER", null, NOW)).toEqual({
      target: { hasAssessment: false, hasUsablePortalToken: false },
      portalToken: null,
    });
  });
});
