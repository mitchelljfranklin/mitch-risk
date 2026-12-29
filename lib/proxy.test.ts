import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";

import { config, proxy } from "@/proxy";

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

describe("proxy matcher", () => {
  it("excludes API routes so route-level body caps run before any proxy body buffering", () => {
    const matcher = Array.isArray(config.matcher) ? config.matcher[0] : null;
    const source = matcher && "source" in matcher ? matcher.source : "";
    expect(source).toContain("api/");
    const pattern = new RegExp(`^${source}$`);
    expect(pattern.test("/api/v1/vendors")).toBe(false);
    expect(pattern.test("/api/csp-report")).toBe(false);
    expect(pattern.test("/api/auth/callback/credentials")).toBe(false);
    expect(pattern.test("/dashboard")).toBe(true);
    expect(pattern.test("/admin/roles")).toBe(true);
  });
});
