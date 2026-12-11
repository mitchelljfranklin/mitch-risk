import { describe, expect, it } from "vitest";

import {
  buildAuditMetaSections,
  formatAuditMetaRows,
  type AuditMetaTranslator,
} from "./audit-meta";

const translator: AuditMetaTranslator = Object.assign(
  (key: string, values?: Record<string, string | number>) => {
    switch (key) {
      case "Admin.audit.emptyValue":
        return "—";
      case "Admin.audit.yes":
        return "Yes";
      case "Admin.audit.no":
        return "No";
      case "Admin.audit.loginProvider":
        return `Provider: ${values?.provider}`;
      case "Admin.audit.loginIp":
        return `IP address: ${values?.ip}`;
      case "Admin.audit.loginUserAgent":
        return `Browser: ${values?.userAgent}`;
      case "Admin.audit.attachmentLabel":
        return `Attachment: ${values?.name}`;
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

  it("keeps permission counts visible with the full list as a title", () => {
    const sections = buildAuditMetaSections(
      { addedPermissions: ["vendors:view", "vendors:create"] },
      translator,
    );

    expect(sections.details[0].title).toBe("vendors:view, vendors:create");
    expect(formatAuditMetaRows(sections.details)).toContain("Admin.audit");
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
  });
});
