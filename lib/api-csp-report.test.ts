import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getClientIp: vi.fn(),
}));

vi.mock("@/lib/client-ip", () => ({
  getClientIp: mocks.getClientIp,
}));

import { POST } from "@/app/api/csp-report/route";
import { resetRateLimitStore } from "@/lib/rate-limit";

function reportRequest(body: unknown, headers?: HeadersInit): Request {
  return new Request("http://localhost/api/csp-report", {
    method: "POST",
    headers: { "content-type": "application/csp-report", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

beforeEach(() => {
  resetRateLimitStore();
  mocks.getClientIp.mockReset();
  mocks.getClientIp.mockReturnValue("203.0.113.10");
});

afterEach(() => {
  vi.restoreAllMocks();
  resetRateLimitStore();
});

describe("POST /api/csp-report", () => {
  it("sanitizes and truncates logged violation fields", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const longDirective = `script-src ${"a".repeat(600)}`;
    const longValue = `https://example.test/${"a".repeat(600)}`;
    const response = await POST(
      reportRequest({
        "csp-report": {
          "document-uri": `https://example.test/\nforged line`,
          "violated-directive": `script-src\t-eval ${longDirective}`,
          "blocked-uri": longValue,
        },
      }),
    );

    expect(response.status).toBe(204);
    expect(warn).toHaveBeenCalledTimes(1);
    const logged = String(warn.mock.calls[0]?.[1]);
    expect(logged).not.toContain("\n");
    expect(logged).not.toContain("\t");
    expect(logged.length).toBeLessThan(900);
    expect(logged).toContain("blocked: https://example.test/[redacted]");
    expect(logged).not.toContain("a".repeat(300));
  });

  it("strips Unicode line separators and C1 controls from logged fields", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const response = await POST(
      reportRequest({
        "csp-report": {
          "document-uri": "https://example.test/ok",
          "violated-directive": "script-src\u2028-eval\u2029\u0085\u009b",
          "blocked-uri": "https://example.test/a\u2028b",
        },
      }),
    );

    expect(response.status).toBe(204);
    const logged = String(warn.mock.calls[0]?.[1]);
    expect(logged).not.toMatch(/[\u2028\u2029\u0080-\u009f]/);
    expect(logged).toContain("script-src -eval");
  });

  it("redacts token-bearing URLs and query strings from logs", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const portalToken = "A".repeat(43);
    const resetToken = "reset-secret-token";
    const response = await POST(
      reportRequest({
        "csp-report": {
          "document-uri": `https://user:credential-secret@app.example.test/portal/${portalToken}?token=${portalToken}#fragment`,
          "violated-directive": "script-src",
          "blocked-uri": `https://app.example.test/reset-password?token=${resetToken}`,
        },
      }),
    );

    expect(response.status).toBe(204);
    const logged = String(warn.mock.calls[0]?.[1]);
    expect(logged).toContain("https://app.example.test/portal/[redacted]");
    expect(logged).toContain("https://app.example.test/reset-password");
    expect(logged).not.toContain(portalToken);
    expect(logged).not.toContain(resetToken);
    expect(logged).not.toContain("credential-secret");
    expect(logged).not.toContain("user:");
    expect(logged).not.toContain("?");
    expect(logged).not.toContain("#fragment");
  });

  it("redacts relative, non-http, and malformed token URLs", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const relativeToken = "A".repeat(43);
    const response = await POST(
      reportRequest({
        "csp-report": {
          "document-uri": `portal/${relativeToken}?token=${relativeToken}`,
          "violated-directive": "script-src",
          "blocked-uri": `https://user:credential-secret@app.example.test:99999/portal/${relativeToken}`,
        },
      }),
    );

    expect(response.status).toBe(204);
    const logged = String(warn.mock.calls[0]?.[1]);
    expect(logged).toContain("portal/[redacted]");
    expect(logged).not.toContain(relativeToken);
    expect(logged).not.toContain("credential-secret");
    expect(logged).not.toContain("user:");

    warn.mockClear();
    const nonHttp = await POST(
      reportRequest({
        "csp-report": {
          "document-uri": "data:text/html,<script>secret()</script>",
          "violated-directive": "script-src",
          "blocked-uri": "blob:https://app.example.test/secret",
        },
      }),
    );
    expect(nonHttp.status).toBe(204);
    const nonHttpLogged = String(warn.mock.calls[0]?.[1]);
    expect(nonHttpLogged).toContain("data:[redacted]");
    expect(nonHttpLogged).toContain("blob:[redacted]");
    expect(nonHttpLogged).not.toContain("secret()");
    expect(nonHttpLogged).not.toContain("blob:https://");
  });

  it("discards oversized and malformed bodies without logging", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const oversized = JSON.stringify({
      "csp-report": { "document-uri": "x".repeat(20 * 1024) },
    });

    const declared = await POST(
      new Request("http://localhost/api/csp-report", {
        method: "POST",
        headers: { "content-length": String(oversized.length) },
        body: oversized,
      }),
    );
    expect(declared.status).toBe(204);

    mocks.getClientIp.mockReturnValue("203.0.113.11");
    const chunked = await POST(reportRequest(oversized));
    expect(chunked.status).toBe(204);

    mocks.getClientIp.mockReturnValue("203.0.113.12");
    const malformed = await POST(reportRequest("{not json"));
    expect(malformed.status).toBe(204);
    expect(warn).not.toHaveBeenCalled();
  });

  it("rate-limits reports per client IP", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const body = {
      "csp-report": {
        "document-uri": "https://example.test/",
        "violated-directive": "script-src",
        "blocked-uri": "https://bad.example.test/script.js",
      },
    };

    for (let request = 0; request < 30; request += 1) {
      await expect(POST(reportRequest(body))).resolves.toMatchObject({
        status: 204,
      });
    }
    expect(warn).toHaveBeenCalledTimes(30);

    await expect(POST(reportRequest(body))).resolves.toMatchObject({
      status: 204,
    });
    expect(warn).toHaveBeenCalledTimes(30);

    mocks.getClientIp.mockReturnValue("203.0.113.11");
    await POST(reportRequest(body));
    expect(warn).toHaveBeenCalledTimes(31);
  });
});
