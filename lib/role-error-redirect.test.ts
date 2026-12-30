import { describe, expect, it } from "vitest";

import { createRoleErrorRedirect } from "@/lib/role-error-redirect";

describe("createRoleErrorRedirect", () => {
  it("encodes the role error and a unique id in the query string", () => {
    const redirectUrl = new URL(
      createRoleErrorRedirect("Role not found.", "error-id-1"),
      "http://localhost",
    );
    expect(redirectUrl.pathname).toBe("/admin/roles");
    expect(redirectUrl.searchParams.get("roleError")).toBe("Role not found.");
    expect(redirectUrl.searchParams.get("roleErrorId")).toBe("error-id-1");
  });

  it("generates a different id for repeated identical messages", () => {
    expect(createRoleErrorRedirect("Same error")).not.toBe(
      createRoleErrorRedirect("Same error"),
    );
  });
});
