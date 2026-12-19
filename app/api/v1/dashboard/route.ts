import { authenticateRequest, authResultHasPermission } from "@/lib/api-auth";
import { apiError, runApiHandler } from "@/lib/api-response";
import { PERMISSIONS } from "@/lib/permissions";
import { getDashboardData } from "@/lib/db/compliance";
import { getPortfolioResponsibilitySummary } from "@/lib/db/customer-responsibility";

export async function GET(request: Request) {
  return runApiHandler(async () => {
    const auth = await authenticateRequest(request);
    if (!auth) return apiError("Unauthorized", 401);
    if (!authResultHasPermission(auth, PERMISSIONS.VENDORS_VIEW))
      return apiError("Forbidden", 403);

    void request;
    const includeFailedEmails = authResultHasPermission(
      auth,
      PERMISSIONS.SETTINGS_MANAGE,
    );
    const includeAssessmentData = authResultHasPermission(
      auth,
      PERMISSIONS.ASSESSMENTS_VIEW,
    );
    const [data, responsibilitySummary] = await Promise.all([
      getDashboardData({
        includeFailedEmails,
        includeAssessmentAttentionLists: includeAssessmentData,
        includeAssessmentData,
      }),
      getPortfolioResponsibilitySummary(),
    ]);
    return Response.json({
      ...data,
      customerResponsibilitySummary: responsibilitySummary,
    });
  });
}
