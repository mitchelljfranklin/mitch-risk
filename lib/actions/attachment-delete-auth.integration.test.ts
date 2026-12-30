import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const authState = vi.hoisted(() => ({
  permissions: [] as string[],
}));

vi.mock("@/lib/auth", () => ({
  requirePermission: vi.fn(async () => ({
    id: "attachment-delete-actor",
    roleId: "attachment-delete-role",
    permissions: authState.permissions,
  })),
  getCurrentUser: vi.fn(async () => null),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
}));

vi.mock("@/lib/storage", () => ({
  storage: {
    delete: vi.fn(),
  },
}));

import { prisma } from "@/lib/prisma";
import { PERMISSIONS } from "@/lib/permissions";
import { createVendor } from "@/lib/db/vendors";
import { removeAttachmentAction } from "@/lib/actions/certifications";

const PREFIX = "attachment-delete-auth-test";
let vendorId = "";
let vendorAttachmentId = "";
let trustDocumentAttachmentId = "";

function formDataWith(fields: Record<string, string>): FormData {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    formData.set(key, value);
  }
  return formData;
}

beforeAll(async () => {
  authState.permissions = [PERMISSIONS.VENDORS_EDIT];
  const vendor = await createVendor({
    name: `${PREFIX} Vendor`,
    contactName: "",
    contactEmail: "attachment-delete@example.test",
    tier: "",
    website: "",
    notes: "",
  });
  vendorId = vendor.id;

  const vendorAttachment = await prisma.attachment.create({
    data: {
      entityType: "Vendor",
      entityId: vendorId,
      fileName: "vendor.txt",
      storageKey: `${PREFIX}/vendor.txt`,
      mimeType: "text/plain",
      sizeBytes: 6,
    },
  });
  vendorAttachmentId = vendorAttachment.id;

  const trustDocumentAttachment = await prisma.attachment.create({
    data: {
      entityType: "TrustCenterDocument",
      entityId: `${PREFIX}-document`,
      fileName: "trust.pdf",
      storageKey: `${PREFIX}/trust.pdf`,
      mimeType: "application/pdf",
      sizeBytes: 6,
    },
  });
  trustDocumentAttachmentId = trustDocumentAttachment.id;
});

afterAll(async () => {
  await prisma.attachment.deleteMany({
    where: {
      id: { in: [vendorAttachmentId, trustDocumentAttachmentId] },
    },
  });
  if (vendorId) {
    await prisma.vendor.deleteMany({ where: { id: vendorId } });
  }
  await prisma.$disconnect();
});

describe("attachment delete authorization", () => {
  it("does not delete a trust-center document through the vendor attachment action", async () => {
    await removeAttachmentAction(
      formDataWith({
        attachmentId: trustDocumentAttachmentId,
        vendorId,
      }),
    );
    expect(
      await prisma.attachment.findUnique({
        where: { id: trustDocumentAttachmentId },
      }),
    ).not.toBeNull();
  });

  it("still deletes a vendor attachment for a vendor editor after the row is removed", async () => {
    const { storage } = await import("@/lib/storage");
    vi.mocked(storage.delete).mockImplementationOnce(async () => {
      expect(
        await prisma.attachment.findUnique({
          where: { id: vendorAttachmentId },
        }),
      ).toBeNull();
    });
    await removeAttachmentAction(
      formDataWith({ attachmentId: vendorAttachmentId, vendorId }),
    );
    expect(
      await prisma.attachment.findUnique({
        where: { id: vendorAttachmentId },
      }),
    ).toBeNull();
  });

  it("keeps the stored file when deleting the attachment row fails", async () => {
    const attachment = await prisma.attachment.create({
      data: {
        entityType: "Vendor",
        entityId: vendorId,
        fileName: "keep.txt",
        storageKey: `${PREFIX}/keep.txt`,
        mimeType: "text/plain",
        sizeBytes: 4,
      },
    });
    const { storage } = await import("@/lib/storage");
    const deleteSpy = vi
      .spyOn(prisma.attachment, "deleteMany")
      .mockRejectedValueOnce(new Error("delete failed"));
    try {
      await expect(
        removeAttachmentAction(
          formDataWith({ attachmentId: attachment.id, vendorId }),
        ),
      ).rejects.toThrow("delete failed");
      expect(vi.mocked(storage.delete)).not.toHaveBeenCalledWith(
        attachment.storageKey,
      );
      expect(
        await prisma.attachment.findUnique({ where: { id: attachment.id } }),
      ).not.toBeNull();
    } finally {
      deleteSpy.mockRestore();
      await prisma.attachment.deleteMany({ where: { id: attachment.id } });
    }
  });

  it("handles concurrent attachment deletions without throwing or double-deleting storage", async () => {
    const attachment = await prisma.attachment.create({
      data: {
        entityType: "Vendor",
        entityId: vendorId,
        fileName: "race.txt",
        storageKey: `${PREFIX}/race.txt`,
        mimeType: "text/plain",
        sizeBytes: 4,
      },
    });
    const { storage } = await import("@/lib/storage");
    vi.mocked(storage.delete).mockClear();

    await Promise.all([
      removeAttachmentAction(
        formDataWith({ attachmentId: attachment.id, vendorId }),
      ),
      removeAttachmentAction(
        formDataWith({ attachmentId: attachment.id, vendorId }),
      ),
    ]);

    expect(
      await prisma.attachment.findUnique({ where: { id: attachment.id } }),
    ).toBeNull();
    expect(vi.mocked(storage.delete)).toHaveBeenCalledTimes(1);
  });
});
