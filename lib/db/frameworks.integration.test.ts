import { afterAll, describe, expect, it } from "vitest";

import {
  deleteFrameworkWithResponsibilityCleanup,
  getLatestFrameworkWithSharedControls,
  getMappedControlCountForFramework,
  listControls,
  listFrameworks,
  listFrameworksWithSharedControls,
} from "@/lib/db/frameworks";
import { listSharedControlsForFramework } from "@/lib/db/customer-responsibility";
import {
  createCertificationWithAttachmentAndLock,
  saveCertificationWithAttachment,
} from "@/lib/db/certifications";
import { prisma } from "@/lib/prisma";

afterAll(async () => {
  await prisma.$disconnect();
});

describe("frameworks library (integration)", () => {
  it("seeds all four frameworks with the expected control counts", async () => {
    const frameworks = await listFrameworks();
    const iso = frameworks.find((framework) => framework.name === "ISO 27001");
    const soc2 = frameworks.find((framework) => framework.name === "SOC 2");
    const nist = frameworks.find((framework) => framework.name === "NIST CSF");
    const e8 = frameworks.find(
      (framework) => framework.name === "Essential Eight",
    );

    expect(iso?._count.controls).toBe(93);
    expect(soc2?._count.controls).toBe(51);
    expect(nist?._count.controls).toBe(129);
    expect(e8?._count.controls).toBe(55);
  });

  it("filters controls by a case-insensitive search term", async () => {
    const frameworks = await listFrameworks();
    const iso = frameworks.find((framework) => framework.name === "ISO 27001");
    if (!iso) {
      throw new Error("ISO 27001 is not seeded");
    }

    const results = await listControls(iso.id, "cryptography");

    expect(results.length).toBeGreaterThan(0);
    expect(
      results.every((control) =>
        /cryptograph/i.test(`${control.title} ${control.guidance}`),
      ),
    ).toBe(true);
  });

  it("uses only the latest shared-control framework version for each name", async () => {
    const name = `Shared Controls Version Test ${Date.now()}`;
    await prisma.framework.create({
      data: {
        name,
        version: "1",
        createdAt: new Date("2026-01-01T00:00:00Z"),
        controls: {
          create: [
            {
              domain: "Old",
              code: "OLD-ONLY",
              title: "Old only control",
              guidance: "",
              order: 0,
              isSharedResponsibility: true,
            },
            {
              domain: "Shared",
              code: "SHARED",
              title: "Old shared title",
              guidance: "",
              order: 1,
              isSharedResponsibility: true,
            },
          ],
        },
      },
    });
    const latest = await prisma.framework.create({
      data: {
        name,
        version: "2",
        createdAt: new Date("2026-02-01T00:00:00Z"),
        controls: {
          create: [
            {
              domain: "Shared",
              code: "SHARED",
              title: "New shared title",
              guidance: "",
              order: 0,
              isSharedResponsibility: true,
            },
            {
              domain: "New",
              code: "NEW-ONLY",
              title: "New only control",
              guidance: "",
              order: 1,
              isSharedResponsibility: true,
            },
            {
              domain: "New",
              code: "NOT-SHARED",
              title: "Not shared control",
              guidance: "",
              order: 2,
              isSharedResponsibility: false,
            },
          ],
        },
      },
    });
    try {
      const options = await listFrameworksWithSharedControls();
      expect(options.filter((option) => option.name === name)).toHaveLength(1);
      expect(await listSharedControlsForFramework(name)).toEqual([
        { code: "SHARED", title: "New shared title" },
        { code: "NEW-ONLY", title: "New only control" },
      ]);
    } finally {
      await prisma.framework.deleteMany({ where: { name } });
    }
    expect(latest.version).toBe("2");
  });

  it("falls back to the latest framework version that still has shared controls", async () => {
    const name = `Shared Controls Fallback Test ${Date.now()}`;
    const older = await prisma.framework.create({
      data: {
        name,
        version: "1",
        createdAt: new Date("2026-01-01T00:00:00Z"),
        controls: {
          create: [
            {
              domain: "General",
              code: "OLD-SHARED",
              title: "Old shared control",
              guidance: "",
              order: 0,
              isSharedResponsibility: true,
            },
          ],
        },
      },
    });
    await prisma.framework.create({
      data: {
        name,
        version: "2",
        createdAt: new Date("2026-02-01T00:00:00Z"),
        controls: {
          create: [
            {
              domain: "General",
              code: "NEW-NOT-SHARED",
              title: "New not-shared control",
              guidance: "",
              order: 0,
              isSharedResponsibility: false,
            },
          ],
        },
      },
    });
    try {
      expect(await getLatestFrameworkWithSharedControls(name)).toEqual({
        id: older.id,
      });
      expect(
        (await listFrameworksWithSharedControls()).some(
          (option) => option.name === name,
        ),
      ).toBe(true);
      expect(await listSharedControlsForFramework(name)).toEqual([
        { code: "OLD-SHARED", title: "Old shared control" },
      ]);
    } finally {
      await prisma.framework.deleteMany({ where: { name } });
    }
  });

  it("counts mapped controls and refuses an unsafe delete", async () => {
    const suffix = Date.now();
    const framework = await prisma.framework.create({
      data: { name: `Mapping Test ${suffix}`, version: "1" },
    });
    const control = await prisma.control.create({
      data: {
        frameworkId: framework.id,
        domain: "D",
        code: `C-${suffix}`,
        title: "Mapped control",
        guidance: "",
      },
    });
    const template = await prisma.template.create({
      data: {
        name: `Mapping Test Template ${suffix}`,
        status: "DRAFT",
        version: 1,
      },
    });
    const section = await prisma.section.create({
      data: { templateId: template.id, title: "Section", order: 0 },
    });
    const question = await prisma.question.create({
      data: {
        sectionId: section.id,
        text: "Mapped question",
        type: "YES_NO",
        riskWeight: "LOW",
        required: false,
        order: 0,
      },
    });
    await prisma.questionControl.create({
      data: { questionId: question.id, controlId: control.id },
    });

    try {
      expect(await getMappedControlCountForFramework(framework.id)).toBe(1);
      expect(
        await deleteFrameworkWithResponsibilityCleanup(framework.id),
      ).toEqual({ deleted: false, removedAttachmentKeys: [] });

      await prisma.questionControl.deleteMany({
        where: { controlId: control.id },
      });
      expect(
        await deleteFrameworkWithResponsibilityCleanup(framework.id),
      ).toEqual({ deleted: true, removedAttachmentKeys: [] });
    } finally {
      await prisma.framework.deleteMany({ where: { id: framework.id } });
      await prisma.template.delete({ where: { id: template.id } });
    }
  });

  it("removes stale responsibility actions and attachments when deleting the last framework version", async () => {
    const suffix = Date.now();
    const name = `Responsibility Delete Test ${suffix}`;
    const framework = await prisma.framework.create({
      data: {
        name,
        version: "1",
        controls: {
          create: [
            {
              domain: "General",
              code: "DEL-1",
              title: "Shared control",
              guidance: "",
              order: 0,
              isSharedResponsibility: true,
            },
          ],
        },
      },
    });
    const vendor = await prisma.vendor.create({
      data: {
        name: `Responsibility Delete Vendor ${suffix}`,
        contactEmail: "responsibility-delete@example.test",
      },
    });
    const certification = await prisma.vendorCertification.create({
      data: {
        vendorId: vendor.id,
        name: "SOC 2",
        expiresDate: new Date(Date.UTC(2030, 0, 1)),
        frameworkName: name,
      },
    });
    const certAction = await prisma.customerResponsibilityAction.create({
      data: {
        vendorId: vendor.id,
        certificationId: certification.id,
        controlCode: "DEL-1",
        frameworkName: name,
        controlTitle: "Shared control",
      },
    });
    const orphanAction = await prisma.customerResponsibilityAction.create({
      data: {
        vendorId: vendor.id,
        controlCode: "OLD-1",
        frameworkName: name,
        controlTitle: "Old shared control",
      },
    });
    const certStorageKey = `mitch-risk/test/framework-delete-cert-${suffix}.pdf`;
    const orphanStorageKey = `mitch-risk/test/framework-delete-orphan-${suffix}.pdf`;
    await prisma.attachment.createMany({
      data: [
        {
          entityType: "CustomerResponsibilityAction",
          entityId: certAction.id,
          fileName: "cert.pdf",
          storageKey: certStorageKey,
          mimeType: "application/pdf",
          sizeBytes: 4,
        },
        {
          entityType: "CustomerResponsibilityAction",
          entityId: orphanAction.id,
          fileName: "orphan.pdf",
          storageKey: orphanStorageKey,
          mimeType: "application/pdf",
          sizeBytes: 6,
        },
      ],
    });

    try {
      const result = await deleteFrameworkWithResponsibilityCleanup(
        framework.id,
      );
      expect(result.deleted).toBe(true);
      expect(result.removedAttachmentKeys).toEqual(
        expect.arrayContaining([certStorageKey, orphanStorageKey]),
      );
      expect(result.removedAttachmentKeys).toHaveLength(2);
      expect(
        await prisma.customerResponsibilityAction.count({
          where: { frameworkName: name },
        }),
      ).toBe(0);
      expect(
        await prisma.attachment.count({
          where: {
            entityType: "CustomerResponsibilityAction",
            entityId: { in: [certAction.id, orphanAction.id] },
          },
        }),
      ).toBe(0);
    } finally {
      await prisma.attachment.deleteMany({
        where: { storageKey: { in: [certStorageKey, orphanStorageKey] } },
      });
      await prisma.vendor.deleteMany({ where: { id: vendor.id } });
      await prisma.framework.deleteMany({ where: { name } });
    }
  });

  it("reconciles actions to the remaining shared-control version when deleting a framework version", async () => {
    const suffix = Date.now();
    const name = `Responsibility Version Delete Test ${suffix}`;
    await prisma.framework.create({
      data: {
        name,
        version: "1",
        createdAt: new Date("2026-01-01T00:00:00.000Z"),
        controls: {
          create: [
            {
              domain: "General",
              code: "KEEP-1",
              title: "Fallback title",
              guidance: "",
              order: 0,
              isSharedResponsibility: true,
            },
            {
              domain: "General",
              code: "ADDED",
              title: "Fallback added control",
              guidance: "",
              order: 1,
              isSharedResponsibility: true,
            },
          ],
        },
      },
    });
    const latest = await prisma.framework.create({
      data: {
        name,
        version: "2",
        createdAt: new Date("2026-02-01T00:00:00.000Z"),
        controls: {
          create: [
            {
              domain: "General",
              code: "KEEP-1",
              title: "Latest title",
              guidance: "",
              order: 0,
              isSharedResponsibility: true,
            },
          ],
        },
      },
    });
    const vendor = await prisma.vendor.create({
      data: {
        name: `Responsibility Version Vendor ${suffix}`,
        contactEmail: "responsibility-version@example.test",
      },
    });
    const certification = await prisma.vendorCertification.create({
      data: {
        vendorId: vendor.id,
        name: "SOC 2",
        expiresDate: new Date(Date.UTC(2030, 0, 1)),
        frameworkName: name,
      },
    });
    const actionlessVendor = await prisma.vendor.create({
      data: {
        name: `Responsibility Version Actionless Vendor ${suffix}`,
        contactEmail: "responsibility-version-actionless@example.test",
      },
    });
    const actionlessCertification = await prisma.vendorCertification.create({
      data: {
        vendorId: actionlessVendor.id,
        name: "SOC 2",
        expiresDate: new Date(Date.UTC(2030, 0, 1)),
        frameworkName: name,
      },
    });
    const keptAction = await prisma.customerResponsibilityAction.create({
      data: {
        vendorId: vendor.id,
        certificationId: certification.id,
        controlCode: "KEEP-1",
        frameworkName: name,
        controlTitle: "Latest title",
      },
    });
    const staleAction = await prisma.customerResponsibilityAction.create({
      data: {
        vendorId: vendor.id,
        certificationId: certification.id,
        controlCode: "DROPPED",
        frameworkName: name,
        controlTitle: "Dropped control",
      },
    });
    const storageKey = `mitch-risk/test/framework-version-delete-${suffix}.pdf`;
    await prisma.attachment.create({
      data: {
        entityType: "CustomerResponsibilityAction",
        entityId: staleAction.id,
        fileName: "dropped.pdf",
        storageKey,
        mimeType: "application/pdf",
        sizeBytes: 7,
      },
    });

    try {
      const result = await deleteFrameworkWithResponsibilityCleanup(latest.id);
      expect(result).toEqual({
        deleted: true,
        removedAttachmentKeys: [storageKey],
      });
      const remainingActions =
        await prisma.customerResponsibilityAction.findMany({
          where: { vendorId: vendor.id, frameworkName: name },
          orderBy: { controlCode: "asc" },
          select: { id: true, controlCode: true, controlTitle: true },
        });
      expect(remainingActions).toEqual([
        {
          id: expect.any(String),
          controlCode: "ADDED",
          controlTitle: "Fallback added control",
        },
        {
          id: keptAction.id,
          controlCode: "KEEP-1",
          controlTitle: "Fallback title",
        },
      ]);
      const actionlessActions =
        await prisma.customerResponsibilityAction.findMany({
          where: { vendorId: actionlessVendor.id, frameworkName: name },
          orderBy: { controlCode: "asc" },
          select: {
            certificationId: true,
            controlCode: true,
            controlTitle: true,
          },
        });
      expect(actionlessActions).toEqual([
        {
          certificationId: actionlessCertification.id,
          controlCode: "ADDED",
          controlTitle: "Fallback added control",
        },
        {
          certificationId: actionlessCertification.id,
          controlCode: "KEEP-1",
          controlTitle: "Fallback title",
        },
      ]);
      expect(
        await prisma.attachment.count({
          where: {
            entityType: "CustomerResponsibilityAction",
            entityId: staleAction.id,
          },
        }),
      ).toBe(0);
    } finally {
      await prisma.attachment.deleteMany({ where: { storageKey } });
      await prisma.vendor.deleteMany({
        where: { id: { in: [vendor.id, actionlessVendor.id] } },
      });
      await prisma.framework.deleteMany({ where: { name } });
    }
  });

  it("serializes certification update reconciliation with framework deletion", async () => {
    const suffix = Date.now();
    const name = `Responsibility Race Update Test ${suffix}`;
    const framework = await prisma.framework.create({
      data: {
        name,
        version: "1",
        controls: {
          create: [
            {
              domain: "General",
              code: "RACE-1",
              title: "Race control",
              guidance: "",
              order: 0,
              isSharedResponsibility: true,
            },
          ],
        },
      },
    });
    const vendor = await prisma.vendor.create({
      data: {
        name: `Responsibility Race Update Vendor ${suffix}`,
        contactEmail: "responsibility-race-update@example.test",
      },
    });
    const certification = await prisma.vendorCertification.create({
      data: {
        vendorId: vendor.id,
        name: "SOC 2",
        expiresDate: new Date(Date.UTC(2030, 0, 1)),
        frameworkName: name,
      },
    });

    try {
      const [deletion] = await Promise.all([
        deleteFrameworkWithResponsibilityCleanup(framework.id),
        saveCertificationWithAttachment({
          vendorId: vendor.id,
          certificationId: certification.id,
          input: { name: "SOC 2", expiresDate: "2030-01-01" },
          frameworkName: name,
        }),
      ]);
      expect(deletion.deleted).toBe(true);
      expect(
        await prisma.customerResponsibilityAction.count({
          where: { vendorId: vendor.id, frameworkName: name },
        }),
      ).toBe(0);
    } finally {
      await prisma.vendor.deleteMany({ where: { id: vendor.id } });
      await prisma.framework.deleteMany({ where: { name } });
    }
  });

  it("serializes certification creation reconciliation with framework deletion", async () => {
    const suffix = Date.now();
    const name = `Responsibility Race Create Test ${suffix}`;
    const framework = await prisma.framework.create({
      data: {
        name,
        version: "1",
        controls: {
          create: [
            {
              domain: "General",
              code: "RACE-2",
              title: "Race control",
              guidance: "",
              order: 0,
              isSharedResponsibility: true,
            },
          ],
        },
      },
    });
    const vendor = await prisma.vendor.create({
      data: {
        name: `Responsibility Race Create Vendor ${suffix}`,
        contactEmail: "responsibility-race-create@example.test",
      },
    });
    const storageKey = `mitch-risk/test/framework-race-create-${suffix}.pdf`;

    try {
      const [deletion] = await Promise.all([
        deleteFrameworkWithResponsibilityCleanup(framework.id),
        createCertificationWithAttachmentAndLock({
          vendorId: vendor.id,
          data: {
            name: "SOC 2",
            expiresDate: new Date(Date.UTC(2030, 0, 1)),
            frameworkName: name,
          },
          attachment: {
            fileName: "certification.pdf",
            storageKey,
            mimeType: "application/pdf",
            sizeBytes: 5,
            displayName: "certification.pdf",
          },
        }),
      ]);
      expect(deletion.deleted).toBe(true);
      expect(
        await prisma.customerResponsibilityAction.count({
          where: { vendorId: vendor.id, frameworkName: name },
        }),
      ).toBe(0);
    } finally {
      await prisma.attachment.deleteMany({ where: { storageKey } });
      await prisma.vendor.deleteMany({ where: { id: vendor.id } });
      await prisma.framework.deleteMany({ where: { name } });
    }
  });
});
