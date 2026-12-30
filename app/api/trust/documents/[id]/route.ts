import { getClientIp } from "@/lib/client-ip";
import { apiError, runApiHandler } from "@/lib/api-response";
import { buildContentDisposition } from "@/lib/content-disposition";
import {
  getCachedRateLimitConfig,
  rememberRateLimitConfig,
} from "@/lib/rate-limit-config";
import { rateLimitWithRetryAfter } from "@/lib/rate-limit";
import { getPublishedTrustCenterDocument } from "@/lib/db/trust-center";
import { getTrustCenterSettings } from "@/lib/settings";
import { DEFAULT_TRUST_CENTER_DOWNLOADS_PER_MIN } from "@/lib/settings/schema";
import { storage } from "@/lib/storage";

const TRUST_DOWNLOAD_RATE_LIMIT_NAMESPACE = "trust-download";
const TRUST_DOWNLOAD_PRE_AUTH_RATE_LIMIT_NAMESPACE = "trust-download-precheck";

const INLINE_SAFE_MIME_TYPES = [
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
];

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return runApiHandler(async () => {
    const { id } = await params;
    const clientIp = getClientIp(request.headers);
    const preAuthLimit = getCachedRateLimitConfig(
      "trustDownloadsPerMin",
      DEFAULT_TRUST_CENTER_DOWNLOADS_PER_MIN,
    );
    const preAuthResult = rateLimitWithRetryAfter(
      TRUST_DOWNLOAD_PRE_AUTH_RATE_LIMIT_NAMESPACE,
      clientIp,
      preAuthLimit,
    );
    if (!preAuthResult.allowed) {
      return apiError("Not found", 404, {
        "Retry-After": String(preAuthResult.retryAfterSeconds),
      });
    }

    const settings = await getTrustCenterSettings();
    rememberRateLimitConfig("trustDownloadsPerMin", settings.downloadsPerMin);

    // Disabled or rate-limited both return the same neutral 404 — no signal
    // that a trust center exists.
    if (!settings.enabled) {
      return apiError("Not found", 404);
    }
    const limitResult = rateLimitWithRetryAfter(
      TRUST_DOWNLOAD_RATE_LIMIT_NAMESPACE,
      clientIp,
      settings.downloadsPerMin,
    );
    if (!limitResult.allowed) {
      return apiError("Not found", 404, {
        "Retry-After": String(limitResult.retryAfterSeconds),
      });
    }

    const result = await getPublishedTrustCenterDocument(id);
    if (!result) {
      return apiError("Not found", 404);
    }

    const { attachment } = result;

    let file: Buffer;
    try {
      file = await storage.read(attachment.storageKey);
    } catch {
      return apiError("Not found", 404);
    }
    if (!file) {
      return apiError("Not found", 404);
    }

    // Same safe-inline coercion as the authenticated attachment route: browsers
    // render only the listed types; everything else forces a download.
    const isInline = INLINE_SAFE_MIME_TYPES.includes(attachment.mimeType);

    return new Response(new Uint8Array(file), {
      headers: {
        "Content-Type": isInline
          ? attachment.mimeType
          : "application/octet-stream",
        "Content-Disposition": isInline
          ? "inline"
          : buildContentDisposition(attachment.fileName),
        "Content-Length": String(file.length),
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  });
}
