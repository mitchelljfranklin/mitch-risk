import { authenticateRequestSafe } from "@/lib/api-auth-safe";
import { apiError, runApiHandler } from "@/lib/api-response";
import { buildContentDisposition } from "@/lib/content-disposition";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import { getAttachment } from "@/lib/db/certifications";
import { storage } from "@/lib/storage";

const INLINE_SAFE_MIME_TYPES = [
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
];

const VENDOR_ENTITY_TYPES = new Set([
  "Vendor",
  "VendorCertification",
  "CustomerResponsibilityAction",
]);

export async function GET(
  request: Request,
  { params }: { params: Promise<{ attachmentId: string }> },
) {
  return runApiHandler(async () => {
    const { attachmentId } = await params;

    const auth = await authenticateRequestSafe(request, {
      applySessionRateLimit: false,
    });
    if (auth instanceof Response) return auth;

    const canViewVendors = hasPermission(
      auth.permissions,
      PERMISSIONS.VENDORS_VIEW,
    );
    const canEditVendors = hasPermission(
      auth.permissions,
      PERMISSIONS.VENDORS_EDIT,
    );
    const canManageTrustCenter = hasPermission(
      auth.permissions,
      PERMISSIONS.TRUSTCENTER_MANAGE,
    );
    if (!canViewVendors && !canEditVendors && !canManageTrustCenter) {
      return apiError("Forbidden", 403);
    }

    const attachment = await getAttachment(attachmentId);
    if (!attachment) {
      return apiError("Attachment not found", 404);
    }

    const allowed =
      attachment.entityType === "TrustCenterDocument"
        ? canManageTrustCenter
        : VENDOR_ENTITY_TYPES.has(attachment.entityType) &&
          (canViewVendors || canEditVendors);
    if (!allowed) {
      return apiError("Attachment not found", 404);
    }

    try {
      const file = await storage.read(attachment.storageKey);
      if (!file) {
        return apiError("File not found", 404);
      }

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
          Vary: "Cookie",
        },
      });
    } catch (error) {
      console.error(
        `Error reading attachment ${attachmentId}:`,
        error instanceof Error ? error.message : String(error),
      );
      return apiError("Error reading file", 500);
    }
  });
}
