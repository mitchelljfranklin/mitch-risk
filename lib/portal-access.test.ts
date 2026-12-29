import { describe, expect, it } from "vitest";

import {
  isPortalGateSatisfied,
  portalAuthCookieName,
  portalGateCookieValue,
  shouldUseSecurePortalCookie,
} from "@/lib/portal-access";

const TOKEN = "portal-token";
const PASSWORD_HASH = "$2b$12$currentpasswordhash";

describe("portal access gate", () => {
  it("does not require a cookie when no password is configured", () => {
    expect(isPortalGateSatisfied(TOKEN, null, undefined)).toBe(true);
  });

  it("rejects a missing cookie when a password is configured", () => {
    expect(isPortalGateSatisfied(TOKEN, PASSWORD_HASH, undefined)).toBe(false);
  });

  it("accepts a cookie bound to the current password hash", () => {
    const cookieValue = portalGateCookieValue(TOKEN, PASSWORD_HASH);
    expect(isPortalGateSatisfied(TOKEN, PASSWORD_HASH, cookieValue)).toBe(true);
  });

  it("rejects a cookie minted for a previous password", () => {
    const staleCookie = portalGateCookieValue(
      TOKEN,
      "$2b$12$previouspasswordhash",
    );
    expect(isPortalGateSatisfied(TOKEN, PASSWORD_HASH, staleCookie)).toBe(
      false,
    );
  });

  it("binds the cookie to the assessment token", () => {
    const otherTokenCookie = portalGateCookieValue(
      "other-token",
      PASSWORD_HASH,
    );
    expect(isPortalGateSatisfied(TOKEN, PASSWORD_HASH, otherTokenCookie)).toBe(
      false,
    );
  });

  it("produces a deterministic, non-echoing value", () => {
    const first = portalGateCookieValue(TOKEN, PASSWORD_HASH);
    const second = portalGateCookieValue(TOKEN, PASSWORD_HASH);
    expect(first).toBe(second);
    expect(first).not.toBe(TOKEN);
    expect(first).not.toContain(TOKEN);
  });

  it("derives a stable, assessment-scoped cookie name", () => {
    const first = portalAuthCookieName(TOKEN);
    const second = portalAuthCookieName(TOKEN);
    const other = portalAuthCookieName("other-token");

    expect(first).toBe(second);
    expect(first).not.toBe(other);
    expect(first).toMatch(/^portal-auth-[a-f0-9]{16}$/);
    expect(first).not.toContain(TOKEN);
  });

  it("sets the secure cookie flag only for HTTPS requests", () => {
    expect(
      shouldUseSecurePortalCookie("https://portal.example.test", "http://app"),
    ).toBe(true);
    expect(
      shouldUseSecurePortalCookie("http://portal.example.test", "https://app"),
    ).toBe(false);
    expect(shouldUseSecurePortalCookie(null, "https://app.example.test")).toBe(
      true,
    );
    expect(shouldUseSecurePortalCookie(null, "http://app.example.test")).toBe(
      false,
    );
    expect(shouldUseSecurePortalCookie("not a url", "https://app")).toBe(true);
  });
});
