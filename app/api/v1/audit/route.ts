import { createTranslator } from "next-intl";

import { authenticateRequest, authResultHasPermission } from "@/lib/api-auth";
import { apiError, runApiHandler } from "@/lib/api-response";
import { PERMISSIONS } from "@/lib/permissions";
import { AUDIT_ACTION_LABELS, listAuditLogs } from "@/lib/db/audit";
import { buildAuditCsv, type AuditMetaTranslator } from "@/lib/audit-meta";
import { loadMessages } from "@/lib/i18n/messages";
import { CSV_BOM } from "@/lib/utils";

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
      const english = createTranslator({
        locale: "en",
        messages: await loadMessages("en"),
      });
      const translations: AuditMetaTranslator = Object.assign(
        (key: string, values?: Record<string, string | number>) =>
          english(key as never, values as never),
        { has: (key: string) => english.has(key as never) },
      );
      const csv = buildAuditCsv(entries, translations);
      // The BOM keeps Excel from decoding the UTF-8 body as ANSI.
      return new Response(`${CSV_BOM}${csv}`, {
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
