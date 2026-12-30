import { describe, expect, it } from "vitest";

import {
  isValidVendorWebsiteUrl,
  vendorCsvRowSchema,
  vendorSchema,
  vendorSortAllowed,
  vendorUpdateSchema,
} from "@/lib/schemas/vendor";

function parseRow(row: Record<string, unknown>) {
  const result = vendorCsvRowSchema.safeParse(row);
  if (!result.success) throw new Error("expected row to parse");
  return result.data;
}

describe("vendorCsvRowSchema new columns", () => {
  it("normalises a valid data sensitivity to upper case", () => {
    const data = parseRow({
      name: "Acme",
      contactEmail: "a@example.test",
      dataSensitivity: "confidential",
    });
    expect(data.dataSensitivity).toBe("CONFIDENTIAL");
  });

  it("rejects an invalid data sensitivity", () => {
    const result = vendorCsvRowSchema.safeParse({
      name: "Acme",
      contactEmail: "a@example.test",
      dataSensitivity: "top-secret",
    });
    expect(result.success).toBe(false);
  });

  it("validates contact email and contract renewal dates", () => {
    expect(
      vendorCsvRowSchema.safeParse({
        name: "Acme",
        contactEmail: "not-an-email",
      }).success,
    ).toBe(false);
    expect(
      parseRow({
        name: "Acme",
        contactEmail: "a@example.test",
        contractRenewalDate: "2027-01-15",
      }).contractRenewalDate,
    ).toBe("2027-01-15");
    for (const invalidDate of [
      "not-a-date",
      "2026-02-31",
      "12/31/2026",
      "2026-01-01T10:00:00Z",
    ]) {
      expect(
        vendorCsvRowSchema.safeParse({
          name: "Acme",
          contactEmail: "a@example.test",
          contractRenewalDate: invalidDate,
        }).success,
      ).toBe(false);
    }
  });

  it("passes the service description through", () => {
    expect(
      parseRow({
        name: "Acme",
        contactEmail: "a@example.test",
        serviceDescription: "Cloud email hosting",
      }).serviceDescription,
    ).toBe("Cloud email hosting");
  });

  it("passes the external ID through", () => {
    expect(
      parseRow({
        name: "Acme",
        contactEmail: "a@example.test",
        externalId: "ERP-V-001",
      }).externalId,
    ).toBe("ERP-V-001");
  });

  it("defaults the external ID to empty when absent", () => {
    expect(
      parseRow({
        name: "Acme",
        contactEmail: "a@example.test",
      }).externalId,
    ).toBe("");
  });

  it("enforces the same field bounds as the vendor form", () => {
    const base = { name: "Acme", contactEmail: "a@example.test" };
    const boundaryWebsite = `https://example.test/${"w".repeat(479)}`;
    expect(boundaryWebsite).toHaveLength(500);
    const invalidRows: Record<string, unknown>[] = [
      { ...base, id: "x".repeat(101) },
      { ...base, name: "x".repeat(201) },
      { ...base, externalId: "x".repeat(101) },
      { ...base, contactName: "x".repeat(201) },
      { ...base, contactEmail: `a@${"b".repeat(320)}.test` },
      { ...base, website: `https://example.test/${"x".repeat(480)}` },
      { ...base, notes: "x".repeat(5001) },
      { ...base, serviceDescription: "x".repeat(5001) },
      {
        ...base,
        tags: Array.from({ length: 51 }, (_, index) => `tag-${index}`).join(
          ",",
        ),
      },
      { ...base, tags: "x".repeat(101) },
      { ...base, ownerEmail: `owner@${"b".repeat(320)}.test` },
    ];
    for (const row of invalidRows) {
      expect(vendorCsvRowSchema.safeParse(row).success).toBe(false);
    }

    expect(
      vendorCsvRowSchema.safeParse({
        ...base,
        name: "n".repeat(200),
        externalId: "e".repeat(100),
        contactName: "c".repeat(200),
        website: boundaryWebsite,
        notes: "n".repeat(5000),
        serviceDescription: "d".repeat(5000),
        tags: Array.from({ length: 50 }, (_, index) => `tag-${index}`).join(
          ",",
        ),
      }).success,
    ).toBe(true);
  });

  it("rejects unsafe or malformed vendor website URLs across schemas", () => {
    expect(isValidVendorWebsiteUrl("")).toBe(true);
    expect(isValidVendorWebsiteUrl("https://example.test")).toBe(true);
    expect(isValidVendorWebsiteUrl("http://example.test/path")).toBe(true);
    for (const invalid of [
      "javascript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "ftp://example.test",
      "example.test",
      "https://",
    ]) {
      expect(isValidVendorWebsiteUrl(invalid)).toBe(false);
      expect(
        vendorSchema.safeParse({
          name: "Acme",
          contactEmail: "a@example.test",
          website: invalid,
        }).success,
      ).toBe(false);
      expect(vendorUpdateSchema.safeParse({ website: invalid }).success).toBe(
        false,
      );
      expect(
        vendorCsvRowSchema.safeParse({
          name: "Acme",
          contactEmail: "a@example.test",
          website: invalid,
        }).success,
      ).toBe(false);
    }
    expect(
      vendorSchema.safeParse({
        name: "Acme",
        contactEmail: "a@example.test",
        website: "",
      }).success,
    ).toBe(true);
    expect(vendorUpdateSchema.safeParse({ name: "Acme" }).success).toBe(true);
  });
});

describe("vendorSortAllowed", () => {
  it("falls back to name when assessment-derived sorting is not permitted", () => {
    expect(vendorSortAllowed("score-desc", false)).toBe("name");
    expect(vendorSortAllowed("last-assessed", false)).toBe("name");
    expect(vendorSortAllowed("assessments", false)).toBe("name");
    expect(vendorSortAllowed("tier", false)).toBe("tier");
    expect(vendorSortAllowed("score-desc", true)).toBe("score-desc");
  });
});
