import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createVendor: vi.fn(),
  updateVendor: vi.fn(),
  getVendorAuditSnapshot: vi.fn(),
  logAudit: vi.fn(),
  findExistingVendorMatches: vi.fn(),
  findAssignableUsersByEmails: vi.fn(),
  actorPermissions: ["vendors:create", "vendors:edit"],
  requirePermission: vi.fn(async () => ({
    id: "user-1",
    permissions: ["vendors:create", "vendors:edit"],
  })),
  requireAnyPermission: vi.fn(async () => ({
    id: "user-1",
    permissions: mocks.actorPermissions,
  })),
  getCurrentUser: vi.fn(async () => ({ id: "user-1" })),
  translator: Object.assign(
    (key: string, values?: Record<string, string | number>) =>
      values ? `${key}:${Object.values(values).join(",")}` : key,
    { has: () => true },
  ),
}));

vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async () => mocks.translator),
}));
vi.mock("@/lib/auth", () => ({
  requirePermission: mocks.requirePermission,
  requireAnyPermission: mocks.requireAnyPermission,
  getCurrentUser: mocks.getCurrentUser,
}));
vi.mock("@/lib/db/audit", () => ({
  logAudit: mocks.logAudit,
  AUDIT_ACTIONS: {
    UPDATE_VENDOR: "UPDATE_VENDOR",
    IMPORT_VENDOR: "IMPORT_VENDOR",
  },
}));
vi.mock("@/lib/db/vendors", () => ({
  createVendor: mocks.createVendor,
  updateVendor: mocks.updateVendor,
  exportAllVendors: vi.fn(),
  findExistingVendorMatches: mocks.findExistingVendorMatches,
  getVendorAuditSnapshot: mocks.getVendorAuditSnapshot,
  getVendorName: vi.fn(),
  listVendors: vi.fn(),
}));
vi.mock("@/lib/db/users", () => ({
  findAssignableUsersByEmails: mocks.findAssignableUsersByEmails,
}));

import { importVendorsAction } from "@/lib/actions/vendors";

function formForCsv(csv: string) {
  const formData = new FormData();
  formData.set("file", new File([csv], "vendors.csv", { type: "text/csv" }));
  return formData;
}

const existingSnapshot = {
  name: "Existing",
  externalId: "EXT-1",
  contactName: "Old Contact",
  contactEmail: "existing@example.test",
  tier: "HIGH",
  website: "https://old.example.test",
  notes: "Keep notes",
  serviceDescription: "Keep service",
  dataSensitivity: "CONFIDENTIAL",
  contractRenewalDate: new Date("2026-12-31T00:00:00Z"),
  contractValue: "HIGH",
  geographicRisk: "MEDIUM",
  ownerId: "owner-1",
  tags: ["a", "b"],
};

describe("importVendorsAction", () => {
  beforeEach(() => {
    mocks.actorPermissions = ["vendors:create", "vendors:edit"];
    mocks.createVendor.mockReset();
    mocks.updateVendor.mockReset();
    mocks.getVendorAuditSnapshot.mockReset();
    mocks.logAudit.mockReset();
    mocks.findExistingVendorMatches.mockReset();
    mocks.findAssignableUsersByEmails.mockReset();
    mocks.createVendor.mockResolvedValue({ id: "v-new" });
    mocks.findAssignableUsersByEmails.mockResolvedValue([]);
    mocks.findExistingVendorMatches.mockResolvedValue([[], []]);
  });

  it("preserves omitted fields and owner when updating with a partial CSV", async () => {
    mocks.findExistingVendorMatches.mockResolvedValueOnce([[{ id: "v1" }], []]);
    mocks.getVendorAuditSnapshot.mockResolvedValue(existingSnapshot);

    const result = await importVendorsAction(
      undefined,
      formForCsv(
        "id,name,contactemail,tier\nv1,Existing Updated,existing@example.test,LOW\n",
      ),
    );

    expect(result?.ok).toBe(true);
    expect(mocks.updateVendor).toHaveBeenCalledWith("v1", {
      name: "Existing Updated",
      externalId: "EXT-1",
      contactName: "Old Contact",
      contactEmail: "existing@example.test",
      tier: "LOW",
      website: "https://old.example.test",
      notes: "Keep notes",
      serviceDescription: "Keep service",
      dataSensitivity: "CONFIDENTIAL",
      contractRenewalDate: "2026-12-31",
      contractValue: "HIGH",
      geographicRisk: "MEDIUM",
      tags: ["a", "b"],
      ownerId: "owner-1",
    });
    expect(mocks.createVendor).not.toHaveBeenCalled();
  });

  it("resolves owneremail and reports unknown owners as row errors", async () => {
    mocks.findAssignableUsersByEmails.mockResolvedValueOnce([
      { id: "u1", email: "owner@example.test" },
    ]);

    const result = await importVendorsAction(
      undefined,
      formForCsv(
        "name,contactemail,owneremail\nAcme,a@example.test,owner@example.test\nBad,b@example.test,missing@example.test\n",
      ),
    );

    expect(result?.ok).toBe(true);
    if (!result?.ok) throw new Error("expected import success");
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toContain("rowOwnerNotFound");
    expect(mocks.createVendor).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Acme", ownerId: "u1" }),
    );
  });

  it("rejects disabled users as risk owners", async () => {
    mocks.findAssignableUsersByEmails.mockResolvedValueOnce([]);

    const result = await importVendorsAction(
      undefined,
      formForCsv(
        "name,contactemail,owneremail\nAcme,a@example.test,disabled@example.test\n",
      ),
    );

    expect(result?.ok).toBe(false);
    expect(result?.errors?.[0]).toContain("rowOwnerNotFound");
    expect(mocks.createVendor).not.toHaveBeenCalled();
  });

  it("allows edit-only users to import updates but not new vendors", async () => {
    mocks.actorPermissions = ["vendors:edit"];
    mocks.findExistingVendorMatches.mockResolvedValueOnce([[{ id: "v1" }], []]);
    mocks.getVendorAuditSnapshot.mockResolvedValue(existingSnapshot);
    const updateResult = await importVendorsAction(
      undefined,
      formForCsv(
        "id,name,contactemail\nv1,Existing Updated,existing@example.test\n",
      ),
    );
    expect(updateResult?.ok).toBe(true);
    expect(mocks.updateVendor).toHaveBeenCalledWith(
      "v1",
      expect.objectContaining({ name: "Existing Updated" }),
    );

    mocks.createVendor.mockClear();
    const createResult = await importVendorsAction(
      undefined,
      formForCsv("name,contactemail\nNew Vendor,new@example.test\n"),
    );
    expect(createResult).toEqual({
      ok: false,
      error: "errors.createRequiresCreate",
    });
    expect(mocks.createVendor).not.toHaveBeenCalled();
  });

  it("does not leak internal exception messages to the client", async () => {
    mocks.createVendor.mockRejectedValueOnce(
      new Error("Prisma secret internal constraint detail"),
    );
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    try {
      const result = await importVendorsAction(
        undefined,
        formForCsv("name,contactemail\nAcme,a@example.test\n"),
      );
      expect(result?.ok).toBe(false);
      const serialized = JSON.stringify(result);
      expect(serialized).not.toContain("Prisma secret internal constraint");
      expect(serialized).toContain("errors.unknown");
      expect(consoleError).toHaveBeenCalled();
    } finally {
      consoleError.mockRestore();
    }
  });

  it("rejects CSV rows that exceed vendor field bounds", async () => {
    const result = await importVendorsAction(
      undefined,
      formForCsv(
        `name,contactemail,notes\nAcme,a@example.test,${"x".repeat(5001)}\n`,
      ),
    );
    expect(result?.ok).toBe(false);
    expect(result?.errors?.[0]).toContain("rowInvalidField");
    expect(mocks.createVendor).not.toHaveBeenCalled();
  });

  it("returns row errors instead of success when every row is invalid", async () => {
    const result = await importVendorsAction(
      undefined,
      formForCsv(
        "name,contactemail,tier\nBad,not-an-email,HIGH\nWorse,also-bad,HIGH\n",
      ),
    );

    expect(result?.ok).toBe(false);
    expect(result?.errors).toHaveLength(2);
    expect(mocks.createVendor).not.toHaveBeenCalled();
  });

  it("completes the import and returns success when audit writes fail", async () => {
    mocks.logAudit.mockRejectedValue(new Error("audit down"));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const result = await importVendorsAction(
        undefined,
        formForCsv(
          "name,contactemail\nAcme,a@example.test\nBeta,b@example.test\n",
        ),
      );

      expect(result).toMatchObject({ ok: true, count: 2 });
      expect(mocks.createVendor).toHaveBeenCalledTimes(2);
      expect(mocks.logAudit).toHaveBeenCalledTimes(2);
      expect(errorSpy).toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });
});
