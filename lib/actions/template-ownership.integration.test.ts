import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const authState = vi.hoisted(() => ({
  actor: {
    id: "template-actor",
    roleId: "template-role",
    permissions: [] as string[],
  },
}));

vi.mock("@/lib/auth", () => ({
  requirePermission: vi.fn(async () => authState.actor),
  getCurrentUser: vi.fn(async () => null),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string): never => {
    throw new Error(`REDIRECT:${url}`);
  }),
}));

vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
}));

import { prisma } from "@/lib/prisma";
import { PERMISSIONS } from "@/lib/permissions";
import { addQuestion, addSection, createTemplate } from "@/lib/db/templates";
import {
  deleteQuestionAction,
  deleteSectionAction,
  deleteTemplateAction,
  moveSectionAction,
  saveQuestionAction,
  updateSectionAction,
  updateTemplateAction,
} from "@/lib/actions/templates";

const PREFIX = "Template-Ownership";

let templateAId = "";
let templateBId = "";
let sectionAId = "";
let sectionBId = "";
let questionBId = "";

function formDataWith(fields: Record<string, string>): FormData {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    formData.set(key, value);
  }
  return formData;
}

beforeAll(async () => {
  authState.actor.permissions = [
    PERMISSIONS.TEMPLATES_VIEW,
    PERMISSIONS.TEMPLATES_EDIT,
  ];

  const templateA = await createTemplate({
    name: `${PREFIX} A`,
    description: "",
  });
  templateAId = templateA.id;
  const sectionA = await addSection(templateA.id, "Section A");
  sectionAId = sectionA.id;

  const templateB = await createTemplate({
    name: `${PREFIX} B`,
    description: "",
  });
  templateBId = templateB.id;
  const sectionB = await addSection(templateB.id, "Section B");
  sectionBId = sectionB.id;
  const questionB = await addQuestion(sectionB.id, {
    text: "Question B",
    helpText: "",
    type: "FREE_TEXT",
    riskWeight: "MEDIUM",
    required: true,
    options: [],
    expectedAnswer: "",
    conditionalLogic: { match: "all", rules: [] },
    controlIds: [],
  });
  questionBId = questionB.id;
});

afterAll(async () => {
  await prisma.template.deleteMany({
    where: { name: { startsWith: PREFIX } },
  });
  await prisma.$disconnect();
});

describe("template child ownership", () => {
  it("does not rename a section through another template", async () => {
    await updateSectionAction(
      formDataWith({
        templateId: templateAId,
        sectionId: sectionBId,
        title: "Hijacked section",
      }),
    );
    const section = await prisma.section.findUniqueOrThrow({
      where: { id: sectionBId },
      select: { title: true },
    });
    expect(section.title).toBe("Section B");
  });

  it("does not delete a section through another template", async () => {
    await deleteSectionAction(
      formDataWith({ templateId: templateAId, sectionId: sectionBId }),
    );
    const section = await prisma.section.findUnique({
      where: { id: sectionBId },
    });
    expect(section).not.toBeNull();
  });

  it("does not move a section through another template", async () => {
    await moveSectionAction(
      formDataWith({
        templateId: templateAId,
        sectionId: sectionBId,
        direction: "up",
      }),
    );
    const section = await prisma.section.findUnique({
      where: { id: sectionBId },
    });
    expect(section).not.toBeNull();
  });

  it("does not attach a question to another template's section", async () => {
    const result = await saveQuestionAction(
      undefined,
      formDataWith({
        templateId: templateAId,
        sectionId: sectionBId,
        text: "Injected question",
        type: "FREE_TEXT",
        riskWeight: "MEDIUM",
      }),
    );
    expect(result?.error).toBeTruthy();
    const questions = await prisma.question.findMany({
      where: { sectionId: sectionBId },
      select: { text: true },
    });
    expect(questions.map((question) => question.text)).toEqual(["Question B"]);
  });

  it("does not edit a question through another template", async () => {
    const result = await saveQuestionAction(
      undefined,
      formDataWith({
        templateId: templateAId,
        sectionId: sectionAId,
        questionId: questionBId,
        text: "Hijacked question",
        type: "FREE_TEXT",
        riskWeight: "MEDIUM",
      }),
    );
    expect(result?.error).toBeTruthy();
    const question = await prisma.question.findUniqueOrThrow({
      where: { id: questionBId },
      select: { text: true },
    });
    expect(question.text).toBe("Question B");
  });

  it("does not delete a question through another template", async () => {
    await deleteQuestionAction(
      formDataWith({ templateId: templateAId, questionId: questionBId }),
    );
    const question = await prisma.question.findUnique({
      where: { id: questionBId },
    });
    expect(question).not.toBeNull();
  });

  it("rejects unknown control IDs instead of throwing a foreign-key error", async () => {
    const result = await saveQuestionAction(
      undefined,
      formDataWith({
        templateId: templateAId,
        sectionId: sectionAId,
        text: "Question with bad control",
        type: "FREE_TEXT",
        riskWeight: "MEDIUM",
        controlIds: "missing-control-id",
      }),
    );
    expect(result).toEqual({ error: "invalidInput" });
    const created = await prisma.question.findFirst({
      where: { text: "Question with bad control" },
    });
    expect(created).toBeNull();
  });

  it("returns a validation error state for invalid template details", async () => {
    const result = await updateTemplateAction(
      undefined,
      formDataWith({
        templateId: templateAId,
        name: "   ",
        description: "Should not save",
      }),
    );
    expect(result).toEqual({ ok: false, message: "nameRequired" });
    const template = await prisma.template.findUniqueOrThrow({
      where: { id: templateAId },
      select: { name: true },
    });
    expect(template.name).toBe(`${PREFIX} A`);
  });

  it("updates valid template details and reports success", async () => {
    const result = await updateTemplateAction(
      undefined,
      formDataWith({
        templateId: templateAId,
        name: `${PREFIX} A Renamed`,
        description: "Updated details",
      }),
    );
    expect(result).toEqual({ ok: true, message: "" });
    const template = await prisma.template.findUniqueOrThrow({
      where: { id: templateAId },
      select: { name: true, description: true },
    });
    expect(template).toEqual({
      name: `${PREFIX} A Renamed`,
      description: "Updated details",
    });
  });

  it("returns typed/no-op results when editing published or missing templates", async () => {
    const published = await createTemplate({
      name: `${PREFIX} Published`,
      description: "",
    });
    await prisma.template.update({
      where: { id: published.id },
      data: { status: "PUBLISHED" },
    });

    await expect(
      updateTemplateAction(
        undefined,
        formDataWith({
          templateId: published.id,
          name: "Tampered",
          description: "",
        }),
      ),
    ).resolves.toEqual({ ok: false, message: "invalidInput" });
    await expect(
      saveQuestionAction(
        undefined,
        formDataWith({
          templateId: published.id,
          sectionId: sectionAId,
          text: "Injected",
          type: "FREE_TEXT",
          riskWeight: "MEDIUM",
        }),
      ),
    ).resolves.toEqual({ error: "invalidInput" });
    await expect(
      updateSectionAction(
        formDataWith({
          templateId: published.id,
          sectionId: sectionAId,
          title: "Tampered section",
        }),
      ),
    ).resolves.toBeUndefined();
    await expect(
      saveQuestionAction(
        undefined,
        formDataWith({
          templateId: "missing-template",
          sectionId: sectionAId,
          text: "Injected",
          type: "FREE_TEXT",
          riskWeight: "MEDIUM",
        }),
      ),
    ).resolves.toEqual({ error: "invalidInput" });

    const stored = await prisma.template.findUniqueOrThrow({
      where: { id: published.id },
      select: { name: true },
    });
    expect(stored.name).toBe(`${PREFIX} Published`);
  });

  it("blocks deleting a template used by assessments and redirects with the count", async () => {
    const template = await createTemplate({
      name: `${PREFIX} In Use`,
      description: "",
    });
    const vendor = await prisma.vendor.create({
      data: {
        name: `${PREFIX} In Use Vendor`,
        contactEmail: "template-ownership-in-use@example.test",
      },
    });
    const assessment = await prisma.assessment.create({
      data: {
        vendorId: vendor.id,
        templateId: template.id,
        title: `${PREFIX} In Use Assessment`,
      },
    });

    try {
      await expect(
        deleteTemplateAction(formDataWith({ templateId: template.id })),
      ).rejects.toThrow(`REDIRECT:/templates/${template.id}?deleteBlocked=1`);
      expect(
        await prisma.template.findUnique({ where: { id: template.id } }),
      ).not.toBeNull();
      const storedAssessment = await prisma.assessment.findUniqueOrThrow({
        where: { id: assessment.id },
        select: { templateId: true },
      });
      expect(storedAssessment.templateId).toBe(template.id);
    } finally {
      await prisma.assessment.deleteMany({
        where: { id: assessment.id },
      });
      await prisma.vendor.deleteMany({ where: { id: vendor.id } });
      await prisma.template.deleteMany({ where: { id: template.id } });
    }
  });

  it("deletes an existing draft template and redirects", async () => {
    const template = await createTemplate({
      name: `${PREFIX} Delete Me`,
      description: "",
    });
    await expect(
      deleteTemplateAction(formDataWith({ templateId: template.id })),
    ).rejects.toThrow("REDIRECT:/templates");
    expect(
      await prisma.template.findUnique({ where: { id: template.id } }),
    ).toBeNull();
  });

  it("returns quietly when deleting a template that no longer exists", async () => {
    await expect(
      deleteTemplateAction(formDataWith({ templateId: "missing-template" })),
    ).resolves.toBeUndefined();
  });

  it("rejects conditional logic that references another template's question", async () => {
    const question = await addQuestion(sectionAId, {
      text: "Question A",
      helpText: "",
      type: "FREE_TEXT",
      riskWeight: "MEDIUM",
      required: true,
      options: [],
      expectedAnswer: "",
      conditionalLogic: { match: "all", rules: [] },
      controlIds: [],
    });

    const result = await saveQuestionAction(
      undefined,
      formDataWith({
        templateId: templateAId,
        sectionId: sectionAId,
        questionId: question.id,
        text: "Question A",
        type: "FREE_TEXT",
        riskWeight: "MEDIUM",
        conditionalLogic: JSON.stringify({
          match: "all",
          rules: [
            {
              questionId: questionBId,
              operator: "equals",
              value: "YES",
            },
          ],
        }),
      }),
    );

    expect(result?.error).toBe("conditionalInvalid");
    const unchanged = await prisma.question.findUniqueOrThrow({
      where: { id: question.id },
      select: { conditionalLogic: true },
    });
    expect(unchanged.conditionalLogic).toBeNull();
  });

  it("rejects conditional logic that creates a cycle in the template editor", async () => {
    const first = await addQuestion(sectionAId, {
      text: "Cycle first",
      helpText: "",
      type: "FREE_TEXT",
      riskWeight: "MEDIUM",
      required: true,
      options: [],
      expectedAnswer: "",
      conditionalLogic: { match: "all", rules: [] },
      controlIds: [],
    });
    const second = await addQuestion(sectionAId, {
      text: "Cycle second",
      helpText: "",
      type: "FREE_TEXT",
      riskWeight: "MEDIUM",
      required: true,
      options: [],
      expectedAnswer: "",
      conditionalLogic: {
        match: "all",
        rules: [{ questionId: first.id, operator: "answered", value: "" }],
      },
      controlIds: [],
    });

    const result = await saveQuestionAction(
      undefined,
      formDataWith({
        templateId: templateAId,
        sectionId: sectionAId,
        questionId: first.id,
        text: "Cycle first",
        type: "FREE_TEXT",
        riskWeight: "MEDIUM",
        conditionalLogic: JSON.stringify({
          match: "all",
          rules: [{ questionId: second.id, operator: "answered", value: "" }],
        }),
      }),
    );

    expect(result?.error).toBe("conditionalInvalid");
    const unchanged = await prisma.question.findUniqueOrThrow({
      where: { id: first.id },
      select: { conditionalLogic: true },
    });
    expect(unchanged.conditionalLogic).toBeNull();
  });
});
