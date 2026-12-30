import { authenticateRequest, authResultHasPermission } from "@/lib/api-auth";
import { apiError, runApiHandler } from "@/lib/api-response";
import { PERMISSIONS } from "@/lib/permissions";
import { listVendors } from "@/lib/db/vendors";
import { parseVendorApiFilters } from "@/lib/schemas/list-filters";
import { vendorSortAllowed } from "@/lib/schemas/vendor";

export async function GET(request: Request) {
  return runApiHandler(async () => {
    const auth = await authenticateRequest(request);
    if (!auth) {
      return apiError("Unauthorized", 401);
    }
    if (!authResultHasPermission(auth, PERMISSIONS.VENDORS_VIEW)) {
      return apiError("Forbidden", 403);
    }

    const includeAssessmentData = authResultHasPermission(
      auth,
      PERMISSIONS.ASSESSMENTS_VIEW,
    );
    const { searchParams } = new URL(request.url);
    const parsedFilters = parseVendorApiFilters({
      query: searchParams.get("query"),
      tier: searchParams.get("tier"),
      tag: searchParams.get("tag"),
      externalId: searchParams.get("externalId"),
      sort: searchParams.get("sort"),
      page: searchParams.get("page"),
      pageSize: searchParams.get("pageSize"),
    });
    const filters = {
      ...parsedFilters,
      sort: vendorSortAllowed(parsedFilters.sort, includeAssessmentData),
    };
    const { vendors, totalCount, page, pageSize } = await listVendors(filters);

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
        overallScore: includeAssessmentData ? vendor.overallScore : null,
        lastAssessedAt: includeAssessmentData ? vendor.lastAssessedAt : null,
        assessmentCount: includeAssessmentData ? vendor._count.assessments : 0,
      })),
      page,
      pageSize,
      totalCount,
    });
  });
}
