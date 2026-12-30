import { describe, expect, it } from "vitest";

import { profileAccountDescriptionKey } from "@/lib/profile-description";

describe("profileAccountDescriptionKey", () => {
  it("uses local copy for password-only accounts", () => {
    expect(
      profileAccountDescriptionKey({
        hasLocalPassword: true,
        isSsoUser: false,
      }),
    ).toBe("localDescription");
  });

  it("uses SSO copy for SSO-only accounts", () => {
    expect(
      profileAccountDescriptionKey({
        hasLocalPassword: false,
        isSsoUser: true,
      }),
    ).toBe("ssoDescription");
  });

  it("uses linked copy for accounts with both SSO and a local password", () => {
    expect(
      profileAccountDescriptionKey({
        hasLocalPassword: true,
        isSsoUser: true,
      }),
    ).toBe("linkedDescription");
  });
});
