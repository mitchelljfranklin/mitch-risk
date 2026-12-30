import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import {
  createRecurringAssessmentInstance,
  deleteAssessment,
} from "@/lib/db/assessments";
import { scoreAssessment } from "@/lib/db/scoring";
import {
  deleteTrustBadge,
  deleteTrustDocument,
  deleteTrustSubprocessor,
} from "@/lib/db/trust-center";
import { deleteVendor } from "@/lib/db/vendors";
import { deleteTemplate } from "@/lib/db/templates";
import { prisma } from "@/lib/prisma";
import { storage } from "@/lib/storage";
import { toManagedStorageKey } from "@/lib/storage/keys";

const PREFIX = "P48 Lifecycle";

async function cleanup() {
  await prisma.vendor.deleteMany({ where: { name: { startsWith: PREFIX } } });
  await prisma.template.deleteMany({ where: { name: { startsWith: PREFIX } } });
  await prisma.trustCenterBadge.deleteMany({
    where: { title: { startsWith: PREFIX } },
  });
  await prisma.trustCenterSubprocessor.deleteMany({
    where: { name: { startsWith: PREFIX } },
  });
  await prisma.trustCenterDocument.deleteMany({
    where: { title: { startsWith: PREFIX } },
  });
}

beforeAll(cleanup);

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

async function createVendorWithEvidenceAssessment() {
  const vendor = await prisma.vendor.create({
    data: { name: `${PREFIX} Vendor`, contactEmail: "p48@example.test" },
  });
  const assessment = await prisma.assessment.create({
    data: { vendorId: vendor.id, title: `${PREFIX} Assessment` },
  });
  const storageKey = `${assessment.id}/p48-evidence.txt`;
  await storage.save(storageKey, Buffer.from("evidence", "utf8"));
  await prisma.evidence.create({
    data: {
      assessmentId: assessment.id,
      fileName: "p48-evidence.txt",
      storageKey,
      mimeType: "text/plain",
      sizeBytes: 8,
    },
  });
  return { vendor, assessment, storageKey };
}

describe("delete lifecycle (integration)", () => {
  it("deleteAssessment removes evidence rows and their files", async () => {
    const { assessment, storageKey } =
      await createVendorWithEvidenceAssessment();

    await deleteAssessment(assessment.id);

    expect(
      await prisma.assessment.findUnique({ where: { id: assessment.id } }),
    ).toBeNull();
    expect(
      await prisma.evidence.count({ where: { assessmentId: assessment.id } }),
    ).toBe(0);
    await expect(storage.read(storageKey)).rejects.toThrow();
  });

  it("deleteVendor removes its assessments' evidence files", async () => {
    const { vendor, storageKey } = await createVendorWithEvidenceAssessment();

    await deleteVendor(vendor.id);

    expect(
      await prisma.vendor.findUnique({ where: { id: vendor.id } }),
    ).toBeNull();
    await expect(storage.read(storageKey)).rejects.toThrow();
  });

  it("deleteAssessment waits for concurrent evidence writers before snapshotting", async () => {
    const vendor = await prisma.vendor.create({
      data: {
        name: `${PREFIX} Assessment Race Vendor`,
        contactEmail: "p48-assessment-race@example.test",
      },
    });
    const assessment = await prisma.assessment.create({
      data: {
        vendorId: vendor.id,
        title: `${PREFIX} Assessment Race`,
      },
    });
    const storageKey = toManagedStorageKey(
      `p48-assessment-race-${Date.now()}.txt`,
    );
    await storage.save(storageKey, Buffer.from("evidence", "utf8"));
    let signalWriterReady: (() => void) | undefined;
    const writerReady = new Promise<void>((resolve) => {
      signalWriterReady = resolve;
    });
    let releaseWriter: (() => void) | undefined;
    const writerGate = new Promise<void>((resolve) => {
      releaseWriter = resolve;
    });
    const writer = prisma.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT id FROM "assessments" WHERE id = ${assessment.id} FOR UPDATE
      `;
      signalWriterReady?.();
      await writerGate;
      await tx.evidence.create({
        data: {
          assessmentId: assessment.id,
          fileName: "race-evidence.txt",
          storageKey,
          mimeType: "text/plain",
          sizeBytes: 8,
        },
      });
    });
    let deletionSettled = false;
    let deletion: Promise<void> | undefined;
    try {
      await writerReady;
      deletion = deleteAssessment(assessment.id).then(() => {
        deletionSettled = true;
      });
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(deletionSettled).toBe(false);
      releaseWriter?.();
      await Promise.all([writer, deletion]);

      expect(
        await prisma.assessment.findUnique({ where: { id: assessment.id } }),
      ).toBeNull();
      expect(
        await prisma.evidence.count({ where: { assessmentId: assessment.id } }),
      ).toBe(0);
      await expect(storage.read(storageKey)).rejects.toThrow();
    } finally {
      releaseWriter?.();
      await writer.catch(() => undefined);
      await deletion?.catch(() => undefined);
      await storage.delete(storageKey).catch(() => undefined);
      await prisma.vendor.deleteMany({ where: { id: vendor.id } });
    }
  });

  it("deleteVendor waits for concurrent evidence writers before snapshotting", async () => {
    const vendor = await prisma.vendor.create({
      data: {
        name: `${PREFIX} Vendor Race Vendor`,
        contactEmail: "p48-vendor-race@example.test",
      },
    });
    const assessment = await prisma.assessment.create({
      data: {
        vendorId: vendor.id,
        title: `${PREFIX} Vendor Race`,
      },
    });
    const storageKey = toManagedStorageKey(`p48-vendor-race-${Date.now()}.txt`);
    await storage.save(storageKey, Buffer.from("evidence", "utf8"));
    let signalWriterReady: (() => void) | undefined;
    const writerReady = new Promise<void>((resolve) => {
      signalWriterReady = resolve;
    });
    let releaseWriter: (() => void) | undefined;
    const writerGate = new Promise<void>((resolve) => {
      releaseWriter = resolve;
    });
    const writer = prisma.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT id FROM "assessments" WHERE id = ${assessment.id} FOR UPDATE
      `;
      signalWriterReady?.();
      await writerGate;
      await tx.evidence.create({
        data: {
          assessmentId: assessment.id,
          fileName: "race-evidence.txt",
          storageKey,
          mimeType: "text/plain",
          sizeBytes: 8,
        },
      });
    });
    let deletionSettled = false;
    let deletion: Promise<void> | undefined;
    try {
      await writerReady;
      deletion = deleteVendor(vendor.id).then(() => {
        deletionSettled = true;
      });
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(deletionSettled).toBe(false);
      releaseWriter?.();
      await Promise.all([writer, deletion]);

      expect(
        await prisma.vendor.findUnique({ where: { id: vendor.id } }),
      ).toBeNull();
      expect(
        await prisma.evidence.count({ where: { assessmentId: assessment.id } }),
      ).toBe(0);
      await expect(storage.read(storageKey)).rejects.toThrow();
    } finally {
      releaseWriter?.();
      await writer.catch(() => undefined);
      await deletion?.catch(() => undefined);
      await storage.delete(storageKey).catch(() => undefined);
      await prisma.vendor.deleteMany({ where: { id: vendor.id } });
    }
  });

  it("uses vendor-then-assessment lock order for scoring, deletion, and recurring clones", async () => {
    const vendor = await prisma.vendor.create({
      data: {
        name: `${PREFIX} Lock Order Vendor`,
        contactEmail: "p48-lock-order@example.test",
      },
    });
    const template = await prisma.template.create({
      data: {
        name: `${PREFIX} Lock Order Template`,
        description: "",
        status: "PUBLISHED",
        version: 1,
      },
    });
    const section = await prisma.section.create({
      data: {
        templateId: template.id,
        title: "General",
        order: 0,
      },
    });
    await prisma.question.create({
      data: {
        sectionId: section.id,
        text: "Lock order question?",
        type: "YES_NO",
        riskWeight: "MEDIUM",
        required: true,
        order: 0,
      },
    });
    const assessment = await prisma.assessment.create({
      data: {
        vendorId: vendor.id,
        templateId: template.id,
        title: `${PREFIX} Lock Order Assessment`,
        status: "SENT",
        recurrence: "ANNUAL",
        nextRunAt: new Date("2026-01-25T00:00:00.000Z"),
      },
    });
    let signalHolderReady: (() => void) | undefined;
    const holderReady = new Promise<void>((resolve) => {
      signalHolderReady = resolve;
    });
    let releaseHolder: (() => void) | undefined;
    const holderGate = new Promise<void>((resolve) => {
      releaseHolder = resolve;
    });
    const holder = prisma.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT id FROM "vendors" WHERE id = ${vendor.id} FOR UPDATE
      `;
      signalHolderReady?.();
      await holderGate;
    });
    let operations: Promise<unknown>[] = [];
    try {
      await holderReady;
      operations = [
        scoreAssessment(assessment.id),
        deleteAssessment(assessment.id),
        deleteVendor(vendor.id),
        createRecurringAssessmentInstance({
          sourceAssessmentId: assessment.id,
          now: new Date("2026-01-31T12:00:00.000Z"),
          dueDate: "2026-02-21",
          nextRunAt: new Date("2026-04-30T00:00:00.000Z"),
        }),
      ];
      await new Promise((resolve) => setTimeout(resolve, 100));

      const assessmentStillFree = await prisma.$transaction(async (tx) => {
        const rows = await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM "assessments"
          WHERE id = ${assessment.id}
          FOR UPDATE SKIP LOCKED
        `;
        return rows.length;
      });
      expect(assessmentStillFree).toBe(1);

      releaseHolder?.();
      await holder;
      const results = await Promise.allSettled(operations);
      for (const result of results) {
        if (result.status === "rejected") {
          const message =
            result.reason instanceof Error
              ? result.reason.message
              : String(result.reason);
          const code =
            typeof result.reason === "object" &&
            result.reason !== null &&
            "code" in result.reason
              ? String((result.reason as { code?: unknown }).code)
              : "";
          expect(code).not.toBe("P2034");
          expect(code).not.toBe("40P01");
          expect(message).not.toMatch(/deadlock/i);
        }
      }
      expect(
        await prisma.vendor.findUnique({ where: { id: vendor.id } }),
      ).toBeNull();
      expect(
        await prisma.assessment.findUnique({ where: { id: assessment.id } }),
      ).toBeNull();
    } finally {
      releaseHolder?.();
      await holder.catch(() => undefined);
      await Promise.allSettled(operations);
      await prisma.vendor.deleteMany({ where: { id: vendor.id } });
      await prisma.template.deleteMany({ where: { id: template.id } });
    }
  });

  it("deleteVendor removes vendor attachments (DB rows + files)", async () => {
    const vendor = await prisma.vendor.create({
      data: {
        name: `${PREFIX} Vendor Att`,
        contactEmail: "p48att@example.test",
      },
    });

    const attachmentKey = `${vendor.id}/attachment-test.txt`;
    await storage.save(attachmentKey, Buffer.from("test", "utf8"));
    await prisma.attachment.create({
      data: {
        entityType: "Vendor",
        entityId: vendor.id,
        fileName: "attachment-test.txt",
        storageKey: attachmentKey,
        mimeType: "text/plain",
        sizeBytes: 4,
      },
    });

    await deleteVendor(vendor.id);

    expect(
      await prisma.vendor.findUnique({ where: { id: vendor.id } }),
    ).toBeNull();
    expect(
      await prisma.attachment.count({
        where: { entityType: "Vendor", entityId: vendor.id },
      }),
    ).toBe(0);
    await expect(storage.read(attachmentKey)).rejects.toThrow();
  });

  it("deleteVendor removes certification attachments (DB rows + files)", async () => {
    const vendor = await prisma.vendor.create({
      data: {
        name: `${PREFIX} Vendor Cert`,
        contactEmail: "p48cert@example.test",
      },
    });
    const certification = await prisma.vendorCertification.create({
      data: {
        vendorId: vendor.id,
        name: "SOC 2",
        expiresDate: new Date("2027-01-01"),
      },
    });

    const certKey = `${certification.id}/cert-attachment.txt`;
    await storage.save(certKey, Buffer.from("cert", "utf8"));
    await prisma.attachment.create({
      data: {
        entityType: "VendorCertification",
        entityId: certification.id,
        fileName: "cert-attachment.txt",
        storageKey: certKey,
        mimeType: "text/plain",
        sizeBytes: 4,
      },
    });

    await deleteVendor(vendor.id);

    expect(
      await prisma.vendor.findUnique({ where: { id: vendor.id } }),
    ).toBeNull();
    expect(
      await prisma.attachment.count({
        where: {
          entityType: "VendorCertification",
          entityId: certification.id,
        },
      }),
    ).toBe(0);
    await expect(storage.read(certKey)).rejects.toThrow();
  });

  it("deleteVendor removes DB rows before storage files and leaves files if DB fails", async () => {
    const { vendor, storageKey } = await createVendorWithEvidenceAssessment();
    const deleteSpy = vi.spyOn(storage, "delete");
    try {
      deleteSpy.mockImplementationOnce(async () => {
        expect(
          await prisma.vendor.findUnique({ where: { id: vendor.id } }),
        ).toBeNull();
      });
      await deleteVendor(vendor.id);
      expect(deleteSpy).toHaveBeenCalledWith(storageKey);
    } finally {
      deleteSpy.mockRestore();
    }

    const second = await createVendorWithEvidenceAssessment();
    const transactionSpy = vi
      .spyOn(prisma, "$transaction")
      .mockRejectedValueOnce(new Error("delete failed"));
    const secondDeleteSpy = vi.spyOn(storage, "delete");
    try {
      await expect(deleteVendor(second.vendor.id)).rejects.toThrow(
        "delete failed",
      );
      expect(secondDeleteSpy).not.toHaveBeenCalled();
      expect(
        await prisma.vendor.findUnique({ where: { id: second.vendor.id } }),
      ).not.toBeNull();
      await expect(storage.read(second.storageKey)).resolves.toBeTruthy();
    } finally {
      transactionSpy.mockRestore();
      secondDeleteSpy.mockRestore();
      await deleteVendor(second.vendor.id).catch(() => undefined);
    }
  });

  it("trust-center deletes commit DB rows before removing stored files", async () => {
    const imageKey = toManagedStorageKey("test-delete-order-badge.png");
    await storage.save(imageKey, Buffer.from("badge"));
    const badge = await prisma.trustCenterBadge.create({
      data: {
        title: `${PREFIX} Delete Order Badge`,
        imageKey,
        published: true,
      },
    });
    const deleteSpy = vi.spyOn(storage, "delete");
    try {
      deleteSpy.mockImplementationOnce(async () => {
        expect(
          await prisma.trustCenterBadge.findUnique({ where: { id: badge.id } }),
        ).toBeNull();
      });
      await deleteTrustBadge(badge.id);
      expect(deleteSpy).toHaveBeenCalledWith(imageKey);
    } finally {
      deleteSpy.mockRestore();
    }

    const failureKey = toManagedStorageKey("test-delete-order-sub.png");
    await storage.save(failureKey, Buffer.from("logo"));
    const subprocessor = await prisma.trustCenterSubprocessor.create({
      data: {
        name: `${PREFIX} Delete Order Subprocessor`,
        logoKey: failureKey,
        published: true,
      },
    });
    const rowDeleteSpy = vi
      .spyOn(prisma.trustCenterSubprocessor, "delete")
      .mockRejectedValueOnce(new Error("delete failed"));
    const failureDeleteSpy = vi.spyOn(storage, "delete");
    try {
      await expect(deleteTrustSubprocessor(subprocessor.id)).rejects.toThrow(
        "delete failed",
      );
      expect(failureDeleteSpy).not.toHaveBeenCalled();
    } finally {
      rowDeleteSpy.mockRestore();
      failureDeleteSpy.mockRestore();
      await prisma.trustCenterSubprocessor.deleteMany({
        where: { id: subprocessor.id },
      });
      await storage.delete(failureKey).catch(() => undefined);
    }

    const document = await prisma.trustCenterDocument.create({
      data: {
        title: `${PREFIX} Delete Order Document`,
        category: "POLICY",
        published: true,
      },
    });
    const documentKey = toManagedStorageKey("test-delete-order-doc.pdf");
    await storage.save(documentKey, Buffer.from("%PDF-1.4"));
    const attachment = await prisma.attachment.create({
      data: {
        entityType: "TrustCenterDocument",
        entityId: document.id,
        fileName: "doc.pdf",
        storageKey: documentKey,
        mimeType: "application/pdf",
        sizeBytes: 8,
      },
    });
    const transactionSpy = vi
      .spyOn(prisma, "$transaction")
      .mockRejectedValueOnce(new Error("delete failed"));
    const documentDeleteSpy = vi.spyOn(storage, "delete");
    try {
      await expect(deleteTrustDocument(document.id)).rejects.toThrow(
        "delete failed",
      );
      expect(documentDeleteSpy).not.toHaveBeenCalled();
      expect(
        await prisma.attachment.findUnique({ where: { id: attachment.id } }),
      ).not.toBeNull();
    } finally {
      transactionSpy.mockRestore();
      documentDeleteSpy.mockRestore();
      await prisma.attachment.deleteMany({
        where: { entityType: "TrustCenterDocument", entityId: document.id },
      });
      await prisma.trustCenterDocument.deleteMany({
        where: { id: document.id },
      });
      await storage.delete(documentKey).catch(() => undefined);
    }
  });

  it("deleteTrustDocument waits for concurrent attachment writers before snapshotting", async () => {
    const document = await prisma.trustCenterDocument.create({
      data: {
        title: `${PREFIX} Concurrent Document`,
        category: "POLICY",
        published: true,
      },
    });
    const storageKey = toManagedStorageKey("test-concurrent-delete-doc.pdf");
    await storage.save(storageKey, Buffer.from("%PDF-1.4"));
    let signalWriterReady: (() => void) | undefined;
    const writerReady = new Promise<void>((resolve) => {
      signalWriterReady = resolve;
    });
    let releaseWriter: (() => void) | undefined;
    const writerGate = new Promise<void>((resolve) => {
      releaseWriter = resolve;
    });
    const writer = prisma.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT id FROM "trust_center_documents" WHERE id = ${document.id} FOR UPDATE
      `;
      signalWriterReady!();
      await writerGate;
      await tx.attachment.create({
        data: {
          entityType: "TrustCenterDocument",
          entityId: document.id,
          fileName: "concurrent.pdf",
          storageKey,
          mimeType: "application/pdf",
          sizeBytes: 8,
        },
      });
    });
    await writerReady;

    const deletion = deleteTrustDocument(document.id);
    await new Promise((resolve) => setTimeout(resolve, 100));
    releaseWriter!();
    await Promise.all([writer, deletion]);

    expect(
      await prisma.trustCenterDocument.findUnique({
        where: { id: document.id },
      }),
    ).toBeNull();
    expect(
      await prisma.attachment.count({
        where: { entityType: "TrustCenterDocument", entityId: document.id },
      }),
    ).toBe(0);
    await expect(storage.read(storageKey)).rejects.toThrow();
  });

  it("deleteTemplate re-links child versions to the deleted template's parent", async () => {
    const v1 = await prisma.template.create({
      data: { name: `${PREFIX} T`, version: 1 },
    });
    const v2 = await prisma.template.create({
      data: { name: `${PREFIX} T`, version: 2, parentTemplateId: v1.id },
    });
    const v3 = await prisma.template.create({
      data: { name: `${PREFIX} T`, version: 3, parentTemplateId: v2.id },
    });

    await deleteTemplate(v2.id);

    expect(
      await prisma.template.findUnique({ where: { id: v2.id } }),
    ).toBeNull();
    const relinked = await prisma.template.findUnique({ where: { id: v3.id } });
    expect(relinked?.parentTemplateId).toBe(v1.id);
    expect(
      await prisma.template.findUnique({ where: { id: v1.id } }),
    ).not.toBeNull();
  });

  it("deleteTemplate refuses to delete a template referenced by assessments", async () => {
    const template = await prisma.template.create({
      data: { name: `${PREFIX} In Use`, version: 1 },
    });
    const vendor = await prisma.vendor.create({
      data: {
        name: `${PREFIX} In Use Vendor`,
        contactEmail: "p48-in-use@example.test",
      },
    });
    const assessment = await prisma.assessment.create({
      data: {
        vendorId: vendor.id,
        templateId: template.id,
        title: `${PREFIX} In Use Assessment`,
      },
    });

    const result = await deleteTemplate(template.id);

    expect(result).toEqual({
      deleted: false,
      reason: "inUse",
      assessmentCount: 1,
    });
    expect(
      await prisma.template.findUnique({ where: { id: template.id } }),
    ).not.toBeNull();
    const storedAssessment = await prisma.assessment.findUniqueOrThrow({
      where: { id: assessment.id },
      select: { templateId: true },
    });
    expect(storedAssessment.templateId).toBe(template.id);
  });
});
