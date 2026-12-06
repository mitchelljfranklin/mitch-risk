import { describe, expect, it } from "vitest";

import {
  auditChangesMeta,
  auditFieldLabel,
  auditValuesEqual,
  changedAuditFields,
} from "@/lib/audit-changes";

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

describe("auditChangesMeta", () => {
  it("omits empty change lists", () => {
    expect(auditChangesMeta([])).toBeUndefined();
    expect(auditChangesMeta(["name"])).toEqual({ changes: ["name"] });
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
