import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  createVendor,
  getVendor,
  getVendorByExternalId,
  getVendorForExport,
  getVendorListStats,
  listVendors,
  updateVendor,
} from "@/lib/db/vendors";
import { createCertification } from "@/lib/db/certifications";
import { refreshVendorScore } from "@/lib/db/scoring";
import { ensureSystemRoles, getRoleByName } from "@/lib/db/roles";
import { createUser } from "@/lib/db/users";
import { SYSTEM_ROLE_NAMES } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

const VENDOR_A = "P27 Vendor Alpha";
const VENDOR_B = "P27 Vendor Beta";
const VENDOR_C = "P67 Vendor Gamma";
const VENDOR_D = "P70 Export Vendor";
const VENDOR_STATS = "P71 Stats Vendor";
const VENDOR_TIE = "P27 Vendor Tie";
const OWNER_EMAIL = "p67-owner@example.test";
const EXPORT_OWNER_EMAIL = "p70-owner@example.test";

async function cleanup() {
  await prisma.vendor.deleteMany({
    where: {
      name: {
        in: [VENDOR_A, VENDOR_B, VENDOR_C, VENDOR_D, VENDOR_STATS, VENDOR_TIE],
      },
    },
  });
  await prisma.user.deleteMany({
    where: { email: { in: [OWNER_EMAIL, EXPORT_OWNER_EMAIL] } },
  });
}

beforeAll(cleanup);

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

describe("vendor search and export (integration)", () => {
  it("filters vendors by name query", async () => {
    await createVendor({
      name: VENDOR_A,
      contactName: "",
      contactEmail: "alpha@example.test",
      tier: "LOW",
      website: "",
      notes: "",
    });
    await createVendor({
      name: VENDOR_B,
      contactName: "",
      contactEmail: "beta@example.test",
      tier: "HIGH",
      website: "",
      notes: "",
    });

    const all = await listVendors();
    expect(all.totalCount).toBeGreaterThanOrEqual(2);

    const filtered = await listVendors({ query: "P27 Vendor Alpha" });
    expect(filtered.vendors.length).toBe(1);
    expect(filtered.vendors[0].name).toBe(VENDOR_A);

    const byTier = await listVendors({ tier: "HIGH" });
    const tierMatches = byTier.vendors.filter(
      (vendor) => vendor.name === VENDOR_B,
    );
    expect(tierMatches.length).toBe(1);
    expect(tierMatches[0].name).toBe(VENDOR_B);
  });

  it("paginates tied vendor names deterministically by id", async () => {
    const created = await Promise.all(
      ["one", "two", "three"].map((suffix) =>
        prisma.vendor.create({
          data: {
            name: VENDOR_TIE,
            contactEmail: `tie-${suffix}-${Date.now()}@example.test`,
          },
          select: { id: true },
        }),
      ),
    );
    const expectedIds = created.map((vendor) => vendor.id).sort();
    const pages: string[] = [];
    for (let page = 1; page <= 3; page += 1) {
      const result = await listVendors({
        query: VENDOR_TIE,
        page,
        pageSize: 1,
      });
      pages.push(result.vendors[0]?.id ?? "");
    }
    expect(pages).toEqual(expectedIds);
  });

  it("filters vendors by email query", async () => {
    const results = await listVendors({ query: "beta@example" });
    expect(results.vendors.length).toBe(1);
    expect(results.vendors[0].contactEmail).toContain("beta@example");
  });

  it("returns empty when no vendor matches", async () => {
    const results = await listVendors({ query: "nonexistent-xyz" });
    expect(results.vendors.length).toBe(0);
    expect(results.totalCount).toBe(0);
  });

  it("sorts vendors by name descending", async () => {
    const desc = await listVendors({ query: "P27 Vendor", sort: "name-desc" });
    const names = desc.vendors.map((vendor) => vendor.name);
    expect(names.indexOf(VENDOR_B)).toBeLessThan(names.indexOf(VENDOR_A));
  });

  it("getVendorForExport returns vendor with assessment summaries", async () => {
    const { vendors } = await listVendors({ query: VENDOR_A });
    const vendor = await getVendorForExport(vendors[0].id);
    expect(vendor).not.toBeNull();
    if (!vendor) throw new Error("vendor not found");
    expect(vendor.name).toBe(VENDOR_A);
    expect(vendor.contactEmail).toContain("alpha@example");
    expect(Array.isArray(vendor.assessments)).toBe(true);
  });

  it("stores and looks up a vendor by external ID", async () => {
    const created = await createVendor({
      name: VENDOR_A,
      externalId: "EXT-ALPHA-001",
      contactName: "",
      contactEmail: "alpha-ext@example.test",
      tier: "LOW",
      website: "",
      notes: "",
    });

    const byExternalId = await getVendorByExternalId("EXT-ALPHA-001");
    expect(byExternalId?.id).toBe(created.id);
    expect(byExternalId?.externalId).toBe("EXT-ALPHA-001");

    const filtered = await listVendors({ externalId: "EXT-ALPHA-001" });
    expect(filtered.vendors.length).toBe(1);
    expect(filtered.vendors[0].id).toBe(created.id);
  });

  it("clears external ID when updated to empty", async () => {
    const { vendors } = await listVendors({ externalId: "EXT-ALPHA-001" });
    const vendor = vendors[0];
    if (!vendor) throw new Error("vendor not found");

    await updateVendor(vendor.id, {
      name: VENDOR_A,
      externalId: "",
      contactName: "",
      contactEmail: "alpha-ext@example.test",
      tier: "LOW",
      website: "",
      notes: "",
    });

    const updated = await getVendor(vendor.id);
    expect(updated?.externalId).toBeNull();
  });
});

describe("vendor profile enrichment (integration)", () => {
  it("persists owner, sensitivity, service, and renewal date", async () => {
    await ensureSystemRoles();
    const reviewerRole = await getRoleByName(SYSTEM_ROLE_NAMES.REVIEWER);
    if (!reviewerRole) throw new Error("reviewer role missing");
    const owner = await createUser({
      name: "P67 Owner",
      email: OWNER_EMAIL,
      password: "correct-horse-battery-staple",
      roleId: reviewerRole.id,
    });

    const created = await createVendor({
      name: VENDOR_C,
      contactName: "",
      contactEmail: "gamma@example.test",
      tier: "HIGH",
      website: "",
      notes: "",
      serviceDescription: "Cloud email hosting",
      dataSensitivity: "CONFIDENTIAL",
      contractRenewalDate: "2027-01-15",
      ownerId: owner.id,
    });

    const vendor = await getVendor(created.id);
    if (!vendor) throw new Error("vendor not found");
    expect(vendor.serviceDescription).toBe("Cloud email hosting");
    expect(vendor.dataSensitivity).toBe("CONFIDENTIAL");
    expect(vendor.ownerId).toBe(owner.id);
    expect(vendor.owner?.name).toBe("P67 Owner");
    expect(vendor.contractRenewalDate?.toISOString().slice(0, 10)).toBe(
      "2027-01-15",
    );
  });

  it("clears optional fields when saved empty", async () => {
    const { vendors } = await listVendors({ query: VENDOR_C });
    await updateVendor(vendors[0].id, {
      name: VENDOR_C,
      contactName: "",
      contactEmail: "gamma@example.test",
      tier: "HIGH",
      website: "",
      notes: "",
      serviceDescription: "",
      dataSensitivity: "",
      contractRenewalDate: "",
      ownerId: "",
    });
    const vendor = await getVendor(vendors[0].id);
    if (!vendor) throw new Error("vendor not found");
    expect(vendor.dataSensitivity).toBeNull();
    expect(vendor.contractRenewalDate).toBeNull();
    expect(vendor.ownerId).toBeNull();
  });

  it("keeps the vendor but nulls owner when the owner is deleted", async () => {
    const owner = await prisma.user.findUniqueOrThrow({
      where: { email: OWNER_EMAIL },
    });
    // Re-assign owner then delete the user to exercise SetNull.
    const { vendors } = await listVendors({ query: VENDOR_C });
    await updateVendor(vendors[0].id, {
      name: VENDOR_C,
      contactName: "",
      contactEmail: "gamma@example.test",
      tier: "HIGH",
      website: "",
      notes: "",
      ownerId: owner.id,
    });
    await prisma.user.delete({ where: { id: owner.id } });

    const vendor = await getVendor(vendors[0].id);
    expect(vendor).not.toBeNull();
    expect(vendor?.ownerId).toBeNull();
  });
});

describe("vendor list summary stats (integration)", () => {
  it("counts new and assessed vendors and includes in-review scored assessments in the average", async () => {
    const before = await getVendorListStats();
    const vendor = await createVendor({
      name: VENDOR_STATS,
      contactName: "",
      contactEmail: "stats@example.test",
      tier: "LOW",
      website: "",
      notes: "",
    });
    await prisma.assessment.create({
      data: {
        vendorId: vendor.id,
        title: "In-review scored assessment",
        status: "UNDER_REVIEW",
        submittedAt: new Date(),
        score: 0.99,
      },
    });
    await prisma.$transaction((tx) => refreshVendorScore(tx, vendor.id));

    const after = await getVendorListStats();
    expect(after.totalVendors).toBe(before.totalVendors + 1);
    expect(after.assessedVendors).toBe(before.assessedVendors + 1);
    expect(after.neverAssessedVendors).toBe(before.neverAssessedVendors);
    expect(after.vendorsAddedThisQuarter).toBe(
      before.vendorsAddedThisQuarter + 1,
    );
    expect(after.averageScorePercent).not.toBeNull();
    expect(after.averageScorePercent).toBeGreaterThanOrEqual(99);
  });
});

describe("vendor export data (integration)", () => {
  it("includes owner name and certifications", async () => {
    await ensureSystemRoles();
    const reviewerRole = await getRoleByName(SYSTEM_ROLE_NAMES.REVIEWER);
    if (!reviewerRole) throw new Error("reviewer role missing");
    const owner = await createUser({
      name: "P70 Owner",
      email: EXPORT_OWNER_EMAIL,
      password: "correct-horse-battery-staple",
      roleId: reviewerRole.id,
    });

    const vendor = await createVendor({
      name: VENDOR_D,
      contactName: "",
      contactEmail: "export@example.test",
      tier: "HIGH",
      website: "",
      notes: "",
      serviceDescription: "Cloud hosting",
      dataSensitivity: "CONFIDENTIAL",
      contractRenewalDate: "2027-03-01",
      ownerId: owner.id,
    });
    await createCertification(vendor.id, {
      name: "SOC 2 Type II",
      expiresDate: "2027-06-30",
    });
    await prisma.assessment.create({
      data: {
        vendorId: vendor.id,
        title: "P70 Export Assessment",
        status: "COMPLETED",
        score: 0.8,
        submittedAt: new Date("2026-01-02T00:00:00Z"),
        dueDate: new Date("2027-01-01T00:00:00Z"),
        recurrence: "ANNUAL",
        nextRunAt: new Date("2027-06-01T00:00:00Z"),
      },
    });

    const exported = await getVendorForExport(vendor.id);
    if (!exported) throw new Error("vendor not found");
    expect(exported.owner?.name).toBe("P70 Owner");
    expect(exported.serviceDescription).toBe("Cloud hosting");
    expect(exported.dataSensitivity).toBe("CONFIDENTIAL");
    expect(exported.certifications).toHaveLength(1);
    expect(exported.certifications[0].name).toBe("SOC 2 Type II");
    expect(exported.assessments).toHaveLength(1);
    expect(exported.assessments[0]?.recurrence).toBe("ANNUAL");
    expect(exported.assessments[0]?.nextRunAt).toEqual(
      new Date("2027-06-01T00:00:00Z"),
    );
  });
});
