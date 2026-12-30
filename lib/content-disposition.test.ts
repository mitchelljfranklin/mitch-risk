import { describe, expect, it } from "vitest";

import { buildContentDisposition } from "@/lib/content-disposition";

describe("buildContentDisposition", () => {
  it("builds an attachment header with an ASCII fallback and RFC 5987 filename", () => {
    expect(buildContentDisposition("report-2026.pdf")).toBe(
      "attachment; filename=\"report-2026.pdf\"; filename*=UTF-8''report-2026.pdf",
    );
  });

  it("encodes non-ASCII and reserved characters in filename*", () => {
    expect(buildContentDisposition('Tëst / "Report" (final)*.pdf')).toBe(
      "attachment; filename=\"T_st____Report___final__.pdf\"; filename*=UTF-8''T%C3%ABst%20%2F%20%22Report%22%20%28final%29%2A.pdf",
    );
  });

  it("uses inline disposition only when requested", () => {
    expect(buildContentDisposition("policy.pdf", { inline: true })).toBe(
      "inline; filename=\"policy.pdf\"; filename*=UTF-8''policy.pdf",
    );
  });

  it("sanitizes non-ASCII filenames and falls back when empty", () => {
    expect(buildContentDisposition("日本語")).toBe(
      "attachment; filename=\"___\"; filename*=UTF-8''%E6%97%A5%E6%9C%AC%E8%AA%9E",
    );
    expect(buildContentDisposition("")).toBe(
      "attachment; filename=\"download\"; filename*=UTF-8''",
    );
  });

  it("prevents header injection by sanitizing the fallback and encoding line breaks", () => {
    expect(buildContentDisposition("a\r\nX-Evil: 1.pdf")).toBe(
      "attachment; filename=\"a__X-Evil__1.pdf\"; filename*=UTF-8''a%0D%0AX-Evil%3A%201.pdf",
    );
  });
});
