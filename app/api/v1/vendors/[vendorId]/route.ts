import { authenticateRequest, authResultHasPermission } from "@/lib/api-auth";
import { logApiAudit } from "@/lib/api-audit";
import { apiError, runApiHandler } from "@/lib/api-response";
import { readJsonBodyWithinLimit } from "@/lib/request-body";
import { PERMISSIONS } from "@/lib/permissions";
import { Prisma } from "../../../../../prisma/generated/prisma/client";
import {
  getVendor,
  getVendorAuditSnapshot,
  updateVendor,
  deleteVendor,
} from "@/lib/db/vendors";
import { AUDIT_ACTIONS } from "@/lib/db/audit";
import { getVendorProfile } from "@/lib/db/compliance";
import { getCustomerResponsibilityCompliance } from "@/lib/db/customer-responsibility";
import { getAssignableUser } from "@/lib/db/users";
import { listAttachments } from "@/lib/db/certifications";
import { type VendorInput, vendorUpdateSchema } from "@/lib/schemas/vendor";
import { buildVendorDetailResponse } from "@/lib/api/vendor-detail";
import {
  VENDOR_AUDIT_FIELDS,
  auditChangeValues,
  auditChangesMeta,
  changedAuditFields,
} from "@/lib/audit-changes";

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

    const [profile, responsibilityCompliance, attachments] = await Promise.all([
      getVendorProfile(vendorId),
      getCustomerResponsibilityCompliance(vendorId),
      listAttachments("Vendor", vendorId),
    ]);

    return Response.json(
      buildVendorDetailResponse(vendor, profile, responsibilityCompliance, {
        includeAssessmentData: authResultHasPermission(
          auth,
          PERMISSIONS.ASSESSMENTS_VIEW,
        ),
        attachments,
      }),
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

    const body = await readJsonBodyWithinLimit(request, 64 * 1024);
    if (!body.ok) {
      return apiError("Invalid JSON body.", 400);
    }
    const data = body.data;
    if (!data || typeof data !== "object" || Array.isArray(data))
      return apiError("Invalid vendor structure.", 400);

    const record = data as Record<string, unknown>;
    const hasField = (field: string): boolean =>
      Object.prototype.hasOwnProperty.call(record, field);
    const patch: Record<string, unknown> = {};
    for (const field of [
      "name",
      "externalId",
      "contactName",
      "contactEmail",
      "tier",
      "website",
      "notes",
      "serviceDescription",
      "dataSensitivity",
      "contractRenewalDate",
      "contractValue",
      "geographicRisk",
      "ownerId",
    ]) {
      if (hasField(field)) {
        patch[field] = record[field] ?? "";
      }
    }
    if (hasField("tags")) {
      patch.tags = record.tags;
    }

    const parsed = vendorUpdateSchema.safeParse(patch);
    if (!parsed.success) return apiError("Invalid vendor data.", 400);

    const existingRenewalDate = existing.contractRenewalDate
      ? existing.contractRenewalDate.toISOString().slice(0, 10)
      : "";
    const updateData: VendorInput = {
      name: parsed.data.name ?? existing.name,
      externalId: parsed.data.externalId ?? existing.externalId ?? "",
      contactName: parsed.data.contactName ?? existing.contactName ?? "",
      contactEmail: parsed.data.contactEmail ?? existing.contactEmail,
      tier: parsed.data.tier ?? existing.tier ?? "",
      website: parsed.data.website ?? existing.website ?? "",
      notes: parsed.data.notes ?? existing.notes ?? "",
      serviceDescription:
        parsed.data.serviceDescription ?? existing.serviceDescription ?? "",
      dataSensitivity:
        parsed.data.dataSensitivity ?? existing.dataSensitivity ?? "",
      contractRenewalDate:
        parsed.data.contractRenewalDate !== undefined
          ? parsed.data.contractRenewalDate
          : existingRenewalDate,
      contractValue: parsed.data.contractValue ?? existing.contractValue ?? "",
      geographicRisk:
        parsed.data.geographicRisk ?? existing.geographicRisk ?? "",
      tags: parsed.data.tags ?? existing.tags ?? [],
      ownerId: parsed.data.ownerId ?? existing.ownerId ?? "",
    };
    const ownerChanged = updateData.ownerId !== (existing.ownerId ?? "");
    if (
      updateData.ownerId &&
      ownerChanged &&
      !(await getAssignableUser(updateData.ownerId))
    ) {
      return apiError("Owner not found.", 400);
    }

    const includeAssessmentData = authResultHasPermission(
      auth,
      PERMISSIONS.ASSESSMENTS_VIEW,
    );
    try {
      const before = await getVendorAuditSnapshot(vendorId);
      const updated = await updateVendor(vendorId, updateData);
      const beforeValues = (before ?? {}) as unknown as Record<string, unknown>;
      const afterValues = updateData as unknown as Record<string, unknown>;
      const changes = before
        ? changedAuditFields(beforeValues, afterValues, VENDOR_AUDIT_FIELDS)
        : [...VENDOR_AUDIT_FIELDS];
      const meta = auditChangesMeta(
        changes,
        auditChangeValues(beforeValues, afterValues, changes),
      );
      if (meta) {
        await logApiAudit(
          auth,
          AUDIT_ACTIONS.UPDATE_VENDOR,
          "Vendor",
          vendorId,
          meta,
        );
      }
      return Response.json({
        ...updated,
        overallScore: includeAssessmentData ? updated.overallScore : null,
        lastAssessedAt: includeAssessmentData ? updated.lastAssessedAt : null,
      });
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
    await logApiAudit(
      auth,
      AUDIT_ACTIONS.DELETE_VENDOR,
      "Vendor",
      vendorId,
      undefined,
      existing.name,
    );
    return Response.json({ deleted: true });
  });
}
