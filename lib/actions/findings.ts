"use server";

import { type FindingStatus } from "../../prisma/generated/prisma/client";
import { getTranslations } from "next-intl/server";

import { requirePermission } from "@/lib/auth";
import { PERMISSIONS } from "@/lib/permissions";
import { updateFindingStatus, getFinding } from "@/lib/db/findings";
import { logAudit, AUDIT_ACTIONS } from "@/lib/db/audit";
import {
  auditChangesMeta,
  auditChangeValues,
  truncateAuditText,
} from "@/lib/audit-changes";
import { getField } from "@/lib/utils";
import { FINDING_STATUSES } from "@/lib/schemas/assessment";
import { prisma } from "@/lib/prisma";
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
  const resolutionNote = getField(formData, "resolutionNote") || undefined;

  if (!findingId || !FINDING_STATUSES.includes(status as FindingStatus)) {
    return { ok: false, message: translations("invalid") };
  }

  const beforeFinding = await getFinding(findingId);
  if (!beforeFinding) {
    return { ok: false, message: translations("invalid") };
  }

  await updateFindingStatus({
    findingId,
    status: status as FindingStatus,
    resolutionNote,
    resolvedById: user.id,
  });

  const statusChanged = beforeFinding.status !== status;
  const changeMeta = statusChanged
    ? auditChangesMeta(
        ["status"],
        auditChangeValues({ status: beforeFinding.status }, { status }, [
          "status",
        ]),
      )
    : undefined;
  const auditMeta = {
    ...(statusChanged ? { status } : {}),
    ...(resolutionNote
      ? { resolutionNote: truncateAuditText(resolutionNote) }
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

  if (status !== "OPEN") {
    dispatchWebhook("FINDING_RESOLVED", {
      findingId,
      severity: beforeFinding.severity,
      status,
      resolutionNote,
      assessmentId: beforeFinding.assessmentId,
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
  const resolutionNote = getField(formData, "resolutionNote") || undefined;

  if (!FINDING_STATUSES.includes(status as FindingStatus)) {
    return { ok: false, message: translations("errors.invalidStatus") };
  }

  let findingIds: string[] = [];
  try {
    findingIds = JSON.parse(rawIds);
  } catch {
    return { ok: false, message: translations("errors.invalidSelection") };
  }

  if (!Array.isArray(findingIds) || findingIds.length === 0) {
    return { ok: false, message: translations("errors.noFindings") };
  }

  // A concurrent delete (e.g. a rescore removing an auto-finding) must not
  // abort the whole batch — update what still exists and report the rest.
  const existingFindings = await prisma.finding.findMany({
    where: { id: { in: findingIds } },
    select: { id: true, status: true },
  });
  const existingIds = existingFindings.map((finding) => finding.id);
  const missingCount = findingIds.length - existingIds.length;

  await prisma.$transaction(
    existingIds.map((id) =>
      updateFindingStatus({
        findingId: id,
        status: status as FindingStatus,
        resolutionNote,
        resolvedById: user.id,
      }),
    ),
  );

  for (const finding of existingFindings) {
    const statusChanged = finding.status !== status;
    const changeMeta = statusChanged
      ? auditChangesMeta(
          ["status"],
          auditChangeValues({ status: finding.status }, { status }, ["status"]),
        )
      : undefined;
    const auditMeta = {
      ...(statusChanged ? { status } : {}),
      ...(resolutionNote
        ? { resolutionNote: truncateAuditText(resolutionNote) }
        : {}),
      ...(changeMeta ?? {}),
    };
    await logAudit(
      user.id,
      AUDIT_ACTIONS.UPDATE_FINDING,
      "Finding",
      finding.id,
      auditMeta,
    );
  }

  if (status !== "OPEN") {
    const resolvedFindings = await prisma.finding.findMany({
      where: { id: { in: existingIds } },
      select: { id: true, severity: true, assessmentId: true },
    });
    for (const finding of resolvedFindings) {
      dispatchWebhook("FINDING_RESOLVED", {
        findingId: finding.id,
        severity: finding.severity,
        status,
        resolutionNote,
        assessmentId: finding.assessmentId,
      });
    }
  }

  const updatedCount = existingIds.length;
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
