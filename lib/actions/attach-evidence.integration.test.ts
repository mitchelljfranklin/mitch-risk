import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({
  requirePermission: vi.fn(async () => ({
    id: "attach-evidence-actor",
    roleId: "attach-evidence-role",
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

import { revalidatePath } from "next/cache";

import { requirePermission } from "@/lib/auth";
import { getFrameworkOptionsAction } from "@/lib/actions/certifications";
import {
  addVendorAttachmentAction,
  attachEvidenceToCertificationAction,
  deleteVendorAction,
} from "@/lib/actions/vendors";
import { logAudit } from "@/lib/db/audit";
import { createVendor, deleteVendor } from "@/lib/db/vendors";
import { PERMISSIONS } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { storage } from "@/lib/storage";
import { toManagedStorageKey } from "@/lib/storage/keys";
import { MAX_ATTACHMENT_BYTES } from "@/lib/upload-validation";

const PREFIX = "attach-evidence-action-test";
let vendorId = "";
let assessmentId = "";
let evidenceId = "";
let evidenceStorageKey = "";

function formDataWith(fields: Record<string, string>): FormData {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    formData.set(key, value);
  }
  return formData;
}

beforeAll(async () => {
  const vendor = await createVendor({
    name: `${PREFIX} Vendor`,
    contactName: "",
    contactEmail: "attach-evidence@example.test",
    tier: "",
    website: "",
    notes: "",
  });
  vendorId = vendor.id;

  const assessment = await prisma.assessment.create({
    data: {
      vendorId,
      title: `${PREFIX} Assessment`,
    },
  });
  assessmentId = assessment.id;

  evidenceStorageKey = toManagedStorageKey(
    `${PREFIX}/evidence-${Date.now()}.pdf`,
  );
  await storage.save(evidenceStorageKey, Buffer.from("%PDF-1.4\n"));

  const evidence = await prisma.evidence.create({
    data: {
      assessmentId,
      fileName: "evidence.pdf",
      storageKey: evidenceStorageKey,
      mimeType: "application/pdf",
      sizeBytes: 9,
    },
  });
  evidenceId = evidence.id;
});

afterAll(async () => {
  if (vendorId) {
    await deleteVendor(vendorId);
  }
  if (evidenceStorageKey) {
    await storage.delete(evidenceStorageKey).catch(() => undefined);
  }
  await prisma.$disconnect();
});

describe("addVendorAttachmentAction", () => {
  it("derives the stored MIME type from the validated extension", async () => {
    const form = formDataWith({ vendorId });
    form.set(
      "attachmentFile",
      new File([Buffer.from("%PDF-1.4\n")], "server-mime.pdf", {
        type: "application/x-client-supplied",
      }),
    );

    const result = await addVendorAttachmentAction(form);

    expect(result.ok).toBe(true);
    const attachment = await prisma.attachment.findFirst({
      where: {
        entityType: "Vendor",
        entityId: vendorId,
        fileName: "server-mime.pdf",
      },
    });
    expect(attachment?.mimeType).toBe("application/pdf");
  });

  it("normalizes crafted or oversized upload filenames before storing", async () => {
    const form = formDataWith({ vendorId });
    const longName = `C:\\fakepath\\${"a".repeat(300)}\u202e\u0001.pdf`;
    form.set(
      "attachmentFile",
      new File([Buffer.from("%PDF-1.4\n")], longName, {
        type: "application/pdf",
      }),
    );

    const result = await addVendorAttachmentAction(form);

    expect(result.ok).toBe(true);
    const attachment = await prisma.attachment.findFirst({
      where: {
        entityType: "Vendor",
        entityId: vendorId,
        mimeType: "application/pdf",
        sizeBytes: 9,
        fileName: { startsWith: "a", endsWith: ".pdf" },
      },
    });
    expect(attachment).not.toBeNull();
    const storedName = attachment?.fileName ?? "";
    expect(new TextEncoder().encode(storedName).length).toBeLessThanOrEqual(
      255,
    );
    expect(storedName).not.toContain("\u202e");
    expect(storedName).not.toContain("\u0001");
    expect(storedName).not.toContain("/");
    expect(storedName).not.toContain("\\");
  });
});

describe("deleteVendorAction", () => {
  it("treats a missing vendor as a no-op", async () => {
    const form = formDataWith({ vendorId: "missing-vendor-id" });
    await expect(deleteVendorAction(form)).resolves.toBeUndefined();
  });
});

describe("attachEvidenceToCertificationAction", () => {
  it("loads framework options for vendors:edit roles without vendors:view", async () => {
    vi.mocked(requirePermission).mockClear();

    const options = await getFrameworkOptionsAction();

    expect(vi.mocked(requirePermission)).toHaveBeenCalledWith(
      PERMISSIONS.VENDORS_EDIT,
    );
    expect(vi.mocked(requirePermission)).not.toHaveBeenCalledWith(
      PERMISSIONS.VENDORS_VIEW,
    );
    expect(Array.isArray(options)).toBe(true);
  });

  it("returns a typed error when the stored evidence file is unreadable", async () => {
    const missingEvidence = await prisma.evidence.create({
      data: {
        assessmentId,
        fileName: "missing-file.pdf",
        storageKey: toManagedStorageKey("missing/evidence-file.pdf"),
        mimeType: "application/pdf",
        sizeBytes: 9,
      },
    });
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    try {
      const result = await attachEvidenceToCertificationAction(
        undefined,
        formDataWith({
          evidenceId: missingEvidence.id,
          attachType: "general",
          displayName: "Missing file",
        }),
      );
      expect(result).toEqual({ ok: false, message: "invalidInput" });
    } finally {
      consoleError.mockRestore();
      await prisma.evidence.delete({ where: { id: missingEvidence.id } });
    }
  });

  it("attaches evidence as a general vendor attachment without revalidating", async () => {
    vi.mocked(revalidatePath).mockClear();

    const result = await attachEvidenceToCertificationAction(
      undefined,
      formDataWith({
        evidenceId,
        attachType: "general",
        displayName: "General evidence",
        notes: "Vendor note",
      }),
    );

    expect(result.ok).toBe(true);
    const attachment = await prisma.attachment.findFirst({
      where: {
        entityType: "Vendor",
        entityId: vendorId,
        displayName: "General evidence",
      },
    });
    expect(attachment).not.toBeNull();
    expect(attachment?.notes).toBe("Vendor note");
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("validates certification fields before copying evidence into storage", async () => {
    const saveSpy = vi.spyOn(storage, "save");
    try {
      const missingName = await attachEvidenceToCertificationAction(
        undefined,
        formDataWith({
          evidenceId,
          attachType: "certification",
          name: "",
          expiresDate: "2030-01-01",
        }),
      );
      expect(missingName).toEqual({
        ok: false,
        message: "errors.nameRequired",
      });
      const missingExpiry = await attachEvidenceToCertificationAction(
        undefined,
        formDataWith({
          evidenceId,
          attachType: "certification",
          name: "Bad Cert",
          expiresDate: "",
        }),
      );
      expect(missingExpiry).toEqual({
        ok: false,
        message: "errors.expiryRequired",
      });
      const badExpiry = await attachEvidenceToCertificationAction(
        undefined,
        formDataWith({
          evidenceId,
          attachType: "certification",
          name: "Bad Cert",
          expiresDate: "2026-02-31",
        }),
      );
      expect(badExpiry).toEqual({
        ok: false,
        message: "errors.invalidExpiry",
      });
      expect(saveSpy).not.toHaveBeenCalled();
    } finally {
      saveSpy.mockRestore();
    }
  });

  it("rejects oversized evidence and overlong attachment metadata before copying", async () => {
    const saveSpy = vi.spyOn(storage, "save");
    const oversized = await prisma.evidence.create({
      data: {
        assessmentId,
        fileName: "oversized-evidence.pdf",
        storageKey: evidenceStorageKey,
        mimeType: "application/pdf",
        sizeBytes: MAX_ATTACHMENT_BYTES + 1,
      },
    });
    try {
      const oversizedResult = await attachEvidenceToCertificationAction(
        undefined,
        formDataWith({
          evidenceId: oversized.id,
          attachType: "general",
          displayName: "Oversized evidence",
        }),
      );
      expect(oversizedResult).toEqual({
        ok: false,
        message: "fileTooLarge",
      });

      const readSpy = vi
        .spyOn(storage, "read")
        .mockResolvedValueOnce(Buffer.alloc(MAX_ATTACHMENT_BYTES + 1));
      try {
        const bufferResult = await attachEvidenceToCertificationAction(
          undefined,
          formDataWith({
            evidenceId,
            attachType: "general",
            displayName: "Oversized buffer",
          }),
        );
        expect(bufferResult).toEqual({
          ok: false,
          message: "fileTooLarge",
        });
      } finally {
        readSpy.mockRestore();
      }

      const tooLongGeneral = await attachEvidenceToCertificationAction(
        undefined,
        formDataWith({
          evidenceId,
          attachType: "general",
          displayName: "x".repeat(256),
        }),
      );
      expect(tooLongGeneral).toEqual({
        ok: false,
        message: "invalidInput",
      });

      const tooLongGeneralNotes = await attachEvidenceToCertificationAction(
        undefined,
        formDataWith({
          evidenceId,
          attachType: "general",
          displayName: "General notes overflow",
          notes: "x".repeat(5001),
        }),
      );
      expect(tooLongGeneralNotes).toEqual({
        ok: false,
        message: "invalidInput",
      });

      const tooLongCertification = await attachEvidenceToCertificationAction(
        undefined,
        formDataWith({
          evidenceId,
          attachType: "certification",
          name: "x".repeat(201),
          expiresDate: "2030-01-01",
          displayName: "x".repeat(256),
        }),
      );
      expect(tooLongCertification).toEqual({
        ok: false,
        message: "errors.invalidInput",
      });

      const tooLongCertificationNotes =
        await attachEvidenceToCertificationAction(
          undefined,
          formDataWith({
            evidenceId,
            attachType: "certification",
            name: "Valid Certification",
            expiresDate: "2030-01-01",
            notes: "x".repeat(5001),
          }),
        );
      expect(tooLongCertificationNotes).toEqual({
        ok: false,
        message: "errors.invalidInput",
      });
      expect(saveSpy).not.toHaveBeenCalled();
    } finally {
      await prisma.evidence.delete({ where: { id: oversized.id } });
      saveSpy.mockRestore();
    }
  });

  it("rejects evidence whose stored filename extension is not allowed", async () => {
    const craftedEvidence = await prisma.evidence.create({
      data: {
        assessmentId,
        fileName: "evidence.pdf/../../escape",
        storageKey: evidenceStorageKey,
        mimeType: "application/pdf",
        sizeBytes: 9,
      },
    });
    const saveSpy = vi.spyOn(storage, "save");
    try {
      const result = await attachEvidenceToCertificationAction(
        undefined,
        formDataWith({
          evidenceId: craftedEvidence.id,
          attachType: "general",
          displayName: "Crafted evidence",
        }),
      );
      expect(result).toEqual({ ok: false, message: "invalidInput" });
      expect(saveSpy).not.toHaveBeenCalled();
    } finally {
      saveSpy.mockRestore();
      await prisma.evidence.delete({ where: { id: craftedEvidence.id } });
    }
  });

  it("removes a copied evidence file when the attachment transaction fails", async () => {
    const deleteSpy = vi.spyOn(storage, "delete");
    const transactionSpy = vi
      .spyOn(prisma, "$transaction")
      .mockRejectedValueOnce(new Error("db failed"));
    try {
      const result = await attachEvidenceToCertificationAction(
        undefined,
        formDataWith({
          evidenceId,
          attachType: "certification",
          name: "Failed Cert",
          expiresDate: "2030-01-01",
        }),
      );
      expect(result).toEqual({ ok: false, message: "invalidInput" });
      expect(deleteSpy).toHaveBeenCalledTimes(1);
      expect(
        await prisma.vendorCertification.count({
          where: { vendorId, name: "Failed Cert" },
        }),
      ).toBe(0);
    } finally {
      transactionSpy.mockRestore();
      deleteSpy.mockRestore();
    }
  });

  it("keeps the attachment when audit logging fails after commit", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    vi.mocked(logAudit).mockRejectedValueOnce(new Error("audit down"));
    try {
      const result = await attachEvidenceToCertificationAction(
        undefined,
        formDataWith({
          evidenceId,
          attachType: "certification",
          name: "Audit Failure Cert",
          expiresDate: "2030-01-01",
        }),
      );
      expect(result.ok).toBe(true);
      const certification = await prisma.vendorCertification.findFirst({
        where: { vendorId, name: "Audit Failure Cert" },
      });
      expect(certification).not.toBeNull();
      expect(
        await prisma.attachment.count({
          where: {
            entityType: "VendorCertification",
            entityId: certification?.id ?? "",
          },
        }),
      ).toBe(1);
    } finally {
      consoleError.mockRestore();
    }
  });

  it("rejects vendor attachments for missing vendors and dangerous MIME types before storage", async () => {
    const saveSpy = vi.spyOn(storage, "save");
    try {
      const pdfBytes = Buffer.from("%PDF-1.4\n");
      const missingVendorForm = new FormData();
      missingVendorForm.set("vendorId", "missing-vendor");
      missingVendorForm.set(
        "attachmentFile",
        new File([pdfBytes], "missing.pdf", { type: "application/pdf" }),
      );
      const missingVendor = await addVendorAttachmentAction(missingVendorForm);
      expect(missingVendor).toEqual({ ok: false, message: "invalidInput" });

      const dangerousForm = new FormData();
      dangerousForm.set("vendorId", vendorId);
      dangerousForm.set(
        "attachmentFile",
        new File([pdfBytes], "dangerous.pdf", { type: "text/html" }),
      );
      const dangerous = await addVendorAttachmentAction(dangerousForm);
      expect(dangerous).toEqual({
        ok: false,
        message: "fileTypeNotAllowed",
      });
      expect(saveSpy).not.toHaveBeenCalled();
    } finally {
      saveSpy.mockRestore();
    }
  });

  it("cleans up a stored vendor attachment when the database write fails", async () => {
    const saveSpy = vi.spyOn(storage, "save");
    const deleteSpy = vi.spyOn(storage, "delete");
    const transactionSpy = vi
      .spyOn(prisma, "$transaction")
      .mockRejectedValueOnce(new Error("db failed"));
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    try {
      const formData = new FormData();
      formData.set("vendorId", vendorId);
      formData.set(
        "attachmentFile",
        new File([Buffer.from("%PDF-1.4\n")], "cleanup.pdf", {
          type: "application/pdf",
        }),
      );
      const result = await addVendorAttachmentAction(formData);
      expect(result).toEqual({ ok: false, message: "invalidInput" });
      expect(saveSpy).toHaveBeenCalledTimes(1);
      const savedKey = saveSpy.mock.calls[0]?.[0];
      expect(savedKey).toMatch(/^mitch-risk\/attachment-.*\.pdf$/);
      expect(deleteSpy).toHaveBeenCalledWith(savedKey);
    } finally {
      saveSpy.mockRestore();
      transactionSpy.mockRestore();
      deleteSpy.mockRestore();
      consoleError.mockRestore();
    }
  });

  it("attaches evidence as a certification without revalidating", async () => {
    vi.mocked(revalidatePath).mockClear();

    const result = await attachEvidenceToCertificationAction(
      undefined,
      formDataWith({
        evidenceId,
        attachType: "certification",
        name: "ISO 27001",
        expiresDate: "2030-01-01",
        displayName: "Certification evidence",
      }),
    );

    expect(result.ok).toBe(true);
    const certification = await prisma.vendorCertification.findFirst({
      where: { vendorId, name: "ISO 27001" },
    });
    expect(certification).not.toBeNull();
    const attachment = await prisma.attachment.findFirst({
      where: {
        entityType: "VendorCertification",
        entityId: certification?.id ?? "",
        displayName: "Certification evidence",
      },
    });
    expect(attachment).not.toBeNull();
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
