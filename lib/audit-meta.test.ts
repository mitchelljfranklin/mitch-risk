import { describe, expect, it } from "vitest";

import {
  auditActionLabel,
  buildAuditCsv,
  buildAuditMetaSections,
  formatAuditMetaRows,
  type AuditMetaTranslator,
} from "./audit-meta";

const translator: AuditMetaTranslator = Object.assign(
  (key: string, values?: Record<string, string | number>) => {
    switch (key) {
      case "Admin.audit.emptyValue":
        return "—";
      case "Admin.audit.deleted":
        return "Deleted";
      case "Admin.audit.yes":
        return "Yes";
      case "Admin.audit.no":
        return "No";
      case "Admin.audit.date":
        return "Date";
      case "Admin.audit.user":
        return "User";
      case "Admin.audit.action":
        return "Action";
      case "Admin.audit.entity":
        return "Entity";
      case "Admin.audit.details":
        return "Details";
      case "Admin.audit.client":
        return "Client";
      case "Admin.audit.note":
        return `Note: ${values?.note}`;
      case "Admin.audit.statusLabel":
        return `Status: ${values?.status}`;
      case "Admin.audit.permissionsAdded":
        return `Added ${values?.count} permissions`;
      case "Admin.audit.permissionsRemoved":
        return `Removed ${values?.count} permissions`;
      case "Admin.audit.loginProvider":
        return `Provider: ${values?.provider}`;
      case "Admin.audit.loginIp":
        return `IP address: ${values?.ip}`;
      case "Admin.audit.loginUserAgent":
        return `Browser: ${values?.userAgent}`;
      case "Admin.audit.attachmentLabel":
        return `Attachment: ${values?.name}`;
      case "Admin.audit.viaResetLink":
        return "Via password reset link";
      case "Admin.audit.loginBreakGlass":
        return "Break-glass login";
      default:
        return key;
    }
  },
  { has: () => false },
);

describe("buildAuditMetaSections", () => {
  it("puts login provider, IP and browser in the client section", () => {
    const sections = buildAuditMetaSections(
      {
        provider: "credentials",
        ip: "203.0.113.10",
        userAgent: "Mozilla/5.0",
      },
      translator,
    );

    expect(sections.details).toEqual([]);
    expect(formatAuditMetaRows(sections.client)).toBe(
      "Provider: credentials; IP address: 203.0.113.10; Browser: Mozilla/5.0",
    );
  });

  it("renders changed fields and attachments in the details section", () => {
    const sections = buildAuditMetaSections(
      {
        changes: ["name", "attachment"],
        values: { name: { from: "Old name", to: "New name" } },
        fileName: "report.pdf",
      },
      translator,
    );

    expect(formatAuditMetaRows(sections.details)).toBe(
      "Name: Old name → New name; Attachment: report.pdf",
    );
    expect(sections.details[0].segments[0]).toEqual({
      text: "Name",
      emphasis: true,
    });
    expect(sections.client).toEqual([]);
  });

  it("does not repeat an attachment that is already a change", () => {
    const sections = buildAuditMetaSections(
      { changes: ["attachment"], fileName: "report.pdf" },
      translator,
    );

    expect(sections.details).toHaveLength(1);
    expect(formatAuditMetaRows(sections.details)).toBe(
      "Attachment: report.pdf",
    );
  });

  it("renders notes and a status that was not one of the changes", () => {
    const sections = buildAuditMetaSections(
      { note: "Called the vendor", status: "OPEN" },
      translator,
    );

    expect(formatAuditMetaRows(sections.details)).toBe(
      "Note: Called the vendor; Status: OPEN",
    );
  });

  it("keeps permission counts visible with the full list as a title", () => {
    const sections = buildAuditMetaSections(
      { addedPermissions: ["vendors:view", "vendors:create"] },
      translator,
    );

    expect(formatAuditMetaRows(sections.details)).toBe("Added 2 permissions");
    expect(sections.details[0].title).toBe("vendors:view, vendors:create");
  });

  it("renders API attribution and external ID metadata", () => {
    const sections = buildAuditMetaSections(
      { via: "api", apiKeyId: "key-1", externalId: "ERP-1" },
      translator,
    );
    expect(formatAuditMetaRows(sections.details)).toBe(
      "Admin.audit.viaApi; External ID: ERP-1",
    );
  });

  it("renders password reset link attribution", () => {
    const sections = buildAuditMetaSections({ via: "reset_link" }, translator);
    expect(formatAuditMetaRows(sections.details)).toBe(
      "Via password reset link",
    );
  });

  it("renders the break-glass login indicator in the client section", () => {
    const sections = buildAuditMetaSections(
      {
        provider: "credentials",
        ip: "203.0.113.10",
        userAgent: "Mozilla/5.0",
        breakGlass: true,
      },
      translator,
    );
    expect(formatAuditMetaRows(sections.client)).toBe(
      "Provider: credentials; Break-glass login; IP address: 203.0.113.10; Browser: Mozilla/5.0",
    );
  });

  it("handles array and empty meta", () => {
    expect(
      formatAuditMetaRows(
        buildAuditMetaSections(["a", "b"], translator).details,
      ),
    ).toBe("a, b");
    expect(buildAuditMetaSections(null, translator)).toEqual({
      details: [],
      client: [],
    });
    expect(buildAuditMetaSections("", translator)).toEqual({
      details: [],
      client: [],
    });
  });
});

describe("auditActionLabel", () => {
  it("prefers the translated label and falls back to the built-in map", () => {
    const spanish: AuditMetaTranslator = Object.assign(
      (key: string) =>
        key === "Admin.audit.actions.LOGIN" ? "Inicio de sesión" : key,
      { has: (key: string) => key === "Admin.audit.actions.LOGIN" },
    );

    expect(auditActionLabel("LOGIN", spanish)).toBe("Inicio de sesión");
    expect(auditActionLabel("CREATE_VENDOR", translator)).toBe(
      "Created vendor",
    );
    expect(auditActionLabel("CUSTOM_ACTION", translator)).toBe("CUSTOM_ACTION");
  });
});

describe("buildAuditCsv", () => {
  const loginEntry = {
    action: "LOGIN",
    entityType: "User",
    entityId: "user-1",
    entityName: "Alex Admin",
    meta: {
      provider: "credentials",
      ip: "203.0.113.10",
      userAgent: "Mozilla/5.0",
    },
    createdAt: new Date("2026-06-15T10:00:00.000Z"),
    user: { name: "Alex Admin" },
  };

  it("writes the visible columns with quoted values", () => {
    const [header, row] = buildAuditCsv([loginEntry], translator).split("\n");

    expect(header).toBe('"Date","User","Action","Entity","Details","Client"');
    expect(row).toBe(
      '"2026-06-15T10:00:00.000Z","Alex Admin","Login","Alex Admin","—","Provider: credentials; IP address: 203.0.113.10; Browser: Mozilla/5.0"',
    );
  });

  it("falls back to the entity type and the empty placeholder", () => {
    const csv = buildAuditCsv(
      [{ ...loginEntry, entityId: null, entityName: null, meta: null }],
      translator,
    );
    const [, row] = csv.split("\n");

    expect(row).toContain('"User"');
    expect(row).toContain('"—"');
  });

  it("labels a missing entity record as deleted", () => {
    const csv = buildAuditCsv(
      [{ ...loginEntry, entityName: null }],
      translator,
    );

    expect(csv).toContain('"Deleted"');
  });

  it("keeps each record on one line and guards formulas", () => {
    const csv = buildAuditCsv(
      [
        {
          ...loginEntry,
          user: { name: "=cmd" },
          meta: { note: "line one\nline two" },
        },
      ],
      translator,
    );

    expect(csv.split("\n")).toHaveLength(2);
    expect(csv).toContain("line one line two");
    expect(csv).toContain(`"'=cmd"`);
  });

  it("includes the full permission keys for role changes", () => {
    const csv = buildAuditCsv(
      [
        {
          ...loginEntry,
          action: "UPDATE_ROLE",
          entityType: "Role",
          entityId: "role-1",
          entityName: "Reviewer",
          meta: {
            addedPermissions: ["vendors:view", "vendors:create"],
            removedPermissions: ["users:manage"],
          },
        },
      ],
      translator,
    );

    expect(csv).toContain("Added 2 permissions (vendors:view, vendors:create)");
    expect(csv).toContain("Removed 1 permissions (users:manage)");
  });
});
