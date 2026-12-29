import { getClientIp } from "@/lib/client-ip";
import { rateLimit } from "@/lib/rate-limit";

const CSP_REPORTS_PER_MIN = 30;
const CSP_REPORT_MAX_BYTES = 16 * 1024;
const CSP_LOG_FIELD_MAX_LENGTH = 256;

function sanitizeLogText(value: unknown): string {
  if (typeof value !== "string") return "?";
  let result = "";
  for (const character of value.trim()) {
    const code = character.codePointAt(0) ?? 0;
    if (
      code < 0x20 ||
      (code >= 0x7f && code <= 0x9f) ||
      code === 0x2028 ||
      code === 0x2029
    ) {
      result += " ";
    } else {
      result += character;
    }
  }
  return result;
}

function truncateLogField(value: string): string {
  return value.length > CSP_LOG_FIELD_MAX_LENGTH
    ? value.slice(0, CSP_LOG_FIELD_MAX_LENGTH)
    : value;
}

function sanitizeLogField(value: unknown): string {
  return truncateLogField(sanitizeLogText(value));
}

function redactPathname(pathname: string): string {
  const segments = pathname.split("/");
  return segments
    .map((segment, index) => {
      if (segment.length === 0) return segment;
      const previous = segments[index - 1];
      if (
        previous === "portal" ||
        previous === "reset-password" ||
        previous === "verify" ||
        previous === "token" ||
        segment.length >= 32
      ) {
        return "[redacted]";
      }
      return segment;
    })
    .join("/");
}

function stripQueryAndHash(value: string): string {
  const queryIndex = value.indexOf("?");
  const hashIndex = value.indexOf("#");
  const cutIndexes = [queryIndex, hashIndex].filter((index) => index >= 0);
  if (cutIndexes.length === 0) return value;
  return value.slice(0, Math.min(...cutIndexes));
}

function sanitizeReportUrl(value: unknown): string {
  const sanitized = sanitizeLogText(value);
  if (sanitized === "?") return sanitized;
  const schemeMatch = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(sanitized);
  if (!schemeMatch) {
    const withoutQuery = stripQueryAndHash(sanitized);
    return truncateLogField(
      redactPathname(withoutQuery.replace(/^\/\/[^/]*@/, "//")),
    );
  }
  const scheme = schemeMatch[1]!.toLowerCase();
  if (scheme !== "http" && scheme !== "https") {
    return truncateLogField(`${scheme}:[redacted]`);
  }
  try {
    const parsed = new URL(sanitized);
    return truncateLogField(
      `${parsed.protocol}//${parsed.host}${redactPathname(parsed.pathname)}`,
    );
  } catch {
    const withoutQuery = stripQueryAndHash(sanitized);
    const withoutCredentials = withoutQuery.replace(
      /^([a-zA-Z][a-zA-Z0-9+.-]*:\/\/)[^/@]*@/,
      "$1",
    );
    const fallbackMatch = /^([a-zA-Z][a-zA-Z0-9+.-]*):\/\/([^/]*)(.*)$/.exec(
      withoutCredentials,
    );
    if (!fallbackMatch) {
      return truncateLogField(redactPathname(withoutCredentials));
    }
    const fallbackScheme = fallbackMatch[1]!.toLowerCase();
    if (fallbackScheme !== "http" && fallbackScheme !== "https") {
      return truncateLogField(`${fallbackScheme}:[redacted]`);
    }
    const safeHost = fallbackMatch[2]!.replace(/^.*@/, "");
    return truncateLogField(
      `${fallbackScheme}://${safeHost}${redactPathname(fallbackMatch[3] ?? "")}`,
    );
  }
}

async function readBodyWithinLimit(
  request: Request,
  maxBytes: number,
): Promise<string | null> {
  const declaredLength = request.headers.get("content-length");
  if (declaredLength !== null) {
    const parsedLength = Number(declaredLength);
    if (!Number.isFinite(parsedLength) || parsedLength > maxBytes) {
      return null;
    }
  }
  if (!request.body) return "";

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalLength = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      totalLength += value.byteLength;
      if (totalLength > maxBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } catch {
    return null;
  }

  const combined = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(combined);
}

export async function POST(request: Request) {
  const clientIp = getClientIp(request.headers);
  if (!rateLimit("csp-report", clientIp, CSP_REPORTS_PER_MIN)) {
    return new Response(null, { status: 204 });
  }

  try {
    const rawBody = await readBodyWithinLimit(request, CSP_REPORT_MAX_BYTES);
    if (rawBody === null) {
      return new Response(null, { status: 204 });
    }
    const body: unknown = JSON.parse(rawBody);
    const report =
      body && typeof body === "object" && !Array.isArray(body)
        ? (body as Record<string, unknown>)["csp-report"]
        : null;
    if (report && typeof report === "object" && !Array.isArray(report)) {
      const record = report as Record<string, unknown>;
      console.warn(
        "[csp] violation:",
        `${sanitizeReportUrl(record["document-uri"])} — ${sanitizeLogField(
          record["violated-directive"] ?? "unknown directive",
        )} — blocked: ${sanitizeReportUrl(record["blocked-uri"])}`,
      );
    }
  } catch {
    // malformed report body — silently discard
  }

  return new Response(null, { status: 204 });
}
