import { afterAll, describe, expect, it } from "vitest";

import {
  deleteFrameworkIfUnmapped,
  getMappedControlCountForFramework,
  listControls,
  listFrameworks,
} from "@/lib/db/frameworks";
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
