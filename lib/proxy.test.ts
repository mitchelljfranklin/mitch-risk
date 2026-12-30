import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

import { config, proxy } from "@/proxy";
import {
  BASELINE_SECURITY_HEADERS,
  applySecurityHeaders,
} from "@/lib/security-headers";

function documentRequest(pathname: string): NextRequest {
  return new NextRequest(`http://localhost${pathname}`, {
    headers: { accept: "text/html" },
  });
}

function expectBaselineSecurityHeaders(headers: Headers) {
  for (const [name, value] of Object.entries(BASELINE_SECURITY_HEADERS)) {
    expect(headers.get(name), name).toBe(value);
  }
}

describe("proxy security headers and CSP", () => {
  it("generates a nonce-based CSP on HTML document loads", () => {
    const response = proxy(documentRequest("/dashboard"));
    const csp = response.headers.get("content-security-policy");
    expect(csp).toBeTruthy();
    const nonceMatch = csp?.match(/'nonce-([^']+)'/);
    expect(nonceMatch?.[1]).toBeTruthy();
    const nonce = nonceMatch?.[1] ?? "";
    expect(csp).toContain(
      `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`,
    );
    expect(csp).toContain("https://cdn.jsdelivr.net");
    expect(csp).toContain("'unsafe-eval'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("form-action 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toContain("upgrade-insecure-requests");
    expect(response.headers.get("x-middleware-request-x-nonce")).toBe(nonce);
    expect(
      response.headers.get("x-middleware-request-content-security-policy"),
    ).toBe(csp);
    expectBaselineSecurityHeaders(response.headers);
  });

  it("uses unique nonces per document request and only reports CSP in production", () => {
    const first = proxy(documentRequest("/dashboard"));
    const second = proxy(documentRequest("/dashboard"));
    const firstCsp = first.headers.get("content-security-policy") ?? "";
    const secondCsp = second.headers.get("content-security-policy") ?? "";
    expect(firstCsp).not.toBe(secondCsp);
    expect(firstCsp).not.toContain("report-uri /api/csp-report");

    vi.stubEnv("NODE_ENV", "production");
    try {
      const production = proxy(documentRequest("/dashboard"));
      expect(production.headers.get("content-security-policy")).toContain(
        "report-uri /api/csp-report",
      );
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("does not attach CSP or rewrite request headers for non-document requests", () => {
    const requests = [
      new NextRequest("http://localhost/dashboard", {
        method: "POST",
        headers: { accept: "text/html" },
      }),
      new NextRequest("http://localhost/dashboard", {
        headers: { accept: "text/html", "next-action": "action-id" },
      }),
      new NextRequest("http://localhost/dashboard", {
        headers: { accept: "text/html", rsc: "1" },
      }),
      new NextRequest("http://localhost/api-data", {
        headers: { accept: "application/json" },
      }),
    ];
    for (const request of requests) {
      const response = proxy(request);
      expect(response.headers.get("content-security-policy")).toBeNull();
      expect(response.headers.get("x-middleware-request-x-nonce")).toBeNull();
      expect(
        response.headers.get("x-middleware-request-content-security-policy"),
      ).toBeNull();
      expectBaselineSecurityHeaders(response.headers);
    }
  });

  it("sets no-referrer on token-bearing login and reset pages only", () => {
    const loginResponse = proxy(documentRequest("/login?breakGlass=secret"));
    expect(loginResponse.headers.get("referrer-policy")).toBe("no-referrer");

    const resetResponse = proxy(
      documentRequest("/reset-password?token=secret"),
    );
    expect(resetResponse.headers.get("referrer-policy")).toBe("no-referrer");

    const dashboardResponse = proxy(documentRequest("/dashboard"));
    expect(dashboardResponse.headers.get("referrer-policy")).toBe(
      "strict-origin-when-cross-origin",
    );
  });
});

describe("applySecurityHeaders", () => {
  it("applies and overwrites the baseline security headers", () => {
    const headers = new Headers({
      "x-frame-options": "SAMEORIGIN",
      "referrer-policy": "no-referrer",
    });
    applySecurityHeaders(headers);
    expectBaselineSecurityHeaders(headers);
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
