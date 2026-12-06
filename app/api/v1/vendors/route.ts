import { authenticateRequest, authResultHasPermission } from "@/lib/api-auth";
import { apiError, runApiHandler } from "@/lib/api-response";
import { PERMISSIONS } from "@/lib/permissions";
import { listVendors } from "@/lib/db/vendors";

export async function GET(request: Request) {
  return runApiHandler(async () => {
    const auth = await authenticateRequest(request);
    if (!auth) {
      return apiError("Unauthorized", 401);
    }
    if (!authResultHasPermission(auth, PERMISSIONS.VENDORS_VIEW)) {
      return apiError("Forbidden", 403);
    }

    const { searchParams } = new URL(request.url);
    const { vendors, totalCount, page, pageSize } = await listVendors({
      query: searchParams.get("query") ?? undefined,
      tier: searchParams.get("tier") ?? undefined,
      tag: searchParams.get("tag") ?? undefined,
      externalId: searchParams.get("externalId") ?? undefined,
      page: parseInt(searchParams.get("page") ?? "1", 10) || 1,
      pageSize: parseInt(searchParams.get("pageSize") ?? "25", 10) || 25,
    });

    return Response.json({
      entries: vendors.map((vendor) => ({
        id: vendor.id,
        name: vendor.name,
        externalId: vendor.externalId,
        contactName: vendor.contactName,
        contactEmail: vendor.contactEmail,
        tier: vendor.tier,
        website: vendor.website,
        tags: vendor.tags ?? [],
        overallScore: vendor.overallScore,
        lastAssessedAt: vendor.lastAssessedAt,
        assessmentCount: vendor._count.assessments,
      })),
      page,
      pageSize,
      totalCount,
    });
  });
}
