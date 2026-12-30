import { apiError, runApiHandler } from "@/lib/api-response";
import { authResultHasPermission, type AuthResult } from "@/lib/api-auth";
import { authenticateRequestSafe } from "@/lib/api-auth-safe";
import { getClientIp } from "@/lib/client-ip";
import { rateLimitWithRetryAfter } from "@/lib/rate-limit";
import { storage } from "@/lib/storage";
import {
  getPublishedTrustCenterSubprocessorLogo,
  getTrustCenterSubprocessorLogo,
} from "@/lib/db/trust-center";
import { PERMISSIONS } from "@/lib/permissions";
import { getTrustCenterSettings } from "@/lib/settings";
import {
  TRUST_IMAGE_AUTH_RATE_NAMESPACE,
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

function rateLimitedNotFound(retryAfterSeconds: number): Response {
  return apiError("Not found", 404, {
    "Retry-After": String(retryAfterSeconds),
  });
}

async function serveLogo(logoKey: string): Promise<Response> {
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
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return runApiHandler(async () => {
    const { id } = await params;
    const clientIp = getClientIp(request.headers);

    if (requestHasCredentials(request)) {
      const authLimit = rateLimitWithRetryAfter(
        TRUST_IMAGE_AUTH_RATE_NAMESPACE,
        clientIp,
        TRUST_IMAGE_PREVIEW_RATE_LIMIT_PER_MIN,
      );
      if (!authLimit.allowed) {
        return rateLimitedNotFound(authLimit.retryAfterSeconds);
      }

      const auth = await authenticateRequestSafe(request, {
        applySessionRateLimit: false,
      });
      if (auth instanceof Response) {
        if (auth.status === 429) return auth;
      } else if (isTrustCenterManager(auth)) {
        const previewLimit = rateLimitWithRetryAfter(
          TRUST_IMAGE_PREVIEW_RATE_NAMESPACE,
          clientIp,
          TRUST_IMAGE_PREVIEW_RATE_LIMIT_PER_MIN,
        );
        if (!previewLimit.allowed) {
          return rateLimitedNotFound(previewLimit.retryAfterSeconds);
        }
        const preview = await getTrustCenterSubprocessorLogo(id);
        if (!preview) {
          return apiError("Not found", 404);
        }
        return serveLogo(preview.logoKey);
      }
    }

    const publicLimit = rateLimitWithRetryAfter(
      TRUST_SUBPROCESSOR_IMAGE_RATE_NAMESPACE,
      clientIp,
      TRUST_PUBLIC_IMAGE_RATE_LIMIT_PER_MIN,
    );
    if (!publicLimit.allowed) {
      return rateLimitedNotFound(publicLimit.retryAfterSeconds);
    }

    const settings = await getTrustCenterSettings();
    if (!settings.enabled) {
      return apiError("Not found", 404);
    }
    const published = await getPublishedTrustCenterSubprocessorLogo(id);
    if (!published) {
      return apiError("Not found", 404);
    }
    return serveLogo(published.logoKey);
  });
}
