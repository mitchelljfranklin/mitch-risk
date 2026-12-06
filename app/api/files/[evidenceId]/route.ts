import { authResultHasPermission } from "@/lib/api-auth";
import { authenticateRequestSafe } from "@/lib/api-auth-safe";
import { apiError } from "@/lib/api-response";
import { PERMISSIONS } from "@/lib/permissions";
import { getEvidence } from "@/lib/db/assessments";
import { storage } from "@/lib/storage";

const INLINE_SAFE_MIME_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
]);

function inlineSafeContentType(mimeType: string): string {
  return INLINE_SAFE_MIME_TYPES.has(mimeType)
    ? mimeType
    : "application/octet-stream";
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ evidenceId: string }> },
) {
  const auth = await authenticateRequestSafe(request);
  if (auth instanceof Response) return auth;
  if (!authResultHasPermission(auth, PERMISSIONS.ASSESSMENTS_VIEW)) {
    return apiError("Forbidden", 403);
  }

  const { evidenceId } = await params;
  const evidence = await getEvidence(evidenceId);
  if (!evidence) {
    return new Response("Not found", { status: 404 });
  }

  let data: Buffer;
  try {
    data = await storage.read(evidence.storageKey);
  } catch (error) {
    console.error(
      `Error reading evidence file ${evidenceId}:`,
      error instanceof Error ? error.message : String(error),
    );
    return new Response("File not found", { status: 404 });
  }

  const isInline = new URL(request.url).searchParams.get("inline") === "true";
  const contentType = isInline
    ? inlineSafeContentType(evidence.mimeType)
    : "application/octet-stream";

  return new Response(new Uint8Array(data), {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": isInline
        ? `inline; filename="${encodeURIComponent(evidence.fileName)}"`
        : `attachment; filename="${encodeURIComponent(evidence.fileName)}"`,
      "Content-Length": String(evidence.sizeBytes),
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
      Vary: "Cookie",
    },
  });
}
