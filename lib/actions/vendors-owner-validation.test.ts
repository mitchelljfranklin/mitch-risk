import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requirePermission: vi.fn(),
  getCurrentUser: vi.fn(),
  getAssignableUser: vi.fn(),
  getVendorAuditSnapshot: vi.fn(),
  createVendor: vi.fn(),
  updateVendor: vi.fn(),
  redirect: vi.fn((url: string): never => {
    throw new Error(`REDIRECT:${url}`);
  }),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
}));
vi.mock("@/lib/auth", () => ({
  requirePermission: mocks.requirePermission,
  requireAnyPermission: mocks.requirePermission,
  getCurrentUser: mocks.getCurrentUser,
}));
vi.mock("@/lib/db/audit", () => ({
  logAudit: vi.fn(),
  AUDIT_ACTIONS: {
    CREATE_VENDOR: "CREATE_VENDOR",
    UPDATE_VENDOR: "UPDATE_VENDOR",
    DELETE_VENDOR: "DELETE_VENDOR",
  },
}));
vi.mock("@/lib/db/users", () => ({
  findAssignableUsersByEmails: vi.fn(),
  getAssignableUser: mocks.getAssignableUser,
}));
vi.mock("@/lib/db/vendors", () => ({
  createVendor: mocks.createVendor,
  updateVendor: mocks.updateVendor,
  exportAllVendors: vi.fn(),
  getVendorAuditSnapshot: mocks.getVendorAuditSnapshot,
  getVendorName: vi.fn(),
  listVendors: vi.fn(),
}));

import { createVendorAction, updateVendorAction } from "@/lib/actions/vendors";

const BASE_SAVED_VENDOR = {
  name: "Owner Validation Vendor",
  externalId: "",
  contactName: "",
  contactEmail: "owner-validation@example.test",
  tier: "",
  website: "",
  notes: "",
  serviceDescription: "",
  dataSensitivity: "",
  contractRenewalDate: "",
  contractValue: "",
  geographicRisk: "",
  tags: "",
  ownerId: "",
};

function vendorForm(fields: Record<string, string>): FormData {
  const formData = new FormData();
  formData.set("name", "Owner Validation Vendor");
  formData.set("contactEmail", "owner-validation@example.test");
  for (const [key, value] of Object.entries(fields)) {
    formData.set(key, value);
  }
  return formData;
}

describe("vendor owner validation", () => {
  beforeEach(() => {
    mocks.requirePermission.mockResolvedValue({
      id: "actor-1",
      permissions: ["vendors:create", "vendors:edit"],
    });
    mocks.getCurrentUser.mockResolvedValue(null);
    mocks.getAssignableUser.mockReset();
    mocks.getVendorAuditSnapshot.mockReset();
    mocks.createVendor.mockReset();
    mocks.createVendor.mockResolvedValue({ id: "vendor-new" });
    mocks.updateVendor.mockReset();
    mocks.updateVendor.mockResolvedValue({});
  });

  it("rejects a non-assignable owner on create and update", async () => {
    mocks.getAssignableUser.mockResolvedValueOnce(null);
    await expect(
      createVendorAction(undefined, vendorForm({ ownerId: "missing-owner" })),
    ).resolves.toEqual({ error: "invalidInput" });

    mocks.getAssignableUser.mockResolvedValueOnce(null);
    await expect(
      updateVendorAction(
        undefined,
        vendorForm({ vendorId: "missing-vendor", ownerId: "missing-owner" }),
      ),
    ).resolves.toEqual({ error: "invalidInput" });
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("allows keeping an existing disabled owner but rejects assigning another disabled user", async () => {
    mocks.getVendorAuditSnapshot.mockResolvedValue({
      ownerId: "disabled-owner",
    });

    const unchanged = await updateVendorAction(
      undefined,
      vendorForm({ vendorId: "vendor-1", ownerId: "disabled-owner" }),
    );
    expect(unchanged).toEqual({
      ok: true,
      message: "vendorUpdated",
      savedVendor: { ...BASE_SAVED_VENDOR, ownerId: "disabled-owner" },
    });
    expect(mocks.getAssignableUser).not.toHaveBeenCalled();

    mocks.getAssignableUser.mockResolvedValueOnce(null);
    const rejected = await updateVendorAction(
      undefined,
      vendorForm({ vendorId: "vendor-1", ownerId: "another-disabled" }),
    );
    expect(rejected).toEqual({ error: "invalidInput" });
    expect(mocks.updateVendor).toHaveBeenCalledTimes(1);
  });

  it("returns a success state instead of redirecting create-only users to a forbidden detail page", async () => {
    mocks.redirect.mockClear();
    mocks.getCurrentUser.mockResolvedValueOnce({
      id: "actor-1",
      permissions: ["vendors:create"],
    });

    await expect(
      createVendorAction(undefined, vendorForm({})),
    ).resolves.toEqual({
      ok: true,
      message: "vendorCreated",
      savedVendor: BASE_SAVED_VENDOR,
    });
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("maps the unassigned sentinel to an empty owner", async () => {
    mocks.getVendorAuditSnapshot.mockResolvedValue(null);
    const result = await updateVendorAction(
      undefined,
      vendorForm({ vendorId: "vendor-1", ownerId: "__unassigned__" }),
    );
    expect(result).toEqual({
      ok: true,
      message: "vendorUpdated",
      savedVendor: BASE_SAVED_VENDOR,
    });
    expect(mocks.getAssignableUser).not.toHaveBeenCalled();
    expect(mocks.updateVendor).toHaveBeenCalledWith(
      "vendor-1",
      expect.objectContaining({ ownerId: "" }),
    );

    await expect(
      createVendorAction(undefined, vendorForm({ ownerId: "__unassigned__" })),
    ).rejects.toThrow("REDIRECT:/vendors/vendor-new?created=1");
    expect(mocks.createVendor).toHaveBeenCalledWith(
      expect.objectContaining({ ownerId: "" }),
    );
  });

  it("maps unspecified select sentinels to empty optional enum fields", async () => {
    mocks.getVendorAuditSnapshot.mockResolvedValue(null);
    const unspecifiedFields = {
      tier: "__unspecified__",
      dataSensitivity: "__unspecified__",
      contractValue: "__unspecified__",
      geographicRisk: "__unspecified__",
    };
    const result = await updateVendorAction(
      undefined,
      vendorForm({ vendorId: "vendor-1", ...unspecifiedFields }),
    );
    expect(result).toEqual({
      ok: true,
      message: "vendorUpdated",
      savedVendor: BASE_SAVED_VENDOR,
    });
    expect(mocks.updateVendor).toHaveBeenCalledWith(
      "vendor-1",
      expect.objectContaining({
        tier: "",
        dataSensitivity: "",
        contractValue: "",
        geographicRisk: "",
      }),
    );

    await expect(
      createVendorAction(undefined, vendorForm(unspecifiedFields)),
    ).rejects.toThrow("REDIRECT:/vendors/vendor-new?created=1");
    expect(mocks.createVendor).toHaveBeenCalledWith(
      expect.objectContaining({
        tier: "",
        dataSensitivity: "",
        contractValue: "",
        geographicRisk: "",
      }),
    );
  });

  it("returns canonical saved vendor values for baseline adoption", async () => {
    mocks.getVendorAuditSnapshot.mockResolvedValue(null);
    const result = await updateVendorAction(
      undefined,
      vendorForm({
        vendorId: "vendor-1",
        name: "  Owner Validation Vendor  ",
        externalId: "  EXT-1  ",
        website: "  https://owner.example.test  ",
        tags: "alpha, beta , alpha",
      }),
    );

    expect(result).toEqual({
      ok: true,
      message: "vendorUpdated",
      savedVendor: {
        ...BASE_SAVED_VENDOR,
        externalId: "EXT-1",
        website: "https://owner.example.test",
        tags: "alpha, beta, alpha",
      },
    });
  });
});
