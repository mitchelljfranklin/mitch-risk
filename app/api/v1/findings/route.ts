import { authenticateRequest, authResultHasPermission } from "@/lib/api-auth";
import { apiError, runApiHandler } from "@/lib/api-response";
import { PERMISSIONS } from "@/lib/permissions";
import { listFindings } from "@/lib/db/findings";
import { parseFindingsApiFilters } from "@/lib/schemas/list-filters";

export async function GET(request: Request) {
  return runApiHandler(async () => {
    const auth = await authenticateRequest(request);
    if (!auth) return apiError("Unauthorized", 401);
    if (!authResultHasPermission(auth, PERMISSIONS.ASSESSMENTS_VIEW))
      return apiError("Forbidden", 403);

    const { searchParams } = new URL(request.url);
    const filters = parseFindingsApiFilters({
      status: searchParams.get("status"),
      severity: searchParams.get("severity"),
      vendorId: searchParams.get("vendorId"),
      sort: searchParams.get("sort"),
      page: searchParams.get("page"),
      pageSize: searchParams.get("pageSize"),
    });

    const { findings, totalCount, page, pageSize } =
      await listFindings(filters);

    return Response.json({ entries: findings, page, pageSize, totalCount });
  });
}
