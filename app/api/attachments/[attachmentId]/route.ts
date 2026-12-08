import { authenticateRequestSafe } from "@/lib/api-auth-safe";
import { apiError } from "@/lib/api-response";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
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
  const { attachmentId } = await params;

  const auth = await authenticateRequestSafe(request);
  if (auth instanceof Response) return auth;

  const canViewVendors = hasPermission(
    auth.permissions,
    PERMISSIONS.VENDORS_VIEW,
  );
  const canManageTrustCenter = hasPermission(
    auth.permissions,
    PERMISSIONS.TRUSTCENTER_MANAGE,
  );
  if (!canViewVendors && !canManageTrustCenter) {
    return apiError("Forbidden", 403);
  }

  const attachment = await prisma.attachment.findUnique({
    where: { id: attachmentId },
  });
  if (!attachment) {
    return new Response("Attachment not found", { status: 404 });
  }

  const allowed =
    attachment.entityType === "TrustCenterDocument"
      ? canManageTrustCenter
      : VENDOR_ENTITY_TYPES.has(attachment.entityType) && canViewVendors;
  if (!allowed) {
    return new Response("Attachment not found", { status: 404 });
  }

  try {
    const file = await storage.read(attachment.storageKey);
    if (!file) {
      return new Response("File not found", { status: 404 });
    }

    const isInline = INLINE_SAFE_MIME_TYPES.includes(attachment.mimeType);

    return new Response(new Uint8Array(file), {
      headers: {
        "Content-Type": isInline
          ? attachment.mimeType
          : "application/octet-stream",
        "Content-Disposition": isInline
          ? "inline"
          : `attachment; filename="${encodeURIComponent(attachment.fileName)}"`,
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
    return new Response("Error reading file", { status: 500 });
  }
}
