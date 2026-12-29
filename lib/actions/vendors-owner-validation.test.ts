import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requirePermission: vi.fn(),
  getCurrentUser: vi.fn(),
  getAssignableUser: vi.fn(),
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

import { createVendorAction, updateVendorAction } from "@/lib/actions/vendors";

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
});
