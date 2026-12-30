import { authenticateRequest, authResultHasPermission } from "@/lib/api-auth";
import { logApiAudit } from "@/lib/api-audit";
import { apiError, runApiHandler } from "@/lib/api-response";
import { readJsonBodyWithinLimit } from "@/lib/request-body";
import { PERMISSIONS } from "@/lib/permissions";
import { AUDIT_ACTIONS } from "@/lib/db/audit";
import { createVendor } from "@/lib/db/vendors";
import { getAssignableUser } from "@/lib/db/users";
import { Prisma } from "../../../../../prisma/generated/prisma/client";
import { vendorSchema } from "@/lib/schemas/vendor";

export async function POST(request: Request) {
  return runApiHandler(async () => {
    const auth = await authenticateRequest(request);
    if (!auth) {
      return apiError("Unauthorized", 401);
    }
    if (!authResultHasPermission(auth, PERMISSIONS.VENDORS_CREATE)) {
      return apiError("Forbidden", 403);
    }

    const body = await readJsonBodyWithinLimit(request, 256 * 1024);
    if (!body.ok) {
      return apiError("Invalid JSON body.", 400);
    }
    const data = body.data;

    if (!data || typeof data !== "object" || Array.isArray(data)) {
      return apiError("Invalid vendor structure.", 400);
    }

    const record = data as Record<string, unknown>;
    const parsed = vendorSchema.safeParse({
      name: record.name ?? "",
      externalId: record.externalId ?? "",
      contactName: record.contactName ?? "",
      contactEmail: record.contactEmail ?? "",
      tier: record.tier ?? "",
      website: record.website ?? "",
      notes: record.notes ?? "",
      serviceDescription: record.serviceDescription ?? "",
      dataSensitivity: record.dataSensitivity ?? "",
      contractRenewalDate: record.contractRenewalDate ?? "",
      contractValue: record.contractValue ?? "",
      geographicRisk: record.geographicRisk ?? "",
      tags: record.tags ?? [],
      ownerId: record.ownerId ?? "",
    });

    if (!parsed.success) {
      return apiError("Invalid vendor data.", 400);
    }
    if (
      parsed.data.ownerId &&
      !(await getAssignableUser(parsed.data.ownerId))
    ) {
      return apiError("Owner not found.", 400);
    }

    try {
      const vendor = await createVendor(parsed.data);
      await logApiAudit(
        auth,
        AUDIT_ACTIONS.IMPORT_VENDOR,
        "Vendor",
        vendor.id,
        {
          externalId: vendor.externalId ?? null,
        },
      );
      return Response.json(vendor, { status: 201 });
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
