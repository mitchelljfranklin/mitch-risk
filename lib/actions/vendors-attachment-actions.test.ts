import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  redirect: vi.fn(),
  revalidatePath: vi.fn(),
  requirePermission: vi.fn(),
  getCurrentUser: vi.fn(),
  logAudit: vi.fn(),
  getVendorName: vi.fn(),
  deleteVendor: vi.fn(),
  getAttachment: vi.fn(),
  deleteAttachment: vi.fn(),
  storageDelete: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
}));
vi.mock("@/lib/auth", () => ({
  requirePermission: mocks.requirePermission,
  requireAnyPermission: vi.fn(),
  getCurrentUser: mocks.getCurrentUser,
}));
vi.mock("@/lib/db/audit", () => ({
  logAudit: mocks.logAudit,
  AUDIT_ACTIONS: {
    DELETE_VENDOR: "DELETE_VENDOR",
    UPDATE_VENDOR: "UPDATE_VENDOR",
  },
}));
vi.mock("@/lib/db/vendors", () => ({
  createVendor: vi.fn(),
  createVendorAttachmentWithLock: vi.fn(),
  deleteVendor: mocks.deleteVendor,
  exportAllVendors: vi.fn(),
  findExistingVendorMatches: vi.fn(),
  getVendorAuditSnapshot: vi.fn(),
  getVendorName: mocks.getVendorName,
  listVendors: vi.fn(),
  updateVendor: vi.fn(),
}));
vi.mock("@/lib/db/certifications", () => ({
  createCertificationWithAttachmentAndLock: vi.fn(),
  deleteAttachment: mocks.deleteAttachment,
  getAttachment: mocks.getAttachment,
}));
vi.mock("@/lib/db/assessments", () => ({
  getEvidenceWithAssessmentVendor: vi.fn(),
}));
vi.mock("@/lib/db/users", () => ({
  findAssignableUsersByEmails: vi.fn(),
  getAssignableUser: vi.fn(),
}));
vi.mock("@/lib/storage", () => ({
  storage: { delete: mocks.storageDelete, save: vi.fn() },
}));

import { Prisma } from "../../prisma/generated/prisma/client";
import {
  deleteVendorAction,
  removeVendorAttachmentAction,
} from "@/lib/actions/vendors";
import { PERMISSIONS } from "@/lib/permissions";

function formDataWith(fields: Record<string, string>): FormData {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    formData.set(key, value);
  }
  return formData;
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) {
    mock.mockReset();
  }
  mocks.requirePermission.mockResolvedValue({ id: "user-1" });
  mocks.getCurrentUser.mockResolvedValue({ id: "user-1" });
  mocks.logAudit.mockResolvedValue(undefined);
  mocks.deleteAttachment.mockResolvedValue(true);
  mocks.redirect.mockImplementation((url: string): never => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  });
  mocks.storageDelete.mockResolvedValue(undefined);
});

describe("deleteVendorAction", () => {
  it("requires vendors:delete before loading the vendor", async () => {
    mocks.requirePermission.mockRejectedValueOnce(new Error("forbidden"));

    await expect(
      deleteVendorAction(formDataWith({ vendorId: "vendor-1" })),
    ).rejects.toThrow("forbidden");
    expect(mocks.requirePermission).toHaveBeenCalledWith(
      PERMISSIONS.VENDORS_DELETE,
    );
    expect(mocks.getVendorName).not.toHaveBeenCalled();
  });

  it("is a no-op for a missing vendor", async () => {
    mocks.getVendorName.mockResolvedValueOnce(null);

    await expect(
      deleteVendorAction(formDataWith({ vendorId: "missing" })),
    ).resolves.toBeUndefined();
    expect(mocks.deleteVendor).not.toHaveBeenCalled();
    expect(mocks.logAudit).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("treats a deletion race as a no-op", async () => {
    mocks.getVendorName.mockResolvedValueOnce({ name: "Race Vendor" });
    mocks.deleteVendor.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError("Record not found", {
        code: "P2025",
        clientVersion: "test",
      }),
    );

    await expect(
      deleteVendorAction(formDataWith({ vendorId: "vendor-race" })),
    ).resolves.toBeUndefined();
    expect(mocks.logAudit).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("deletes, audits the vendor name, and redirects to the list", async () => {
    mocks.getVendorName.mockResolvedValueOnce({ name: "Vendor X" });
    mocks.deleteVendor.mockResolvedValueOnce(undefined);

    await expect(
      deleteVendorAction(formDataWith({ vendorId: "vendor-1" })),
    ).rejects.toThrow("NEXT_REDIRECT:/vendors");

    expect(mocks.deleteVendor).toHaveBeenCalledWith("vendor-1");
    expect(mocks.logAudit).toHaveBeenCalledWith(
      "user-1",
      "DELETE_VENDOR",
      "Vendor",
      "vendor-1",
      undefined,
      "Vendor X",
    );
    expect(mocks.redirect).toHaveBeenCalledWith("/vendors");
  });

  it("still redirects when audit logging fails after deletion", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    mocks.getVendorName.mockResolvedValueOnce({ name: "Vendor Audit Fail" });
    mocks.deleteVendor.mockResolvedValueOnce(undefined);
    mocks.logAudit.mockRejectedValueOnce(new Error("audit down"));

    try {
      await expect(
        deleteVendorAction(formDataWith({ vendorId: "vendor-audit" })),
      ).rejects.toThrow("NEXT_REDIRECT:/vendors");
      expect(consoleError).toHaveBeenCalled();
    } finally {
      consoleError.mockRestore();
    }
  });
});

describe("removeVendorAttachmentAction", () => {
  it("requires vendors:edit and ignores missing fields", async () => {
    mocks.requirePermission.mockRejectedValueOnce(new Error("forbidden"));
    await expect(
      removeVendorAttachmentAction(
        formDataWith({ attachmentId: "attachment-1", vendorId: "vendor-1" }),
      ),
    ).rejects.toThrow("forbidden");
    expect(mocks.getAttachment).not.toHaveBeenCalled();

    mocks.requirePermission.mockResolvedValueOnce({ id: "user-1" });
    await expect(
      removeVendorAttachmentAction(formDataWith({ attachmentId: "" })),
    ).resolves.toBeUndefined();
    await expect(
      removeVendorAttachmentAction(formDataWith({ vendorId: "vendor-1" })),
    ).resolves.toBeUndefined();
    expect(mocks.getAttachment).not.toHaveBeenCalled();
  });

  it("ignores missing, non-vendor, and cross-vendor attachments", async () => {
    mocks.getAttachment.mockResolvedValueOnce(null);
    await removeVendorAttachmentAction(
      formDataWith({ attachmentId: "missing", vendorId: "vendor-1" }),
    );

    mocks.getAttachment.mockResolvedValueOnce({
      entityType: "Certification",
      entityId: "vendor-1",
      storageKey: "mitch-risk/cert.pdf",
      fileName: "cert.pdf",
    });
    await removeVendorAttachmentAction(
      formDataWith({ attachmentId: "cert", vendorId: "vendor-1" }),
    );

    mocks.getAttachment.mockResolvedValueOnce({
      entityType: "Vendor",
      entityId: "vendor-other",
      storageKey: "mitch-risk/other.pdf",
      fileName: "other.pdf",
    });
    await removeVendorAttachmentAction(
      formDataWith({ attachmentId: "other", vendorId: "vendor-1" }),
    );
    expect(mocks.deleteAttachment).not.toHaveBeenCalled();
    expect(mocks.storageDelete).not.toHaveBeenCalled();
    expect(mocks.logAudit).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("deletes the row and file, audits, and revalidates both vendor pages", async () => {
    mocks.requirePermission.mockResolvedValueOnce({ id: "user-1" });
    mocks.getAttachment.mockResolvedValueOnce({
      entityType: "Vendor",
      entityId: "vendor-1",
      storageKey: "mitch-risk/vendor/file.pdf",
      fileName: "file.pdf",
    });
    mocks.deleteAttachment.mockResolvedValueOnce(true);
    mocks.getCurrentUser.mockResolvedValueOnce({ id: "user-1" });

    await expect(
      removeVendorAttachmentAction(
        formDataWith({ attachmentId: "attachment-1", vendorId: "vendor-1" }),
      ),
    ).resolves.toBeUndefined();

    expect(mocks.requirePermission).toHaveBeenCalledWith(
      PERMISSIONS.VENDORS_EDIT,
    );
    expect(mocks.deleteAttachment).toHaveBeenCalledWith("attachment-1");
    expect(mocks.storageDelete).toHaveBeenCalledWith(
      "mitch-risk/vendor/file.pdf",
    );
    expect(mocks.logAudit).toHaveBeenCalledWith(
      "user-1",
      "UPDATE_VENDOR",
      "Vendor",
      "vendor-1",
      { changes: ["attachment"], fileName: "file.pdf" },
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/vendors/vendor-1");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/vendors/vendor-1/edit");
  });

  it("keeps the deletion successful when the stored file is already gone", async () => {
    mocks.getAttachment.mockResolvedValueOnce({
      entityType: "Vendor",
      entityId: "vendor-1",
      storageKey: "mitch-risk/vendor/missing.pdf",
      fileName: "missing.pdf",
    });
    mocks.deleteAttachment.mockResolvedValueOnce(true);
    mocks.storageDelete.mockRejectedValueOnce(new Error("ENOENT"));
    mocks.getCurrentUser.mockResolvedValueOnce(null);
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    try {
      await expect(
        removeVendorAttachmentAction(
          formDataWith({ attachmentId: "attachment-2", vendorId: "vendor-1" }),
        ),
      ).resolves.toBeUndefined();
      expect(mocks.deleteAttachment).toHaveBeenCalledWith("attachment-2");
      expect(mocks.logAudit).not.toHaveBeenCalled();
      expect(mocks.revalidatePath).toHaveBeenCalledWith("/vendors/vendor-1");
      expect(mocks.revalidatePath).toHaveBeenCalledWith(
        "/vendors/vendor-1/edit",
      );
      expect(consoleError).toHaveBeenCalled();
    } finally {
      consoleError.mockRestore();
    }
  });

  it("treats a concurrent attachment deletion as a no-op", async () => {
    mocks.getAttachment.mockResolvedValueOnce({
      entityType: "Vendor",
      entityId: "vendor-1",
      storageKey: "mitch-risk/vendor/race.pdf",
      fileName: "race.pdf",
    });
    mocks.deleteAttachment.mockResolvedValueOnce(false);

    await expect(
      removeVendorAttachmentAction(
        formDataWith({ attachmentId: "attachment-race", vendorId: "vendor-1" }),
      ),
    ).resolves.toBeUndefined();

    expect(mocks.deleteAttachment).toHaveBeenCalledWith("attachment-race");
    expect(mocks.storageDelete).not.toHaveBeenCalled();
    expect(mocks.logAudit).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});
