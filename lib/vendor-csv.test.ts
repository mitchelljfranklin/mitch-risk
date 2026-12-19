import { describe, expect, it } from "vitest";

import { buildVendorCsv } from "@/lib/vendor-csv";

const baseVendor = {
  id: "vendor-1",
  name: "Acme, Inc",
  externalId: null,
  contactName: "Dana",
  contactEmail: "dana@example.test",
  ownerEmail: "owner@example.test",
  tier: "HIGH",
  website: null,
  notes: 'Line one\n"quoted"',
  serviceDescription: null,
  dataSensitivity: "CONFIDENTIAL",
  contractRenewalDate: new Date("2026-01-02T00:00:00.000Z"),
  contractValue: "HIGH",
  geographicRisk: null,
  tags: ["critical", "cloud"],
};

describe("buildVendorCsv", () => {
  it("builds the expected header and serializes dates and tags", () => {
    const csv = buildVendorCsv([{ ...baseVendor, notes: "Line one" }]);
    const [header, row] = csv.split("\n");

    expect(header).toBe(
      "id,name,externalid,contactname,contactemail,owneremail,tier,website,notes,servicedescription,datasensitivity,contractrenewaldate,contractvalue,geographicrisk,tags",
    );
    expect(row).toContain("vendor-1");
    expect(row).toContain('"Acme, Inc"');
    expect(row).toContain("2026-01-02");
    expect(row).toContain("owner@example.test");
    expect(row).toContain("critical, cloud");
  });

  it("escapes embedded quotes and newlines", () => {
    const csv = buildVendorCsv([baseVendor]);
    expect(csv).toContain('"Line one\n""quoted"""');
  });

  it("keeps an explicit string date unchanged", () => {
    const csv = buildVendorCsv([
      { ...baseVendor, contractRenewalDate: "2027-03-04" },
    ]);
    expect(csv).toContain("2027-03-04");
  });

  it("returns only the header when there are no vendors", () => {
    expect(buildVendorCsv([])).toContain("id,name,externalid");
  });
});
