import { type Prisma } from "../../prisma/generated/prisma/client";

import { prisma } from "@/lib/prisma";
import { parseFilterDate } from "@/lib/filter-values";
import { endOfUtcDay, utcDayStartOf } from "@/lib/calendar-dates";
import { webhookEndpointDisplayName } from "@/lib/webhook-redaction";
import {
  clampPageToTotal,
  normalisePage,
  normalisePageSize,
} from "@/lib/pagination";

import {
  type AuditLogFilters,
  type AuditLogResult,
  type AuditLogEntry,
} from "./audit-types";

export {
  type AuditLogFilters,
  type AuditLogResult,
  type AuditLogEntry,
  AUDIT_ACTION_LABELS,
} from "./audit-types";

export function logAudit(
  userId: string | null,
  action: string,
  entityType?: string,
  entityId?: string,
  meta?: Prisma.InputJsonValue,
  entityName?: string,
): Promise<{ id: string }> {
  return resolveAuditEntityName(entityType, entityId, entityName).then(
    (snapshotName) =>
      prisma.auditLog.create({
        data: {
          userId,
          action,
          entityType,
          entityId,
          entityName: snapshotName,
          meta,
        },
        select: { id: true },
      }),
  );
}

export type LatestSettingUpdate = {
  createdAt: Date;
  userName: string | null;
};

export async function getLatestSettingUpdate(
  entityId: string,
): Promise<LatestSettingUpdate | null> {
  const row = await prisma.auditLog.findFirst({
    where: {
      action: AUDIT_ACTIONS.UPDATE_SETTINGS,
      entityType: "Setting",
      entityId,
    },
    select: {
      createdAt: true,
      user: { select: { name: true } },
    },
    orderBy: { createdAt: "desc" },
  });
  if (!row) return null;
  return { createdAt: row.createdAt, userName: row.user?.name ?? null };
}

async function resolveAuditEntityName(
  entityType?: string,
  entityId?: string,
  explicitName?: string,
): Promise<string | null> {
  if (explicitName) {
    return explicitName;
  }
  if (!entityType || !entityId) {
    return null;
  }
  try {
    const names = await resolveEntityNames([{ entityType, entityId }]);
    return names.get(entityType)?.get(entityId) ?? null;
  } catch (error: unknown) {
    console.error(
      "[audit] entity name snapshot failed:",
      error instanceof Error ? error.message : String(error),
    );
    return null;
  }
}

const DEFAULT_AUDIT_PAGE_SIZE = 10;

export async function listAuditLogs(
  filters?: AuditLogFilters,
): Promise<AuditLogResult> {
  const where: Prisma.AuditLogWhereInput = {};

  if (filters?.action) {
    where.action = filters.action;
  }

  if (filters?.userId) {
    where.userId = filters.userId;
  }

  const fromDate = parseFilterDate(filters?.fromDate);
  if (fromDate) {
    where.createdAt = {
      ...((where.createdAt as Prisma.DateTimeFilter) ?? {}),
      gte: fromDate,
    };
  }

  const toDate = parseFilterDate(filters?.toDate);
  if (toDate) {
    const endOfDay = endOfUtcDay(utcDayStartOf(toDate));
    if (!where.createdAt) {
      where.createdAt = { lte: endOfDay };
    } else {
      (where.createdAt as Prisma.DateTimeFilter).lte = endOfDay;
    }
  }

  let page = normalisePage(filters?.page);
  const pageSize = normalisePageSize(
    filters?.pageSize,
    DEFAULT_AUDIT_PAGE_SIZE,
    100000,
  );
  const findPage = (pageNumber: number) =>
    prisma.auditLog.findMany({
      where,
      take: pageSize,
      skip: (pageNumber - 1) * pageSize,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      include: { user: { select: { id: true, name: true } } },
    });

  const [initialRows, totalCount] = await Promise.all([
    findPage(page),
    prisma.auditLog.count({ where }),
  ]);
  let rows = initialRows;

  if (rows.length === 0 && totalCount > 0) {
    page = clampPageToTotal(page, pageSize, totalCount);
    rows = await findPage(page);
  }

  const entityNames = await resolveEntityNames(rows);

  const entries: AuditLogEntry[] = rows.map((row) => {
    const resolvedName =
      entityNames.get(row.entityType ?? "")?.get(row.entityId ?? "") ?? null;
    const entityType = row.entityType ?? null;
    const meta = (row.meta as Prisma.JsonValue) ?? null;
    const fallbackName =
      entityType && !RESOLVED_ENTITY_TYPES.has(entityType)
        ? humaniseEntityType(entityType)
        : null;
    const entityName =
      row.entityName ?? resolvedName ?? metaEntityName(meta) ?? fallbackName;

    return {
      id: row.id,
      action: row.action,
      entityType,
      entityId: row.entityId,
      entityName,
      entityExists: resolvedName !== null,
      meta,
      createdAt: row.createdAt,
      user: row.user ?? { id: "", name: "Deleted user" },
    };
  });

  return { entries, totalCount, page, pageSize };
}

// Entity types resolveEntityNames knows about. A row whose type is here but
// whose name came back empty means the entity was deleted — the UI shows
// "Deleted". A row with an unresolvable type (e.g. a future action logging a
// new entity kind) falls back to a humanised type label instead of a false
// "Deleted".
const RESOLVED_ENTITY_TYPES = new Set([
  "Vendor",
  "Assessment",
  "Template",
  "VendorCertification",
  "Framework",
  "User",
  "Role",
  "Finding",
  "ApiKey",
  "Setting",
  "Settings",
  "Webhook",
  "NotificationLog",
  "Control",
  "CustomerResponsibilityAction",
  "Response",
  "TrustCenter",
]);

function humaniseEntityType(type: string): string {
  return type
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2");
}

function metaEntityName(meta: Prisma.JsonValue | null): string | null {
  if (!meta || typeof meta !== "object" || Array.isArray(meta)) {
    return null;
  }
  const record = meta as Record<string, unknown>;
  for (const key of [
    "name",
    "title",
    "email",
    "url",
    "fileName",
    "controlTitle",
    "subject",
  ]) {
    const value = record[key];
    if (typeof value === "string" && value.trim().length > 0) {
      return value;
    }
  }
  return null;
}

// Settings saves log the tab key ("trustcenter", "scheduling", …) as the
// entityId — humanise it into a readable name for the audit table.
function humaniseSettingKey(key: string): string {
  const labels: Record<string, string> = {
    general: "General",
    appearance: "Appearance",
    email: "Email",
    "email-tracking": "Email tracking",
    scoring: "Scoring",
    scheduling: "Scheduling",
    limits: "Limits",
    storage: "Storage",
    sso: "SSO",
    api: "API",
    webhooks: "Webhooks",
    audit: "Audit log",
    trustcenter: "Trust center",
    users: "Users",
    roles: "Roles",
  };
  return (
    labels[key] ??
    key.charAt(0).toUpperCase() + key.slice(1).replace(/[-_]/g, " ")
  );
}

async function resolveEntityNames(
  rows: { entityType: string | null; entityId: string | null }[],
): Promise<Map<string, Map<string, string>>> {
  const byType = new Map<string, string[]>();

  for (const row of rows) {
    if (!row.entityType || !row.entityId) continue;
    const list = byType.get(row.entityType) ?? [];
    list.push(row.entityId);
    byType.set(row.entityType, list);
  }

  const result = new Map<string, Map<string, string>>();

  await Promise.all(
    [...byType.entries()].map(async ([type, ids]) => {
      const uniqueIds = [...new Set(ids)];
      const map = new Map<string, string>();

      try {
        if (type === "Vendor") {
          const vendors = await prisma.vendor.findMany({
            where: { id: { in: uniqueIds } },
            select: { id: true, name: true },
          });
          for (const vendor of vendors) map.set(vendor.id, vendor.name);
        } else if (type === "Assessment") {
          const assessments = await prisma.assessment.findMany({
            where: { id: { in: uniqueIds } },
            select: { id: true, title: true },
          });
          for (const assessment of assessments)
            map.set(assessment.id, assessment.title);
        } else if (type === "Template") {
          const templates = await prisma.template.findMany({
            where: { id: { in: uniqueIds } },
            select: { id: true, name: true },
          });
          for (const template of templates) map.set(template.id, template.name);
        } else if (type === "VendorCertification") {
          const certs = await prisma.vendorCertification.findMany({
            where: { id: { in: uniqueIds } },
            select: { id: true, name: true },
          });
          for (const cert of certs) map.set(cert.id, cert.name);
        } else if (type === "Framework") {
          const frameworks = await prisma.framework.findMany({
            where: { id: { in: uniqueIds } },
            select: { id: true, name: true },
          });
          for (const framework of frameworks)
            map.set(framework.id, framework.name);
        } else if (type === "User") {
          const users = await prisma.user.findMany({
            where: { id: { in: uniqueIds } },
            select: { id: true, name: true },
          });
          for (const user of users) {
            map.set(user.id, user.name ?? "Deleted user");
          }
        } else if (type === "Role") {
          const roles = await prisma.role.findMany({
            where: { id: { in: uniqueIds } },
            select: { id: true, name: true },
          });
          for (const role of roles) map.set(role.id, role.name);
        } else if (type === "Finding") {
          const findings = await prisma.finding.findMany({
            where: { id: { in: uniqueIds } },
            select: { id: true, title: true },
          });
          for (const finding of findings) map.set(finding.id, finding.title);
        } else if (type === "ApiKey") {
          const keys = await prisma.apiKey.findMany({
            where: { id: { in: uniqueIds } },
            select: { id: true, name: true },
          });
          for (const apiKey of keys) map.set(apiKey.id, apiKey.name);
        } else if (type === "Setting" || type === "Settings") {
          // Settings saves log the tab key as entityId (e.g. "trustcenter",
          // "scheduling") — the key itself is the readable name. "Settings"
          // is a legacy alias from the storage settings action.
          for (const id of uniqueIds) {
            map.set(id, humaniseSettingKey(id));
          }
        } else if (type === "Webhook") {
          const endpoints = await prisma.webhookEndpoint.findMany({
            where: { id: { in: uniqueIds } },
            select: { id: true, name: true },
          });
          for (const endpoint of endpoints) {
            map.set(endpoint.id, webhookEndpointDisplayName(endpoint.name));
          }
        } else if (type === "NotificationLog") {
          const logs = await prisma.notificationLog.findMany({
            where: { id: { in: uniqueIds } },
            select: { id: true, subject: true },
          });
          for (const log of logs) map.set(log.id, log.subject);
        } else if (type === "Control") {
          const controls = await prisma.control.findMany({
            where: { id: { in: uniqueIds } },
            select: { id: true, code: true, title: true },
          });
          for (const control of controls) {
            map.set(control.id, `${control.code} — ${control.title}`);
          }
        } else if (type === "CustomerResponsibilityAction") {
          const actions = await prisma.customerResponsibilityAction.findMany({
            where: { id: { in: uniqueIds } },
            select: { id: true, controlTitle: true },
          });
          for (const action of actions) map.set(action.id, action.controlTitle);
        } else if (type === "Response") {
          // A review decision targets an individual answer; the meaningful
          // name is the assessment it belongs to.
          const responses = await prisma.response.findMany({
            where: { id: { in: uniqueIds } },
            select: { id: true, assessment: { select: { title: true } } },
          });
          for (const response of responses) {
            map.set(response.id, response.assessment.title);
          }
        } else if (type === "TrustCenter") {
          // Trust center actions log one of four entity kinds under a single
          // entityType; resolve the display name from whichever table hits.
          const [badges, documents, subprocessors, sections] =
            await Promise.all([
              prisma.trustCenterBadge.findMany({
                where: { id: { in: uniqueIds } },
                select: { id: true, title: true },
              }),
              prisma.trustCenterDocument.findMany({
                where: { id: { in: uniqueIds } },
                select: { id: true, title: true },
              }),
              prisma.trustCenterSubprocessor.findMany({
                where: { id: { in: uniqueIds } },
                select: { id: true, name: true },
              }),
              prisma.trustCenterSection.findMany({
                where: { id: { in: uniqueIds } },
                select: { id: true, title: true },
              }),
            ]);
          for (const badge of badges) map.set(badge.id, badge.title);
          for (const document of documents)
            map.set(document.id, document.title);
          for (const subprocessor of subprocessors)
            map.set(subprocessor.id, subprocessor.name);
          for (const section of sections) map.set(section.id, section.title);
        }
      } catch (error: unknown) {
        console.error(
          "[audit] resolveEntityNames failed:",
          error instanceof Error ? error.message : String(error),
        );
        // entity type may have been deleted — just return no names
      }

      result.set(type, map);
    }),
  );

  return result;
}

export const AUDIT_ACTIONS = {
  LOGIN: "LOGIN",
  CREATE_ASSESSMENT: "CREATE_ASSESSMENT",
  UPDATE_ASSESSMENT: "UPDATE_ASSESSMENT",
  DELETE_ASSESSMENT: "DELETE_ASSESSMENT",
  SEND_ASSESSMENT: "SEND_ASSESSMENT",
  REVOKE_ASSESSMENT: "REVOKE_ASSESSMENT",
  EXTEND_ASSESSMENT: "EXTEND_ASSESSMENT",
  REGENERATE_ASSESSMENT: "REGENERATE_ASSESSMENT",
  SUBMIT_ASSESSMENT: "SUBMIT_ASSESSMENT",
  REVIEW_DECISION: "REVIEW_DECISION",
  ADD_COMMENT: "ADD_COMMENT",
  REOPEN_ASSESSMENT: "REOPEN_ASSESSMENT",
  FINALIZE_ASSESSMENT: "FINALIZE_ASSESSMENT",
  CREATE_VENDOR: "CREATE_VENDOR",
  UPDATE_VENDOR: "UPDATE_VENDOR",
  DELETE_VENDOR: "DELETE_VENDOR",
  IMPORT_VENDOR: "IMPORT_VENDOR",
  CREATE_TEMPLATE: "CREATE_TEMPLATE",
  UPDATE_TEMPLATE: "UPDATE_TEMPLATE",
  DELETE_TEMPLATE: "DELETE_TEMPLATE",
  PUBLISH_TEMPLATE: "PUBLISH_TEMPLATE",
  UNPUBLISH_TEMPLATE: "UNPUBLISH_TEMPLATE",
  CREATE_TEMPLATE_VERSION: "CREATE_TEMPLATE_VERSION",
  IMPORT_TEMPLATE: "IMPORT_TEMPLATE",
  CREATE_USER: "CREATE_USER",
  DISABLE_USER: "DISABLE_USER",
  ENABLE_USER: "ENABLE_USER",
  CHANGE_ROLE: "CHANGE_ROLE",
  RESET_PASSWORD: "RESET_PASSWORD",
  UPDATE_SETTINGS: "UPDATE_SETTINGS",
  API_KEY_CREATED: "API_KEY_CREATED",
  API_KEY_REVOKED: "API_KEY_REVOKED",
  API_KEY_ENABLED: "API_KEY_ENABLED",
  API_KEY_DELETED: "API_KEY_DELETED",
  CREATE_ROLE: "CREATE_ROLE",
  UPDATE_ROLE: "UPDATE_ROLE",
  DELETE_ROLE: "DELETE_ROLE",
  DUPLICATE_ROLE: "DUPLICATE_ROLE",
  DELETE_USER: "DELETE_USER",
  SEND_BACK_TO_VENDOR: "SEND_BACK_TO_VENDOR",
  REOPEN_REVIEW: "REOPEN_REVIEW",
  UPDATE_FINDING: "UPDATE_FINDING",
  DUPLICATE_TEMPLATE: "DUPLICATE_TEMPLATE",
  UPDATE_PROFILE: "UPDATE_PROFILE",
  CREATE_CERTIFICATION: "CREATE_CERTIFICATION",
  UPDATE_CERTIFICATION: "UPDATE_CERTIFICATION",
  DELETE_CERTIFICATION: "DELETE_CERTIFICATION",
  CREATE_FRAMEWORK: "CREATE_FRAMEWORK",
  UPDATE_RESPONSIBILITY_ACTION: "UPDATE_RESPONSIBILITY_ACTION",
  MARK_CONTROL_SHARED: "MARK_CONTROL_SHARED",
  UNMARK_CONTROL_SHARED: "UNMARK_CONTROL_SHARED",
  DELETE_FRAMEWORK: "DELETE_FRAMEWORK",
  RETRY_EMAIL_SEND: "RETRY_EMAIL_SEND",
  CREATE_WEBHOOK: "CREATE_WEBHOOK",
  DELETE_WEBHOOK: "DELETE_WEBHOOK",
  ENABLE_WEBHOOK: "ENABLE_WEBHOOK",
  DISABLE_WEBHOOK: "DISABLE_WEBHOOK",
  UPDATE_TRUST_CENTER: "UPDATE_TRUST_CENTER",
  DELETE_TRUST_CENTER: "DELETE_TRUST_CENTER",
  MOVE_TRUST_CENTER: "MOVE_TRUST_CENTER",
} as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[keyof typeof AUDIT_ACTIONS];

export function listAuditActions(): string[] {
  return Object.values(AUDIT_ACTIONS);
}
