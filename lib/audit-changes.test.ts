import { describe, expect, it } from "vitest";

import englishMessages from "../messages/en.json";
import {
  AUDIT_FIELD_TRANSLATION_KEYS,
  auditChangesMeta,
  auditChangeValues,
  auditFieldLabel,
  auditFieldTranslationKeys,
  auditValuesEqual,
  changedAuditFields,
} from "@/lib/audit-changes";
import { EMAIL_TEMPLATE_DEFINITIONS } from "@/lib/settings/email-templates";

function catalogHasKey(key: string): boolean {
  let node: unknown = englishMessages;
  for (const part of key.split(".")) {
    if (typeof node !== "object" || node === null || !(part in node)) {
      return false;
    }
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === "string" && node.length > 0;
}

describe("audit value comparison", () => {
  it("treats empty forms as equal to null", () => {
    expect(auditValuesEqual("", null)).toBe(true);
    expect(auditValuesEqual(undefined, null)).toBe(true);
    expect(auditValuesEqual("", "value")).toBe(false);
  });

  it("compares date-only values", () => {
    expect(
      auditValuesEqual(new Date("2026-01-02T15:00:00.000Z"), "2026-01-02"),
    ).toBe(true);
    expect(
      auditValuesEqual(new Date("2026-01-02T15:00:00.000Z"), "2026-01-03"),
    ).toBe(false);
  });

  it("treats string arrays as sets", () => {
    expect(auditValuesEqual(["b", "a"], ["a", "b"])).toBe(true);
    expect(auditValuesEqual(["a"], ["a", "b"])).toBe(false);
    expect(auditValuesEqual([], null)).toBe(true);
  });
});

describe("changedAuditFields", () => {
  it("returns only the fields that changed", () => {
    const before = {
      name: "Acme",
      website: "https://acme.example",
      notes: null,
      tags: ["one", "two"],
      contractRenewalDate: new Date("2026-01-02T00:00:00.000Z"),
    };
    const after = {
      name: "Acme Ltd",
      website: "https://acme.example",
      notes: "Updated",
      tags: ["two", "one"],
      contractRenewalDate: "2026-01-02",
    };

    expect(
      changedAuditFields(before, after, [
        "name",
        "website",
        "notes",
        "tags",
        "contractRenewalDate",
      ]),
    ).toEqual(["name", "notes"]);
  });

  it("returns an empty list for an unchanged object", () => {
    expect(
      changedAuditFields(
        { status: "OPEN", notes: null },
        { status: "OPEN", notes: "" },
        ["status", "notes"],
      ),
    ).toEqual([]);
  });
});

describe("auditChangeValues", () => {
  it("records before and after values for safe fields", () => {
    expect(
      auditChangeValues(
        { name: "Acme", contractRenewalDate: new Date("2026-01-02") },
        { name: "Acme Ltd", contractRenewalDate: "2026-02-03" },
        ["name", "contractRenewalDate"],
      ),
    ).toEqual({
      name: { from: "Acme", to: "Acme Ltd" },
      contractRenewalDate: { from: "2026-01-02", to: "2026-02-03" },
    });
  });

  it("redacts sensitive or unbounded fields", () => {
    expect(
      auditChangeValues(
        { password: "old", permissions: ["vendors:view"], attachment: "a" },
        { password: "new", permissions: ["roles:view"], attachment: "b" },
        ["password", "permissions", "attachment"],
      ),
    ).toBeUndefined();
  });

  it("normalizes empty values, arrays and long strings", () => {
    const longValue = "x".repeat(250);
    expect(
      auditChangeValues(
        { notes: "", tags: ["b", "a"], description: longValue },
        { notes: "Added", tags: [], description: "Short" },
        ["notes", "tags", "description"],
      ),
    ).toEqual({
      notes: { from: null, to: "Added" },
      tags: { from: "a, b", to: null },
      description: { from: `${"x".repeat(200)}…`, to: "Short" },
    });
  });
});

describe("auditChangesMeta", () => {
  it("omits empty change lists", () => {
    expect(auditChangesMeta([])).toBeUndefined();
    expect(auditChangesMeta(["name"])).toEqual({ changes: ["name"] });
  });

  it("includes values when present", () => {
    expect(
      auditChangesMeta(["name"], { name: { from: "Acme", to: "Acme Ltd" } }),
    ).toEqual({
      changes: ["name"],
      values: { name: { from: "Acme", to: "Acme Ltd" } },
    });
  });
});

describe("auditFieldLabel", () => {
  it("uses readable labels for known fields", () => {
    expect(auditFieldLabel("externalId")).toBe("External ID");
    expect(auditFieldLabel("dataSensitivity")).toBe("Data sensitivity");
    expect(auditFieldLabel("contractRenewalDate")).toBe(
      "Contract renewal date",
    );
  });

  it("humanises unknown camelCase fields", () => {
    expect(auditFieldLabel("someCustomField")).toBe("Some custom field");
  });
});

describe("auditFieldTranslationKeys", () => {
  it("maps known entity and settings fields", () => {
    expect(auditFieldTranslationKeys("contactName")).toEqual([
      "Vendors.form.contactName",
    ]);
    expect(auditFieldTranslationKeys("reminderOffsetDays")).toEqual([
      "Admin.scheduling.reminderLabel",
    ]);
  });

  it("maps email template subject and body fields generically", () => {
    expect(auditFieldTranslationKeys("inviteSubject")).toEqual([
      "Admin.templates.subject",
    ]);
    expect(auditFieldTranslationKeys("reminderBody")).toEqual([
      "Admin.templates.body",
    ]);
  });

  it("returns no keys for unknown fields", () => {
    expect(auditFieldTranslationKeys("someCustomField")).toEqual([]);
  });

  it("maps every known translation key to an existing English message", () => {
    for (const keys of Object.values(AUDIT_FIELD_TRANSLATION_KEYS)) {
      for (const key of keys) {
        expect(catalogHasKey(key), key).toBe(true);
      }
    }
    for (const definition of EMAIL_TEMPLATE_DEFINITIONS) {
      for (const field of [
        definition.subjectField,
        definition.bodyField,
      ] as const) {
        for (const key of auditFieldTranslationKeys(field)) {
          expect(catalogHasKey(key), key).toBe(true);
        }
      }
    }
  });
});
