import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({
  requirePermission: vi.fn().mockResolvedValue(undefined),
  getCurrentUser: vi.fn().mockResolvedValue(null),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
}));

import { prisma } from "@/lib/prisma";
import { storage } from "@/lib/storage";
import { deleteCertificationAction } from "@/lib/actions/certifications";
import {
  applySharedResponsibilityActions,
  upsertActionsForCertification,
} from "@/lib/db/customer-responsibility";

const PREFIX = `Cert Responsibility ${randomUUID()}`;

async function cleanup() {
  const vendors = await prisma.vendor.findMany({
    where: { name: { startsWith: PREFIX } },
    select: { id: true },
  });
  for (const vendor of vendors) {
    await prisma.attachment.deleteMany({
      where: {
        entityType: "CustomerResponsibilityAction",
        entityId: {
          in: (
            await prisma.customerResponsibilityAction.findMany({
              where: { vendorId: vendor.id },
              select: { id: true },
            })
          ).map((action) => action.id),
        },
      },
    });
    await prisma.vendor.deleteMany({ where: { id: vendor.id } });
  }
}

beforeAll(cleanup);

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

describe("certification responsibility cleanup (integration)", () => {
  it("deletes certification-linked actions and their attachments/files", async () => {
    const vendor = await prisma.vendor.create({
      data: {
        name: `${PREFIX} Vendor`,
        contactEmail: "cert-responsibility@example.test",
      },
    });
    const certification = await prisma.vendorCertification.create({
      data: {
        vendorId: vendor.id,
        name: "SOC 2",
        expiresDate: new Date(Date.UTC(2030, 0, 1)),
      },
    });
    await applySharedResponsibilityActions(
      vendor.id,
      certification.id,
      "SOC 2",
    );
    const actions = await prisma.customerResponsibilityAction.findMany({
      where: { certificationId: certification.id },
      select: { id: true },
    });
    expect(actions.length).toBeGreaterThan(0);
    const actionId = actions[0]!.id;
    const storageKey = `mitch-risk/test/${PREFIX.replace(/\s+/g, "-")}-evidence.pdf`;
    await storage.save(storageKey, Buffer.from("evidence"));
    await prisma.attachment.create({
      data: {
        entityType: "CustomerResponsibilityAction",
        entityId: actionId,
        fileName: "evidence.pdf",
        storageKey,
        mimeType: "application/pdf",
        sizeBytes: 8,
      },
    });

    const formData = new FormData();
    formData.set("certificationId", certification.id);
    await deleteCertificationAction(formData);

    expect(
      await prisma.customerResponsibilityAction.count({
        where: { vendorId: vendor.id },
      }),
    ).toBe(0);
    expect(
      await prisma.attachment.count({
        where: {
          entityType: "CustomerResponsibilityAction",
          entityId: actionId,
        },
      }),
    ).toBe(0);
    await expect(storage.read(storageKey)).rejects.toThrow();

    const recreated = await prisma.vendorCertification.create({
      data: {
        vendorId: vendor.id,
        name: "SOC 2",
        expiresDate: new Date(Date.UTC(2031, 0, 1)),
      },
    });
    await applySharedResponsibilityActions(vendor.id, recreated.id, "SOC 2");
    const sharedControls = await prisma.control.count({
      where: {
        framework: { name: "SOC 2" },
        isSharedResponsibility: true,
      },
    });
    expect(
      await prisma.customerResponsibilityAction.count({
        where: { vendorId: vendor.id, certificationId: recreated.id },
      }),
    ).toBe(sharedControls);
  });

  it("reuses a legacy null-certification action instead of creating a duplicate", async () => {
    const vendor = await prisma.vendor.create({
      data: {
        name: `${PREFIX} Legacy Vendor`,
        contactEmail: "legacy-responsibility@example.test",
      },
    });
    const certification = await prisma.vendorCertification.create({
      data: {
        vendorId: vendor.id,
        name: "SOC 2",
        expiresDate: new Date(Date.UTC(2030, 0, 1)),
      },
    });
    const legacyAction = await prisma.customerResponsibilityAction.create({
      data: {
        vendorId: vendor.id,
        certificationId: null,
        controlCode: "LEGACY-1",
        frameworkName: "Legacy Framework",
        controlTitle: "Legacy control",
        notes: "Keep this note",
      },
    });

    await upsertActionsForCertification(vendor.id, certification.id, [
      {
        controlCode: "LEGACY-1",
        frameworkName: "Legacy Framework",
        controlTitle: "Legacy control updated",
      },
    ]);

    const actions = await prisma.customerResponsibilityAction.findMany({
      where: { vendorId: vendor.id },
    });
    expect(actions).toHaveLength(1);
    expect(actions[0]).toMatchObject({
      id: legacyAction.id,
      certificationId: certification.id,
      notes: "Keep this note",
      controlTitle: "Legacy control updated",
    });

    await expect(
      prisma.customerResponsibilityAction.create({
        data: {
          vendorId: vendor.id,
          certificationId: null,
          controlCode: "LEGACY-2",
          frameworkName: "Legacy Framework",
          controlTitle: "Another",
        },
      }),
    ).resolves.toBeDefined();
    await expect(
      prisma.customerResponsibilityAction.create({
        data: {
          vendorId: vendor.id,
          certificationId: null,
          controlCode: "LEGACY-2",
          frameworkName: "Legacy Framework",
          controlTitle: "Duplicate",
        },
      }),
    ).rejects.toThrow();
  });

  it("keeps the cert-scoped action and retires a coexisting legacy null action", async () => {
    const vendor = await prisma.vendor.create({
      data: {
        name: `${PREFIX} Both Rows Vendor`,
        contactEmail: "both-rows@example.test",
      },
    });
    const certification = await prisma.vendorCertification.create({
      data: {
        vendorId: vendor.id,
        name: "SOC 2",
        expiresDate: new Date(Date.UTC(2030, 0, 1)),
      },
    });
    const certScopedAction = await prisma.customerResponsibilityAction.create({
      data: {
        vendorId: vendor.id,
        certificationId: certification.id,
        controlCode: "BOTH-1",
        frameworkName: "Both Framework",
        controlTitle: "Old title",
        status: "IN_PROGRESS",
      },
    });
    const legacyAction = await prisma.customerResponsibilityAction.create({
      data: {
        vendorId: vendor.id,
        certificationId: null,
        controlCode: "BOTH-1",
        frameworkName: "Both Framework",
        controlTitle: "Legacy title",
        notes: "Legacy note to preserve",
      },
    });
    const attachment = await prisma.attachment.create({
      data: {
        entityType: "CustomerResponsibilityAction",
        entityId: legacyAction.id,
        fileName: "legacy.pdf",
        storageKey: `mitch-risk/test/${PREFIX.replace(/\s+/g, "-")}-both.pdf`,
        mimeType: "application/pdf",
        sizeBytes: 6,
      },
    });

    await expect(
      upsertActionsForCertification(vendor.id, certification.id, [
        {
          controlCode: "BOTH-1",
          frameworkName: "Both Framework",
          controlTitle: "Updated title",
        },
      ]),
    ).resolves.toBe(1);

    const actions = await prisma.customerResponsibilityAction.findMany({
      where: { vendorId: vendor.id },
    });
    expect(actions).toHaveLength(1);
    expect(actions[0]).toMatchObject({
      id: certScopedAction.id,
      certificationId: certification.id,
      status: "IN_PROGRESS",
      controlTitle: "Updated title",
      notes: "Legacy note to preserve",
    });
    const movedAttachment = await prisma.attachment.findUnique({
      where: { id: attachment.id },
    });
    expect(movedAttachment?.entityId).toBe(certScopedAction.id);
  });
});
