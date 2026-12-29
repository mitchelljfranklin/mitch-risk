import { marked } from "marked";

const SAFE_URL_PATTERN = /^(https?:|mailto:|#|\.{1,2}\/|\/(?!\/))/i;

export function isSafeMarkdownUrl(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed.length === 0) return true;
  return SAFE_URL_PATTERN.test(trimmed);
}

export function sanitizeRenderedHtml(html: string): string {
  return html.replace(
    /\s(href|src)="([^"]*)"/gi,
    (match, attribute: string, rawValue: string) =>
      isSafeMarkdownUrl(rawValue) ? match : ` ${attribute}="#"`,
  );
}

export function renderSafeMarkdown(markdown: string): string {
  const escaped = markdown
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
  const html = marked.parse(escaped, { async: false }) as string;
  return sanitizeRenderedHtml(html);
}
