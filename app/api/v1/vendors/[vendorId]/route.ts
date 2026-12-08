import { authenticateRequest, authResultHasPermission } from "@/lib/api-auth";
import { logApiAudit } from "@/lib/api-audit";
import { apiError, runApiHandler } from "@/lib/api-response";
import { PERMISSIONS } from "@/lib/permissions";
import { Prisma } from "../../../../../prisma/generated/prisma/client";
import { getVendor, updateVendor, deleteVendor } from "@/lib/db/vendors";
import { AUDIT_ACTIONS } from "@/lib/db/audit";
import { getVendorProfile } from "@/lib/db/compliance";
import { getCustomerResponsibilityCompliance } from "@/lib/db/customer-responsibility";
import { vendorSchema } from "@/lib/schemas/vendor";
import { buildVendorDetailResponse } from "@/lib/api/vendor-detail";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ vendorId: string }> },
) {
  return runApiHandler(async () => {
    const auth = await authenticateRequest(request);
    if (!auth) {
      return apiError("Unauthorized", 401);
    }
    if (!authResultHasPermission(auth, PERMISSIONS.VENDORS_VIEW)) {
      return apiError("Forbidden", 403);
    }

    const { vendorId } = await params;
    const vendor = await getVendor(vendorId);
    if (!vendor) {
      return apiError("Not found", 404);
    }

    const [profile, responsibilityCompliance] = await Promise.all([
      getVendorProfile(vendorId),
      getCustomerResponsibilityCompliance(vendorId),
    ]);

    return Response.json(
      buildVendorDetailResponse(vendor, profile, responsibilityCompliance),
    );
  });
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ vendorId: string }> },
) {
  return runApiHandler(async () => {
    const auth = await authenticateRequest(request);
    if (!auth) return apiError("Unauthorized", 401);
    if (!authResultHasPermission(auth, PERMISSIONS.VENDORS_EDIT))
      return apiError("Forbidden", 403);

    const { vendorId } = await params;
    const existing = await getVendor(vendorId);
    if (!existing) return apiError("Not found", 404);

    let data: unknown;
    try {
      data = await request.json();
    } catch {
      return apiError("Invalid JSON body.", 400);
    }
    if (!data || typeof data !== "object" || Array.isArray(data))
      return apiError("Invalid vendor structure.", 400);

    const record = data as Record<string, unknown>;
    const parsed = vendorSchema.safeParse({
      name: record.name !== undefined ? (record.name ?? "") : existing.name,
      externalId:
        record.externalId !== undefined
          ? (record.externalId ?? "")
          : (existing.externalId ?? ""),
      contactName:
        record.contactName !== undefined
          ? (record.contactName ?? "")
          : (existing.contactName ?? ""),
      contactEmail:
        record.contactEmail !== undefined
          ? (record.contactEmail ?? "")
          : existing.contactEmail,
      tier:
        record.tier !== undefined ? (record.tier ?? "") : (existing.tier ?? ""),
      website:
        record.website !== undefined
          ? (record.website ?? "")
          : (existing.website ?? ""),
      notes:
        record.notes !== undefined
          ? (record.notes ?? "")
          : (existing.notes ?? ""),
      serviceDescription:
        record.serviceDescription !== undefined
          ? (record.serviceDescription ?? "")
          : (existing.serviceDescription ?? ""),
      dataSensitivity:
        record.dataSensitivity !== undefined
          ? (record.dataSensitivity ?? "")
          : (existing.dataSensitivity ?? ""),
      contractRenewalDate:
        record.contractRenewalDate !== undefined
          ? (record.contractRenewalDate ?? "")
          : existing.contractRenewalDate
            ? existing.contractRenewalDate.toISOString().slice(0, 10)
            : "",
      contractValue:
        record.contractValue !== undefined
          ? (record.contractValue ?? "")
          : (existing.contractValue ?? ""),
      geographicRisk:
        record.geographicRisk !== undefined
          ? (record.geographicRisk ?? "")
          : (existing.geographicRisk ?? ""),
      tags: Array.isArray(record.tags) ? record.tags : (existing.tags ?? []),
      ownerId:
        record.ownerId !== undefined
          ? (record.ownerId ?? "")
          : (existing.ownerId ?? ""),
    });

    if (!parsed.success) return apiError("Invalid vendor data.", 400);

    try {
      const updated = await updateVendor(vendorId, parsed.data);
      await logApiAudit(auth, AUDIT_ACTIONS.UPDATE_VENDOR, "Vendor", vendorId);
      return Response.json(updated);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        return apiError("A vendor with this external ID already exists.", 409);
      }
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2003"
      ) {
        return apiError("Owner not found.", 400);
      }
      throw error;
    }
  });
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ vendorId: string }> },
) {
  return runApiHandler(async () => {
    const auth = await authenticateRequest(_request);
    if (!auth) return apiError("Unauthorized", 401);
    if (!authResultHasPermission(auth, PERMISSIONS.VENDORS_DELETE))
      return apiError("Forbidden", 403);

    const { vendorId } = await params;
    const existing = await getVendor(vendorId);
    if (!existing) return apiError("Not found", 404);

    await deleteVendor(vendorId);
    await logApiAudit(auth, AUDIT_ACTIONS.DELETE_VENDOR, "Vendor", vendorId);
    return Response.json({ deleted: true });
  });
}
