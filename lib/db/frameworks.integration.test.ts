import { afterAll, describe, expect, it } from "vitest";

import {
  deleteFrameworkIfUnmapped,
  getMappedControlCountForFramework,
  listControls,
  listFrameworks,
  listFrameworksWithSharedControls,
} from "@/lib/db/frameworks";
import { listSharedControlsForFramework } from "@/lib/db/customer-responsibility";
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
      expect(await deleteFrameworkIfUnmapped(framework.id)).toBe(false);

      await prisma.questionControl.deleteMany({
        where: { controlId: control.id },
      });
      expect(await deleteFrameworkIfUnmapped(framework.id)).toBe(true);
    } finally {
      await prisma.framework.deleteMany({ where: { id: framework.id } });
      await prisma.template.delete({ where: { id: template.id } });
    }
  });
});
