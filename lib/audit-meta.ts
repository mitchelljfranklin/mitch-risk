import type { Prisma } from "../prisma/generated/prisma/client";

import {
  auditFieldLabel,
  auditFieldTranslationKeys,
} from "@/lib/audit-changes";
import { AUDIT_ACTION_LABELS } from "@/lib/db/audit-types";
import { csvEscape } from "@/lib/utils";

export type AuditMetaTranslator = {
  (key: string, values?: Record<string, string | number>): string;
  has: (key: string) => boolean;
};

export type AuditMetaSegment = {
  text: string;
  emphasis?: boolean;
};

export type AuditMetaRow = {
  key: string;
  segments: AuditMetaSegment[];
  title?: string;
  breakAll?: boolean;
};

export type AuditMetaSections = {
  details: AuditMetaRow[];
  client: AuditMetaRow[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function formatAuditMetaRows(rows: AuditMetaRow[]): string {
  return rows
    .map((row) => row.segments.map((segment) => segment.text).join(""))
    .join("; ");
}

function formatAuditMetaRowsForCsv(rows: AuditMetaRow[]): string {
  return rows
    .map((row) => {
      const text = row.segments.map((segment) => segment.text).join("");
      return row.title ? `${text} (${row.title})` : text;
    })
    .join("; ");
}

export function auditActionLabel(
  action: string,
  translations: AuditMetaTranslator,
): string {
  const key = `Admin.audit.actions.${action}`;
  return translations.has(key)
    ? translations(key)
    : (AUDIT_ACTION_LABELS[action] ?? action);
}

export type AuditCsvEntry = {
  action: string;
  entityType: string | null;
  entityId: string | null;
  entityName: string | null;
  meta: Prisma.JsonValue | null;
  createdAt: Date;
  user: { name: string };
};

function toCsvCell(value: string): string {
  return csvEscape(value.replace(/\r?\n/g, " "));
}

export function buildAuditCsv(
  entries: AuditCsvEntry[],
  translations: AuditMetaTranslator,
): string {
  const header = ["date", "user", "action", "entity", "details", "client"]
    .map((key) => toCsvCell(translations(`Admin.audit.${key}`)))
    .join(",");
  const rows = entries.map((entry) => {
    const { details, client } = buildAuditMetaSections(
      entry.meta,
      translations,
    );
    const entity =
      entry.entityId && entry.entityType
        ? (entry.entityName ?? translations("Admin.audit.deleted"))
        : (entry.entityType ?? translations("Admin.audit.emptyValue"));

    return [
      entry.createdAt.toISOString(),
      entry.user.name,
      auditActionLabel(entry.action, translations),
      entity,
      formatAuditMetaRowsForCsv(details) ||
        translations("Admin.audit.emptyValue"),
      formatAuditMetaRowsForCsv(client) ||
        translations("Admin.audit.emptyValue"),
    ]
      .map(toCsvCell)
      .join(",");
  });

  return [header, ...rows].join("\n");
}
export function buildAuditMetaSections(
  meta: Prisma.JsonValue | null,
  translations: AuditMetaTranslator,
): AuditMetaSections {
  const details: AuditMetaRow[] = [];
  const client: AuditMetaRow[] = [];

  if (meta === null || meta === undefined) {
    return { details, client };
  }
  if (Array.isArray(meta)) {
    const text = meta.map(String).join(", ");
    if (text) {
      details.push({
        key: "raw",
        segments: [{ text }],
      });
    }
    return { details, client };
  }
  if (!isRecord(meta)) {
    const text = String(meta);
    if (text) {
      details.push({ key: "raw", segments: [{ text }] });
    }
    return { details, client };
  }

  const fieldLabel = (field: string): string => {
    for (const key of auditFieldTranslationKeys(field)) {
      if (translations.has(key)) {
        return translations(key);
      }
    }
    return auditFieldLabel(field);
  };

  const valueLabel = (value: unknown): string => {
    if (value === null || value === undefined) {
      return translations("Admin.audit.emptyValue");
    }
    if (typeof value === "boolean") {
      return translations(value ? "Admin.audit.yes" : "Admin.audit.no");
    }
    return String(value);
  };

  const changes = Array.isArray(meta.changes) ? meta.changes.map(String) : [];
  const values = isRecord(meta.values) ? meta.values : {};

  for (const field of changes) {
    const attachmentName =
      field === "attachment" && typeof meta.fileName === "string"
        ? meta.fileName
        : null;
    if (attachmentName) {
      details.push({
        key: `change-${field}`,
        segments: [
          {
            text: translations("Admin.audit.attachmentLabel", {
              name: attachmentName,
            }),
          },
        ],
      });
      continue;
    }

    const change = Object.hasOwn(values, field) ? values[field] : undefined;
    if (isRecord(change)) {
      details.push({
        key: `change-${field}`,
        segments: [
          { text: fieldLabel(field), emphasis: true },
          {
            text: `: ${valueLabel(change.from)} → ${valueLabel(change.to)}`,
          },
        ],
      });
      continue;
    }
    details.push({
      key: `change-${field}`,
      segments: [{ text: fieldLabel(field), emphasis: true }],
    });
  }

  if (typeof meta.decision === "string") {
    const key = `Admin.audit.decisions.${meta.decision}`;
    details.push({
      key: "decision",
      segments: [
        {
          text: translations.has(key)
            ? translations(key)
            : meta.decision.toLowerCase(),
        },
      ],
    });
  }
  if (typeof meta.note === "string" && meta.note) {
    details.push({
      key: "note",
      segments: [
        { text: translations("Admin.audit.note", { note: meta.note }) },
      ],
    });
  }
  if (typeof meta.resolutionNote === "string" && meta.resolutionNote) {
    details.push({
      key: "resolution",
      segments: [
        {
          text: translations("Admin.audit.resolutionNote", {
            note: meta.resolutionNote,
          }),
        },
      ],
    });
  }
  if (
    typeof meta.fileName === "string" &&
    meta.fileName &&
    !changes.includes("attachment")
  ) {
    details.push({
      key: "file",
      segments: [
        {
          text: translations("Admin.audit.attachmentLabel", {
            name: meta.fileName,
          }),
        },
      ],
    });
  }
  if (typeof meta.visibility === "string" && typeof meta.excerpt === "string") {
    const visibilityKey = `Admin.audit.visibilities.${meta.visibility}`;
    const visibility = translations.has(visibilityKey)
      ? translations(visibilityKey)
      : meta.visibility.toLowerCase();
    details.push({
      key: "comment",
      segments: [
        {
          text: translations("Admin.audit.commentLabel", {
            visibility,
            excerpt: meta.excerpt,
          }),
        },
      ],
    });
  }
  if (typeof meta.status === "string" && !changes.includes("status")) {
    details.push({
      key: "status",
      segments: [
        {
          text: translations("Admin.audit.statusLabel", {
            status: meta.status,
          }),
        },
      ],
    });
  }
  if (
    Array.isArray(meta.addedPermissions) &&
    meta.addedPermissions.length > 0
  ) {
    details.push({
      key: "addedPermissions",
      title: meta.addedPermissions.map(String).join(", "),
      segments: [
        {
          text: translations("Admin.audit.permissionsAdded", {
            count: meta.addedPermissions.length,
          }),
        },
      ],
    });
  }
  if (
    Array.isArray(meta.removedPermissions) &&
    meta.removedPermissions.length > 0
  ) {
    details.push({
      key: "removedPermissions",
      title: meta.removedPermissions.map(String).join(", "),
      segments: [
        {
          text: translations("Admin.audit.permissionsRemoved", {
            count: meta.removedPermissions.length,
          }),
        },
      ],
    });
  }
  if (typeof meta.change === "string") {
    const key = `Admin.audit.changes.${meta.change}`;
    details.push({
      key: "change",
      segments: [
        {
          text: translations.has(key)
            ? translations(key)
            : meta.change.replace(/_/g, " "),
        },
      ],
    });
  }
  if (typeof meta.newRole === "string") {
    details.push({
      key: "newRole",
      segments: [
        {
          text: translations("Admin.audit.newRole", { role: meta.newRole }),
        },
      ],
    });
  }
  if (typeof meta.version === "string" && meta.version) {
    details.push({
      key: "version",
      segments: [
        {
          text: translations("Admin.audit.versionLabel", {
            version: meta.version,
          }),
        },
      ],
    });
  }
  if (typeof meta.message === "string" && meta.message) {
    details.push({
      key: "message",
      segments: [{ text: meta.message }],
    });
  }
  if (meta.via === "api") {
    const keyId =
      typeof meta.apiKeyId === "string" && meta.apiKeyId
        ? meta.apiKeyId
        : translations("Admin.audit.emptyValue");
    details.push({
      key: "via",
      segments: [
        {
          text: translations("Admin.audit.viaApi", { keyId }),
        },
      ],
    });
  }
  if (meta.via === "reset_link") {
    details.push({
      key: "via",
      segments: [
        {
          text: translations("Admin.audit.viaResetLink"),
        },
      ],
    });
  }
  if (typeof meta.externalId === "string" && meta.externalId) {
    details.push({
      key: "externalId",
      segments: [
        { text: fieldLabel("externalId"), emphasis: true },
        { text: `: ${meta.externalId}` },
      ],
    });
  }

  if (typeof meta.provider === "string" && meta.provider) {
    client.push({
      key: "provider",
      segments: [
        {
          text: translations("Admin.audit.loginProvider", {
            provider: meta.provider,
          }),
        },
      ],
    });
  }
  if (meta.breakGlass === true) {
    client.push({
      key: "breakGlass",
      segments: [
        {
          text: translations("Admin.audit.loginBreakGlass"),
        },
      ],
    });
  }
  if (typeof meta.ip === "string" && meta.ip) {
    client.push({
      key: "ip",
      segments: [
        {
          text: translations("Admin.audit.loginIp", { ip: meta.ip }),
        },
      ],
    });
  }
  if (typeof meta.userAgent === "string" && meta.userAgent) {
    client.push({
      key: "userAgent",
      breakAll: true,
      segments: [
        {
          text: translations("Admin.audit.loginUserAgent", {
            userAgent: meta.userAgent.slice(0, 120),
          }),
        },
      ],
    });
  }

  return { details, client };
}
