import { type FindingStatus } from "../../../../../prisma/generated/prisma/client";
import { authenticateRequest, authResultHasPermission } from "@/lib/api-auth";
import { logApiAudit } from "@/lib/api-audit";
import { apiError, runApiHandler } from "@/lib/api-response";
import { readJsonBodyWithinLimit } from "@/lib/request-body";
import { PERMISSIONS } from "@/lib/permissions";
import { AUDIT_ACTIONS } from "@/lib/db/audit";
import { findingStatusUpdateSchema } from "@/lib/schemas/findings";
import {
  FindingStatusConflictError,
  getFinding,
  updateFindingStatusWithOutcome,
} from "@/lib/db/findings";
import { dispatchWebhook } from "@/lib/webhooks";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ findingId: string }> },
) {
  return runApiHandler(async () => {
    const auth = await authenticateRequest(request);
    if (!auth) return apiError("Unauthorized", 401);
    if (!authResultHasPermission(auth, PERMISSIONS.ASSESSMENTS_REVIEW))
      return apiError("Forbidden", 403);

    const { findingId } = await params;
    const finding = await getFinding(findingId);
    if (!finding) return apiError("Not found", 404);

    if (finding.status !== "OPEN")
      return apiError("Invalid status transition.", 400);

    const body = await readJsonBodyWithinLimit(request, 16 * 1024);
    if (!body.ok) {
      return apiError("Invalid JSON body.", 400);
    }

    const parsed = findingStatusUpdateSchema.safeParse(body.data);
    if (!parsed.success) {
      const statusInvalid = parsed.error.issues.some(
        (issue) => issue.path[0] === "status",
      );
      return apiError(
        statusInvalid
          ? "Invalid status. Must be REMEDIATED or RISK_ACCEPTED."
          : "Invalid request body.",
        400,
      );
    }

    const { status, resolutionNote } = parsed.data;
    const resolvedById = auth.userId ?? null;

    let outcome;
    try {
      outcome = await updateFindingStatusWithOutcome({
        findingId,
        status: status as FindingStatus,
        resolutionNote,
        resolvedById,
        expectedStatus: "OPEN",
      });
    } catch (error: unknown) {
      if (error instanceof FindingStatusConflictError) {
        return apiError("Invalid status transition.", 400);
      }
      throw error;
    }
    if (!outcome) {
      return apiError("Not found", 404);
    }
    const updated = outcome.finding;

    await logApiAudit(
      auth,
      AUDIT_ACTIONS.UPDATE_FINDING,
      "Finding",
      findingId,
      { status: updated.status },
    );

    if (outcome.transitionedToResolved) {
      void dispatchWebhook("FINDING_RESOLVED", {
        findingId,
        severity: updated.severity,
        status: updated.status,
        resolutionNote: updated.resolutionNote ?? undefined,
        assessmentId: updated.assessmentId,
      }).catch((error: unknown) => {
        console.error(
          "Failed to dispatch finding-resolved webhook:",
          error instanceof Error ? error.message : String(error),
        );
      });
    }

    return Response.json({
      id: updated.id,
      title: updated.title,
      status: updated.status,
      severity: updated.severity,
      resolutionNote: updated.resolutionNote,
      resolvedAt: updated.resolvedAt,
    });
  });
}
