"use server";

import { type FindingStatus } from "../../prisma/generated/prisma/client";
import { getTranslations } from "next-intl/server";

import { requirePermission } from "@/lib/auth";
import { PERMISSIONS } from "@/lib/permissions";
import {
  FindingStatusConflictError,
  getFinding,
  updateFindingStatusWithOutcome,
  updateFindingStatuses,
} from "@/lib/db/findings";
import { logAudit, AUDIT_ACTIONS } from "@/lib/db/audit";
import {
  auditChangesMeta,
  auditChangeValues,
  truncateAuditText,
} from "@/lib/audit-changes";
import { getField } from "@/lib/utils";
import { FINDING_STATUSES } from "@/lib/schemas/assessment";
import {
  findingBulkIdsSchema,
  findingResolutionNoteSchema,
} from "@/lib/schemas/findings";
import { dispatchWebhook } from "@/lib/webhooks";

export type FindingStatusResult = { ok: boolean; message: string } | undefined;

export async function updateFindingStatusAction(
  _previousState: FindingStatusResult,
  formData: FormData,
): Promise<FindingStatusResult> {
  const user = await requirePermission(PERMISSIONS.ASSESSMENTS_REVIEW);
  const translations = await getTranslations(
    "Assessments.detail.findingStatus",
  );

  const findingId = getField(formData, "findingId");
  const status = getField(formData, "status");
  const hasResolutionNote = formData.has("resolutionNote");
  const resolutionNote = hasResolutionNote
    ? getField(formData, "resolutionNote")
    : undefined;

  if (!findingId || !FINDING_STATUSES.includes(status as FindingStatus)) {
    return { ok: false, message: translations("invalid") };
  }
  if (
    resolutionNote !== undefined &&
    !findingResolutionNoteSchema.safeParse(resolutionNote).success
  ) {
    return { ok: false, message: translations("invalid") };
  }

  const beforeFinding = await getFinding(findingId);
  if (!beforeFinding) {
    return { ok: false, message: translations("invalid") };
  }

  let outcome: Awaited<ReturnType<typeof updateFindingStatusWithOutcome>>;
  try {
    outcome = await updateFindingStatusWithOutcome({
      findingId,
      status: status as FindingStatus,
      resolutionNote,
      resolvedById: user.id,
    });
  } catch (error: unknown) {
    if (error instanceof FindingStatusConflictError) {
      return { ok: false, message: translations("invalid") };
    }
    throw error;
  }

  const changeMeta = outcome.statusChanged
    ? auditChangesMeta(
        ["status"],
        auditChangeValues(
          { status: outcome.previousStatus },
          { status: outcome.finding.status },
          ["status"],
        ),
      )
    : undefined;
  const normalizedNote = resolutionNote?.trim();
  const auditMeta = {
    ...(outcome.statusChanged ? { status: outcome.finding.status } : {}),
    ...(normalizedNote
      ? { resolutionNote: truncateAuditText(normalizedNote) }
      : {}),
    ...(changeMeta ?? {}),
  };
  await logAudit(
    user.id,
    AUDIT_ACTIONS.UPDATE_FINDING,
    "Finding",
    findingId,
    auditMeta,
  );

  if (outcome.transitionedToResolved) {
    void dispatchWebhook("FINDING_RESOLVED", {
      findingId,
      severity: outcome.finding.severity,
      status: outcome.finding.status,
      resolutionNote: outcome.finding.resolutionNote ?? undefined,
      assessmentId: outcome.finding.assessmentId,
    }).catch((error: unknown) => {
      console.error(
        "Failed to dispatch finding-resolved webhook:",
        error instanceof Error ? error.message : String(error),
      );
    });
  }

  return { ok: true, message: translations("saved") };
}

export type BulkFindingsResult = { ok: boolean; message: string } | undefined;

export async function bulkUpdateFindingStatusesAction(
  _previousState: BulkFindingsResult,
  formData: FormData,
): Promise<BulkFindingsResult> {
  const user = await requirePermission(PERMISSIONS.ASSESSMENTS_REVIEW);
  const translations = await getTranslations("RiskRegister.bulk");

  const rawIds = getField(formData, "findingIds");
  const status = getField(formData, "status");
  const hasResolutionNote = formData.has("resolutionNote");
  const resolutionNote = hasResolutionNote
    ? getField(formData, "resolutionNote")
    : undefined;

  if (!FINDING_STATUSES.includes(status as FindingStatus)) {
    return { ok: false, message: translations("errors.invalidStatus") };
  }
  if (
    resolutionNote !== undefined &&
    !findingResolutionNoteSchema.safeParse(resolutionNote).success
  ) {
    return { ok: false, message: translations("errors.invalidSelection") };
  }

  let parsedFindingIds: unknown;
  try {
    parsedFindingIds = JSON.parse(rawIds);
  } catch {
    return { ok: false, message: translations("errors.invalidSelection") };
  }
  if (Array.isArray(parsedFindingIds) && parsedFindingIds.length === 0) {
    return { ok: false, message: translations("errors.noFindings") };
  }
  const idsResult = findingBulkIdsSchema.safeParse(parsedFindingIds);
  if (!idsResult.success) {
    return { ok: false, message: translations("errors.invalidSelection") };
  }
  const uniqueFindingIds = [...new Set(idsResult.data)];
  let outcomes: Awaited<ReturnType<typeof updateFindingStatuses>>;
  try {
    outcomes = await updateFindingStatuses(
      uniqueFindingIds.map((findingId) => ({
        findingId,
        status: status as FindingStatus,
        resolutionNote,
        resolvedById: user.id,
      })),
    );
  } catch (error: unknown) {
    if (error instanceof FindingStatusConflictError) {
      return { ok: false, message: translations("errors.conflict") };
    }
    throw error;
  }
  const missingCount = uniqueFindingIds.length - outcomes.length;

  for (const outcome of outcomes) {
    const changeMeta = outcome.statusChanged
      ? auditChangesMeta(
          ["status"],
          auditChangeValues(
            { status: outcome.previousStatus },
            { status: outcome.finding.status },
            ["status"],
          ),
        )
      : undefined;
    const normalizedNote = resolutionNote?.trim();
    const auditMeta = {
      ...(outcome.statusChanged ? { status: outcome.finding.status } : {}),
      ...(normalizedNote
        ? { resolutionNote: truncateAuditText(normalizedNote) }
        : {}),
      ...(changeMeta ?? {}),
    };
    await logAudit(
      user.id,
      AUDIT_ACTIONS.UPDATE_FINDING,
      "Finding",
      outcome.finding.id,
      auditMeta,
    );
  }

  for (const outcome of outcomes) {
    if (!outcome.transitionedToResolved) {
      continue;
    }
    void dispatchWebhook("FINDING_RESOLVED", {
      findingId: outcome.finding.id,
      severity: outcome.finding.severity,
      status: outcome.finding.status,
      resolutionNote: outcome.finding.resolutionNote ?? undefined,
      assessmentId: outcome.finding.assessmentId,
    }).catch((error: unknown) => {
      console.error(
        "Failed to dispatch finding-resolved webhook:",
        error instanceof Error ? error.message : String(error),
      );
    });
  }

  const updatedCount = outcomes.length;
  const updatedMessage = translations("errors.updated", {
    count: updatedCount,
  });
  const missingNote =
    missingCount > 0
      ? ` ${translations("errors.alreadyRemoved", { count: missingCount })}`
      : "";
  return {
    ok: true,
    message: `${updatedMessage}${missingNote}`,
  };
}
