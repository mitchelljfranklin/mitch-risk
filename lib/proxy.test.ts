import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";

import { proxy } from "@/proxy";

function documentRequest(pathname: string): NextRequest {
  return new NextRequest(`http://localhost${pathname}`, {
    headers: { accept: "text/html" },
  });
}

describe("proxy referrer policy", () => {
  it("sets no-referrer on token-bearing login and reset pages", () => {
    const loginResponse = proxy(documentRequest("/login?breakGlass=secret"));
    expect(loginResponse.headers.get("referrer-policy")).toBe("no-referrer");

    const resetResponse = proxy(
      documentRequest("/reset-password?token=secret"),
    );
    expect(resetResponse.headers.get("referrer-policy")).toBe("no-referrer");
  });

  it("keeps the standard referrer policy on other pages", () => {
    const response = proxy(documentRequest("/dashboard"));
    expect(response.headers.get("referrer-policy")).toBe(
      "strict-origin-when-cross-origin",
    );
  });
});
