import { getClientIp } from "@/lib/client-ip";
import { rateLimit } from "@/lib/rate-limit";

const CSP_REPORTS_PER_MIN = 30;
const CSP_REPORT_MAX_BYTES = 16 * 1024;
const CSP_LOG_FIELD_MAX_LENGTH = 256;

function sanitizeLogField(value: unknown): string {
  if (typeof value !== "string") return "?";
  let result = "";
  for (const character of value.trim()) {
    const code = character.charCodeAt(0);
    if (code < 0x20 || code === 0x7f) {
      result += " ";
    } else {
      result += character;
    }
    if (result.length >= CSP_LOG_FIELD_MAX_LENGTH) {
      break;
    }
  }
  return result;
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
        `${sanitizeLogField(record["document-uri"])} — ${sanitizeLogField(
          record["violated-directive"] ?? "unknown directive",
        )} — blocked: ${sanitizeLogField(record["blocked-uri"])}`,
      );
    }
  } catch {
    // malformed report body — silently discard
  }

  return new Response(null, { status: 204 });
}
