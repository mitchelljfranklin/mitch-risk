import { describe, expect, it } from "vitest";

import { isSafeMarkdownUrl, renderSafeMarkdown } from "@/lib/markdown";

describe("isSafeMarkdownUrl", () => {
  it("allows http, https, mailto and relative destinations", () => {
    expect(isSafeMarkdownUrl("https://example.test/path")).toBe(true);
    expect(isSafeMarkdownUrl("http://example.test/path")).toBe(true);
    expect(isSafeMarkdownUrl("mailto:security@example.test")).toBe(true);
    expect(isSafeMarkdownUrl("/trust")).toBe(true);
    expect(isSafeMarkdownUrl("#section")).toBe(true);
    expect(isSafeMarkdownUrl("../docs")).toBe(true);
  });

  it("rejects executable and data schemes", () => {
    expect(isSafeMarkdownUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeMarkdownUrl("JaVaScRiPt:alert(1)")).toBe(false);
    expect(isSafeMarkdownUrl("data:text/html;base64,PHNjcmlwdD4=")).toBe(false);
    expect(isSafeMarkdownUrl("vbscript:msgbox(1)")).toBe(false);
  });

  it("rejects protocol-relative external destinations", () => {
    expect(isSafeMarkdownUrl("//evil.example/phish")).toBe(false);
    expect(isSafeMarkdownUrl(" //evil.example")).toBe(false);
    expect(isSafeMarkdownUrl("///evil.example")).toBe(false);
  });
});

describe("renderSafeMarkdown", () => {
  it("neutralises unsafe link destinations", () => {
    const html = renderSafeMarkdown("[click](javascript:alert(1))");
    expect(html).toContain('href="#"');
    expect(html).not.toContain("javascript:");
  });

  it("keeps safe links and escapes raw HTML", () => {
    const html = renderSafeMarkdown(
      'Body <img src=x onerror="alert(1)"> [docs](https://example.test/docs)',
    );
    expect(html).toContain('href="https://example.test/docs"');
    expect(html).toContain("&lt;img");
    expect(html).not.toContain("<img");
  });

  it("neutralises unsafe image sources", () => {
    const html = renderSafeMarkdown("![x](javascript:alert(1))");
    expect(html).not.toContain("javascript:");
    expect(html).toContain('src="#"');
  });

  it("neutralises protocol-relative links", () => {
    const html = renderSafeMarkdown("[x](//evil.example/phish)");
    expect(html).not.toContain("//evil.example");
    expect(html).toContain('href="#"');
  });
});
