import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { saveCertificationWithAttachment } from "@/lib/db/certifications";
import { setControlSharedResponsibilityAndReconcile } from "@/lib/db/customer-responsibility";
import { lockLinkedVendorSnapshots } from "@/lib/db/shared-responsibility";
import { prisma } from "@/lib/prisma";
import { storage } from "@/lib/storage";

const PREFIX = `Shared Toggle ${randomUUID()}`;
const FRAMEWORK_NAME = `${PREFIX} Framework`;

let frameworkId = "";
let controlAId = "";
let controlBId = "";
let vendorId = "";
let certificationId = "";
let staleStorageKey = "";

async function cleanup() {
  if (staleStorageKey) {
    await storage.delete(staleStorageKey).catch(() => undefined);
  }
  await prisma.vendor.deleteMany({ where: { name: { startsWith: PREFIX } } });
  await prisma.framework.deleteMany({
    where: { name: { startsWith: PREFIX } },
  });
}

beforeAll(async () => {
  await cleanup();
  const framework = await prisma.framework.create({
    data: {
      name: FRAMEWORK_NAME,
      version: "1.0",
      controls: {
        create: [
          {
            domain: "General",
            code: "TOGGLE-A",
            title: "Toggle control A",
            guidance: "",
            order: 0,
            isSharedResponsibility: true,
          },
          {
            domain: "General",
            code: "TOGGLE-B",
            title: "Toggle control B",
            guidance: "",
            order: 1,
            isSharedResponsibility: false,
          },
        ],
      },
    },
    include: { controls: true },
  });
  frameworkId = framework.id;
  controlAId = framework.controls.find(
    (control) => control.code === "TOGGLE-A",
  )!.id;
  controlBId = framework.controls.find(
    (control) => control.code === "TOGGLE-B",
  )!.id;

  const vendor = await prisma.vendor.create({
    data: {
      name: `${PREFIX} Vendor`,
      contactEmail: "shared-toggle@example.test",
    },
  });
  vendorId = vendor.id;
  const saved = await saveCertificationWithAttachment({
    vendorId,
    input: {
      name: "SOC 2",
      expiresDate: "2030-01-01",
    },
    frameworkName: FRAMEWORK_NAME,
  });
  certificationId = saved.id;
});

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

async function actionCodesForCertification(): Promise<string[]> {
  const actions = await prisma.customerResponsibilityAction.findMany({
    where: { certificationId },
    orderBy: { controlCode: "asc" },
    select: { controlCode: true },
  });
  return actions.map((action) => action.controlCode);
}

describe("shared-responsibility control toggle reconciliation", () => {
  it("reconciles certifications when sharing and unsharing controls", async () => {
    const certification = await prisma.vendorCertification.findUniqueOrThrow({
      where: { id: certificationId },
      select: { frameworkName: true },
    });
    expect(certification.frameworkName).toBe(FRAMEWORK_NAME);
    expect(await actionCodesForCertification()).toEqual(["TOGGLE-A"]);

    const shared = await setControlSharedResponsibilityAndReconcile(
      controlBId,
      true,
    );
    expect(shared.control).toMatchObject({
      id: controlBId,
      frameworkId,
      isSharedResponsibility: true,
    });
    expect(shared.removedAttachmentKeys).toEqual([]);
    expect(shared.affectedVendorIds).toEqual([vendorId]);
    expect(await actionCodesForCertification()).toEqual([
      "TOGGLE-A",
      "TOGGLE-B",
    ]);

    const actionA = await prisma.customerResponsibilityAction.findFirstOrThrow({
      where: { certificationId, controlCode: "TOGGLE-A" },
      select: { id: true },
    });
    staleStorageKey = `mitch-risk/test/${PREFIX.replace(/\s+/g, "-")}.pdf`;
    await storage.save(staleStorageKey, Buffer.from("%PDF-1.4"));
    await prisma.attachment.create({
      data: {
        entityType: "CustomerResponsibilityAction",
        entityId: actionA.id,
        fileName: "stale.pdf",
        storageKey: staleStorageKey,
        mimeType: "application/pdf",
        sizeBytes: 8,
      },
    });

    const unshared = await setControlSharedResponsibilityAndReconcile(
      controlAId,
      false,
    );
    expect(unshared.removedAttachmentKeys).toEqual([staleStorageKey]);
    expect(await actionCodesForCertification()).toEqual(["TOGGLE-B"]);
    expect(
      await prisma.attachment.count({
        where: {
          entityType: "CustomerResponsibilityAction",
          entityId: actionA.id,
        },
      }),
    ).toBe(0);
    await expect(storage.read(staleStorageKey)).resolves.toBeDefined();
    await storage.delete(staleStorageKey);
    staleStorageKey = "";

    await setControlSharedResponsibilityAndReconcile(controlBId, false);
    expect(await actionCodesForCertification()).toEqual([]);
    const preserved = await prisma.vendorCertification.findUniqueOrThrow({
      where: { id: certificationId },
      select: { frameworkName: true },
    });
    expect(preserved.frameworkName).toBe(FRAMEWORK_NAME);

    await setControlSharedResponsibilityAndReconcile(controlBId, true);
    expect(await actionCodesForCertification()).toEqual(["TOGGLE-B"]);
  });

  it("locks vendors added after the initial linked certification snapshot", async () => {
    const snapshotVendor = await prisma.vendor.create({
      data: {
        name: `${PREFIX} Snapshot Vendor`,
        contactEmail: "shared-toggle-snapshot@example.test",
      },
      select: { id: true },
    });
    try {
      await prisma.$transaction(async (tx) => {
        let snapshotCount = 0;
        const snapshot = await lockLinkedVendorSnapshots(tx, async () => {
          snapshotCount += 1;
          return snapshotCount === 1
            ? [{ vendorId }]
            : [{ vendorId }, { vendorId: snapshotVendor.id }];
        });
        expect(snapshot).toEqual([
          { vendorId },
          { vendorId: snapshotVendor.id },
        ]);
        expect(snapshotCount).toBe(3);
        await expect(
          prisma.$transaction(async (probe) => {
            await probe.$queryRaw`
              SELECT id FROM "vendors" WHERE id = ${snapshotVendor.id} FOR UPDATE NOWAIT
            `;
          }),
        ).rejects.toThrow();
      });
    } finally {
      await prisma.vendor.deleteMany({ where: { id: snapshotVendor.id } });
    }
  });
});
