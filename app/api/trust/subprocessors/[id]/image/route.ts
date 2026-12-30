import { apiError, runApiHandler } from "@/lib/api-response";
import { authResultHasPermission, type AuthResult } from "@/lib/api-auth";
import { authenticateRequestSafe } from "@/lib/api-auth-safe";
import { getClientIp } from "@/lib/client-ip";
import { rateLimit } from "@/lib/rate-limit";
import { storage } from "@/lib/storage";
import {
  getPublishedTrustCenterSubprocessorLogo,
  getTrustCenterSubprocessorLogo,
} from "@/lib/db/trust-center";
import { PERMISSIONS } from "@/lib/permissions";
import { getTrustCenterSettings } from "@/lib/settings";
import {
  TRUST_IMAGE_PREVIEW_RATE_LIMIT_PER_MIN,
  TRUST_IMAGE_PREVIEW_RATE_NAMESPACE,
  TRUST_PUBLIC_IMAGE_RATE_LIMIT_PER_MIN,
  TRUST_SUBPROCESSOR_IMAGE_RATE_NAMESPACE,
} from "@/lib/trust-center-rate-limits";

// Raster-only MIME map: subprocessor logos are uploaded through the same
// SVG-refusing validation as badges, and this route defensively refuses to
// serve anything it cannot map to a known-safe image type.
const IMAGE_MIME_BY_EXT: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
};

function requestHasCredentials(request: Request): boolean {
  return Boolean(
    request.headers.get("cookie") || request.headers.get("authorization"),
  );
}

function isTrustCenterManager(auth: AuthResult): boolean {
  return authResultHasPermission(auth, PERMISSIONS.TRUSTCENTER_MANAGE);
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return runApiHandler(async () => {
    const { id } = await params;
    const settings = await getTrustCenterSettings();
    const clientIp = getClientIp(request.headers);
    const hasCredentials = requestHasCredentials(request);

    if (hasCredentials) {
      if (
        !rateLimit(
          TRUST_IMAGE_PREVIEW_RATE_NAMESPACE,
          clientIp,
          TRUST_IMAGE_PREVIEW_RATE_LIMIT_PER_MIN,
        )
      ) {
        return apiError("Not found", 404);
      }
    } else {
      if (!settings.enabled) {
        return apiError("Not found", 404);
      }
      if (
        !rateLimit(
          TRUST_SUBPROCESSOR_IMAGE_RATE_NAMESPACE,
          clientIp,
          TRUST_PUBLIC_IMAGE_RATE_LIMIT_PER_MIN,
        )
      ) {
        return apiError("Not found", 404);
      }
    }

    let logoKey = "";
    if (settings.enabled) {
      const published = await getPublishedTrustCenterSubprocessorLogo(id);
      if (published) {
        logoKey = published.logoKey;
      }
    }

    if (!logoKey) {
      if (!hasCredentials) {
        return apiError("Not found", 404);
      }
      const auth = await authenticateRequestSafe(request, {
        applySessionRateLimit: false,
      });
      if (auth instanceof Response) {
        if (auth.status === 429) return auth;
        return apiError("Not found", 404);
      }
      if (!isTrustCenterManager(auth)) {
        return apiError("Not found", 404);
      }
      const preview = await getTrustCenterSubprocessorLogo(id);
      if (!preview) {
        return apiError("Not found", 404);
      }
      logoKey = preview.logoKey;
    }

    const ext = logoKey.split(".").pop()?.toLowerCase() ?? "";
    const mimeType = IMAGE_MIME_BY_EXT[ext];
    if (!mimeType) {
      return apiError("Not found", 404);
    }

    let file: Buffer;
    try {
      file = await storage.read(logoKey);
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
        Vary: "Authorization, Cookie",
      },
    });
  });
}
