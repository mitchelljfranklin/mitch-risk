import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({
  requirePermission: vi.fn(async () => ({
    id: "vendor-race-actor",
    roleId: "vendor-race-role",
    permissions: ["vendors:edit", "assessments:view"],
  })),
  getCurrentUser: vi.fn(async () => null),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
}));

vi.mock("@/lib/db/audit", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/audit")>();
  return { ...actual, logAudit: vi.fn() };
});

import {
  addVendorAttachmentAction,
  attachEvidenceToCertificationAction,
} from "@/lib/actions/vendors";
import { createVendor, deleteVendor } from "@/lib/db/vendors";
import { prisma } from "@/lib/prisma";
import { storage } from "@/lib/storage";
import { toManagedStorageKey } from "@/lib/storage/keys";

const PREFIX = "vendor-attachment-race";

function vendorInput(name: string) {
  return {
    name,
    contactName: "",
    contactEmail: "race@example.test",
    tier: "" as const,
    website: "",
    notes: "",
  };
}

afterAll(async () => {
  await prisma.$disconnect();
});

describe("vendor attachment races", () => {
  it("rejects a vendor attachment upload that started before deletion finished", async () => {
    const vendor = await createVendor(vendorInput(`${PREFIX} delete first`));
    let releaseSave: () => void = () => {};
    const saveGate = new Promise<void>((resolve) => {
      releaseSave = resolve;
    });
    let uploadReachedSave: () => void = () => {};
    const uploadAtSave = new Promise<void>((resolve) => {
      uploadReachedSave = resolve;
    });
    let savedKey = "";
    const originalSave = storage.save.bind(storage);
    const saveSpy = vi
      .spyOn(storage, "save")
      .mockImplementation(async (key, data) => {
        await originalSave(key, data);
        if (key.endsWith(".pdf")) {
          savedKey = key;
          uploadReachedSave();
          await saveGate;
        }
      });
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    try {
      const form = new FormData();
      form.set("vendorId", vendor.id);
      form.set(
        "attachmentFile",
        new File([Buffer.from("%PDF-1.4\n")], "race.pdf", {
          type: "application/pdf",
        }),
      );
      const uploadPromise = addVendorAttachmentAction(form);
      await uploadAtSave;
      await deleteVendor(vendor.id);
      releaseSave();
      const result = await uploadPromise;
      expect(result).toEqual({ ok: false, message: "invalidInput" });
      expect(
        await prisma.vendor.findUnique({ where: { id: vendor.id } }),
      ).toBeNull();
      expect(
        await prisma.attachment.count({
          where: { entityType: "Vendor", entityId: vendor.id },
        }),
      ).toBe(0);
      await expect(storage.read(savedKey)).rejects.toThrow();
    } finally {
      releaseSave();
      saveSpy.mockRestore();
      consoleError.mockRestore();
    }
  });

  it("waits for a vendor lock before deleting vendor attachments", async () => {
    const vendor = await createVendor(vendorInput(`${PREFIX} upload first`));
    const attachmentKey = toManagedStorageKey(`${PREFIX}/upload-first.pdf`);
    await storage.save(attachmentKey, Buffer.from("%PDF-1.4\n"));
    let releaseTransaction: () => void = () => {};
    const transactionGate = new Promise<void>((resolve) => {
      releaseTransaction = resolve;
    });
    let transactionLocked: () => void = () => {};
    const locked = new Promise<void>((resolve) => {
      transactionLocked = resolve;
    });
    let deletionSettled = false;
    try {
      const lockTx = prisma.$transaction(async (tx) => {
        await tx.$queryRaw`
          SELECT id FROM "vendors" WHERE id = ${vendor.id} FOR UPDATE
        `;
        await tx.attachment.create({
          data: {
            entityType: "Vendor",
            entityId: vendor.id,
            fileName: "upload-first.pdf",
            storageKey: attachmentKey,
            mimeType: "application/pdf",
            sizeBytes: 9,
          },
        });
        transactionLocked();
        await transactionGate;
      });
      await locked;
      const deletion = deleteVendor(vendor.id).then(() => {
        deletionSettled = true;
      });
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(deletionSettled).toBe(false);
      releaseTransaction();
      await lockTx;
      await deletion;
      expect(
        await prisma.attachment.count({
          where: { entityType: "Vendor", entityId: vendor.id },
        }),
      ).toBe(0);
      await expect(storage.read(attachmentKey)).rejects.toThrow();
    } finally {
      releaseTransaction();
    }
  });

  it("rejects general evidence attachment after the vendor is deleted", async () => {
    const vendor = await createVendor(vendorInput(`${PREFIX} evidence`));
    const assessment = await prisma.assessment.create({
      data: { vendorId: vendor.id, title: `${PREFIX} assessment` },
    });
    const evidenceKey = toManagedStorageKey(`${PREFIX}/evidence.pdf`);
    await storage.save(evidenceKey, Buffer.from("%PDF-1.4\n"));
    const evidence = await prisma.evidence.create({
      data: {
        assessmentId: assessment.id,
        fileName: "evidence.pdf",
        storageKey: evidenceKey,
        mimeType: "application/pdf",
        sizeBytes: 9,
      },
    });
    let releaseSave: () => void = () => {};
    const saveGate = new Promise<void>((resolve) => {
      releaseSave = resolve;
    });
    let reachedSave: () => void = () => {};
    const atSave = new Promise<void>((resolve) => {
      reachedSave = resolve;
    });
    let copiedKey = "";
    const originalSave = storage.save.bind(storage);
    const saveSpy = vi
      .spyOn(storage, "save")
      .mockImplementation(async (key, data) => {
        await originalSave(key, data);
        if (key.startsWith("mitch-risk/attachment-")) {
          copiedKey = key;
          reachedSave();
          await saveGate;
        }
      });
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    try {
      const form = new FormData();
      form.set("evidenceId", evidence.id);
      form.set("attachType", "general");
      form.set("displayName", "Copied evidence");
      const attachPromise = attachEvidenceToCertificationAction(
        undefined,
        form,
      );
      await atSave;
      await deleteVendor(vendor.id);
      releaseSave();
      const result = await attachPromise;
      expect(result).toEqual({ ok: false, message: "invalidInput" });
      expect(
        await prisma.attachment.count({
          where: { entityType: "Vendor", entityId: vendor.id },
        }),
      ).toBe(0);
      await expect(storage.read(copiedKey)).rejects.toThrow();
    } finally {
      releaseSave();
      saveSpy.mockRestore();
      consoleError.mockRestore();
    }
  });
});
