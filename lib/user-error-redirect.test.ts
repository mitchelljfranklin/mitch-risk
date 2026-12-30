import { describe, expect, it } from "vitest";

import { createUserErrorRedirect } from "@/lib/user-error-redirect";

describe("createUserErrorRedirect", () => {
  it("encodes the user error and a unique id in the query string", () => {
    const redirectUrl = new URL(
      createUserErrorRedirect("User not found.", "error-id-1"),
      "http://localhost",
    );
    expect(redirectUrl.pathname).toBe("/admin/users");
    expect(redirectUrl.searchParams.get("userError")).toBe("User not found.");
    expect(redirectUrl.searchParams.get("userErrorId")).toBe("error-id-1");
  });

  it("generates a different id for repeated identical messages", () => {
    expect(createUserErrorRedirect("Same error")).not.toBe(
      createUserErrorRedirect("Same error"),
    );
  });
});
