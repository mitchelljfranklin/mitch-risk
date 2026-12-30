import { authenticateRequest, authResultHasPermission } from "@/lib/api-auth";
import { apiError, runApiHandler } from "@/lib/api-response";
import { buildContentDisposition } from "@/lib/content-disposition";
import { PERMISSIONS } from "@/lib/permissions";
import { getVendorProfile } from "@/lib/db/compliance";
import { listAllFindingsForReport } from "@/lib/db/findings";
import { getVendorForExport } from "@/lib/db/vendors";
import { getScoringSettings } from "@/lib/settings";
import { buildVendorExportCsv } from "@/lib/vendor-export";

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
    const vendor = await getVendorForExport(vendorId);
    if (!vendor) {
      return apiError("Not found", 404);
    }

    const includeAssessmentData = authResultHasPermission(
      auth,
      PERMISSIONS.ASSESSMENTS_VIEW,
    );
    const [profile, findings, scoringSettings] = await Promise.all([
      includeAssessmentData
        ? getVendorProfile(vendorId)
        : Promise.resolve(null),
      includeAssessmentData
        ? listAllFindingsForReport({ vendorId })
        : Promise.resolve([]),
      getScoringSettings(),
    ]);

    const csv = buildVendorExportCsv({
      vendor,
      profile,
      findings,
      thresholds: scoringSettings.ragThresholds,
      includeAssessmentData,
    });

    return new Response(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": buildContentDisposition(
          `${vendor.name.replaceAll(" ", "-")}.csv`,
        ),
      },
    });
  });
}
