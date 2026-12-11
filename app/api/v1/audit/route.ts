import { getTranslations } from "next-intl/server";

import { authenticateRequest, authResultHasPermission } from "@/lib/api-auth";
import { apiError, runApiHandler } from "@/lib/api-response";
import { PERMISSIONS } from "@/lib/permissions";
import { AUDIT_ACTION_LABELS, listAuditLogs } from "@/lib/db/audit";
import { buildAuditMetaSections, formatAuditMetaRows } from "@/lib/audit-meta";
import { csvEscape } from "@/lib/utils";

export async function GET(request: Request) {
  return runApiHandler(async () => {
    const auth = await authenticateRequest(request);
    if (!auth) {
      return apiError("Unauthorized", 401);
    }
    if (!authResultHasPermission(auth, PERMISSIONS.AUDIT_VIEW)) {
      return apiError("Forbidden", 403);
    }

    const { searchParams } = new URL(request.url);
    const action = searchParams.get("action") ?? undefined;
    const userId = searchParams.get("userId") ?? undefined;
    const fromDate = searchParams.get("fromDate") ?? undefined;
    const toDate = searchParams.get("toDate") ?? undefined;
    const format = searchParams.get("format") ?? "json";
    const isCsv = format === "csv";
    const page = isCsv ? 1 : parseInt(searchParams.get("page") ?? "1", 10) || 1;
    const pageSize = isCsv
      ? 100_000
      : Math.min(parseInt(searchParams.get("pageSize") ?? "10", 10) || 10, 100);

    const result = await listAuditLogs({
      action,
      userId,
      fromDate,
      toDate,
      page,
      pageSize,
    });
    const { entries, totalCount } = result;

    if (format === "csv") {
      const translations = await getTranslations();
      const header = [
        translations("Admin.audit.date"),
        translations("Admin.audit.user"),
        translations("Admin.audit.action"),
        translations("Admin.audit.entity"),
        translations("Admin.audit.details"),
        translations("Admin.audit.client"),
      ]
        .map((value) => csvEscape(value))
        .join(",");
      const rows = entries.map((log) => {
        const { details, client } = buildAuditMetaSections(
          log.meta,
          translations,
        );
        const entity =
          log.entityId && log.entityType
            ? (log.entityName ?? translations("Admin.audit.deleted"))
            : (log.entityType ?? translations("Admin.audit.emptyValue"));

        return [
          log.createdAt.toISOString(),
          log.user.name,
          AUDIT_ACTION_LABELS[log.action] ?? log.action,
          entity,
          formatAuditMetaRows(details) ||
            translations("Admin.audit.emptyValue"),
          formatAuditMetaRows(client) || translations("Admin.audit.emptyValue"),
        ]
          .map((value) => csvEscape(value))
          .join(",");
      });
      const csv = [header, ...rows].join("\n");
      return new Response(csv, {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="audit-export.csv"`,
        },
      });
    }

    return Response.json({
      entries: entries.map((log) => ({
        id: log.id,
        action: log.action,
        actionLabel: AUDIT_ACTION_LABELS[log.action] ?? log.action,
        userName: log.user.name,
        entityType: log.entityType,
        entityId: log.entityId,
        entityName: log.entityName,
        meta: log.meta,
        createdAt: log.createdAt,
      })),
      page: result.page,
      pageSize: result.pageSize,
      totalCount,
    });
  });
}
