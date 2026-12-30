import { apiError, runApiHandler } from "@/lib/api-response";
import { getClientIp } from "@/lib/client-ip";
import { storage } from "@/lib/storage";
import { getPublishedTrustCenterBadgeImage } from "@/lib/db/trust-center";
import { rateLimitWithRetryAfter } from "@/lib/rate-limit";
import { getTrustCenterSettings } from "@/lib/settings";
import {
  TRUST_BADGE_IMAGE_RATE_NAMESPACE,
  TRUST_PUBLIC_IMAGE_RATE_LIMIT_PER_MIN,
} from "@/lib/trust-center-rate-limits";

// Raster-only MIME map: badge images are uploaded through the same
// SVG-refusing validation as the brand logo, and this route defensively
// refuses to serve anything it cannot map to a known-safe image type.
const IMAGE_MIME_BY_EXT: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
};

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return runApiHandler(async () => {
    const { id } = await params;

    const clientIp = getClientIp(request.headers);
    const rateLimitResult = rateLimitWithRetryAfter(
      TRUST_BADGE_IMAGE_RATE_NAMESPACE,
      clientIp,
      TRUST_PUBLIC_IMAGE_RATE_LIMIT_PER_MIN,
    );
    if (!rateLimitResult.allowed) {
      return apiError("Not found", 404, {
        "Retry-After": String(rateLimitResult.retryAfterSeconds),
      });
    }

    const settings = await getTrustCenterSettings();
    if (!settings.enabled) {
      return apiError("Not found", 404);
    }

    const badge = await getPublishedTrustCenterBadgeImage(id);
    if (!badge) {
      return apiError("Not found", 404);
    }

    const ext = badge.imageKey.split(".").pop()?.toLowerCase() ?? "";
    const mimeType = IMAGE_MIME_BY_EXT[ext];
    // Unrecognised extension on a published badge means the stored key was
    // written outside the upload validation - refuse rather than guess.
    if (!mimeType) {
      return apiError("Not found", 404);
    }

    let file: Buffer;
    try {
      file = await storage.read(badge.imageKey);
    } catch {
      return apiError("Not found", 404);
    }
    if (!file) {
      return apiError("Not found", 404);
    }

    return new Response(new Uint8Array(file), {
      headers: {
        "Content-Type": mimeType,
        "Content-Length": String(file.length),
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  });
}
