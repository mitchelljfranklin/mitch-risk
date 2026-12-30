import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  addQuestion,
  addSection,
  createTemplate,
  duplicateTemplate,
  getControlWithMappings,
  getTemplateForBuilder,
  moveQuestion,
  moveSection,
  TemplateConditionalLogicError,
  updateQuestion,
} from "@/lib/db/templates";
import { prisma } from "@/lib/prisma";
import { type QuestionInput } from "@/lib/schemas/template";

const PREFIX = "P54 Builder";

function buildQuestion(
  overrides: Partial<QuestionInput> & Pick<QuestionInput, "text" | "type">,
): QuestionInput {
  return {
    helpText: "",
    riskWeight: "MEDIUM",
    required: true,
    options: [],
    expectedAnswer: "",
    conditionalLogic: { match: "all", rules: [] },
    controlIds: [],
    ...overrides,
  };
}

async function cleanup() {
  await prisma.template.deleteMany({ where: { name: { startsWith: PREFIX } } });
}

beforeAll(cleanup);

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

describe("template builder — reorder / duplicate / mappings", () => {
  it("moves sections and questions", async () => {
    const template = await createTemplate({
      name: `${PREFIX} Reorder`,
      description: "",
    });
    const s1 = await addSection(template.id, "First");
    const s2 = await addSection(template.id, "Second");
    const q1 = await addQuestion(
      s1.id,
      buildQuestion({ text: "Q1", type: "YES_NO" }),
    );
    const q2 = await addQuestion(
      s1.id,
      buildQuestion({ text: "Q2", type: "YES_NO" }),
    );

    await moveSection(s2.id, "up");
    await moveQuestion(q2.id, "up");

    const built = await getTemplateForBuilder(template.id);
    if (!built) throw new Error("template missing");
    expect(built.sections.map((section) => section.title)).toEqual([
      "Second",
      "First",
    ]);
    const firstSection = built.sections.find(
      (section) => section.title === "First",
    );
    expect(firstSection?.questions.map((question) => question.id)).toEqual([
      q2.id,
      q1.id,
    ]);
  });

  it("allocates unique section and question orders under concurrency", async () => {
    const template = await createTemplate({
      name: `${PREFIX} Concurrent Order`,
      description: "",
    });
    const sections = await Promise.all(
      Array.from({ length: 5 }, (_, index) =>
        addSection(template.id, `Section ${index}`),
      ),
    );
    const sectionOrders = sections.map((section) => section.order).sort();
    expect(sectionOrders).toEqual([0, 1, 2, 3, 4]);

    const questions = await Promise.all(
      Array.from({ length: 5 }, (_, index) =>
        addQuestion(
          sections[0]!.id,
          buildQuestion({ text: `Question ${index}`, type: "YES_NO" }),
        ),
      ),
    );
    const questionOrders = questions.map((question) => question.order).sort();
    expect(questionOrders).toEqual([0, 1, 2, 3, 4]);
  });

  it("serializes concurrent moves without leaving duplicate orders", async () => {
    const template = await createTemplate({
      name: `${PREFIX} Concurrent Move`,
      description: "",
    });
    const sections = [];
    for (const title of ["A", "B", "C", "D"]) {
      sections.push(await addSection(template.id, title));
    }
    const lastSection = sections[3]!;
    await Promise.all([
      moveSection(lastSection.id, "up"),
      moveSection(lastSection.id, "up"),
    ]);
    const built = await getTemplateForBuilder(template.id);
    if (!built) throw new Error("template missing");
    expect(built.sections.map((section) => section.title)).toEqual([
      "A",
      "D",
      "B",
      "C",
    ]);
    expect(
      built.sections.map((section) => section.order).sort((a, b) => a - b),
    ).toEqual([0, 1, 2, 3]);
  });

  it("serializes concurrent updates so they cannot jointly create a conditional cycle", async () => {
    const template = await createTemplate({
      name: `${PREFIX} Concurrent Cycle`,
      description: "",
    });
    const section = await addSection(template.id, "Section");
    const firstInput = buildQuestion({ text: "First", type: "YES_NO" });
    const secondInput = buildQuestion({ text: "Second", type: "YES_NO" });
    const first = await addQuestion(section.id, firstInput);
    const second = await addQuestion(section.id, secondInput);

    const results = await Promise.allSettled([
      updateQuestion(first.id, {
        ...firstInput,
        conditionalLogic: {
          match: "all",
          rules: [{ questionId: second.id, operator: "answered", value: "" }],
        },
      }),
      updateQuestion(second.id, {
        ...secondInput,
        conditionalLogic: {
          match: "all",
          rules: [{ questionId: first.id, operator: "answered", value: "" }],
        },
      }),
    ]);

    const fulfilled = results.filter((result) => result.status === "fulfilled");
    const rejected = results.filter((result) => result.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0]?.reason).toBeInstanceOf(TemplateConditionalLogicError);

    const built = await getTemplateForBuilder(template.id);
    if (!built) throw new Error("template missing");
    const questions = built.sections[0]?.questions ?? [];
    const withLogic = questions.filter(
      (question) =>
        (question.conditionalLogic as { rules?: unknown[] } | null)?.rules
          ?.length,
    );
    expect(withLogic).toHaveLength(1);
  });

  it("duplicates a template as an independent copy with remapped conditions", async () => {
    const template = await createTemplate({
      name: `${PREFIX} Source`,
      description: "desc",
    });
    const section = await addSection(template.id, "Section");
    const gate = await addQuestion(
      section.id,
      buildQuestion({ text: "Do you enforce MFA?", type: "YES_NO" }),
    );
    await addQuestion(
      section.id,
      buildQuestion({
        text: "Which MFA method?",
        type: "FREE_TEXT",
        conditionalLogic: {
          match: "all",
          rules: [{ questionId: gate.id, operator: "equals", value: "YES" }],
        },
      }),
    );

    const cloneId = await duplicateTemplate(template.id);
    const clone = await getTemplateForBuilder(cloneId);
    if (!clone) throw new Error("clone missing");

    expect(clone.name).toBe(`${PREFIX} Source (copy)`);
    expect(clone.version).toBe(1);
    expect(clone.parentTemplateId).toBeNull();
    expect(clone.status).toBe("DRAFT");

    const cloneQuestions = clone.sections.flatMap(
      (section) => section.questions,
    );
    const cloneGate = cloneQuestions.find(
      (question) => question.text === "Do you enforce MFA?",
    );
    const cloneConditional = cloneQuestions.find(
      (q) => q.text === "Which MFA method?",
    );
    const rule = (
      cloneConditional?.conditionalLogic as { rules: { questionId: string }[] }
    ).rules[0];
    expect(rule.questionId).toBe(cloneGate?.id);
    expect(rule.questionId).not.toBe(gate.id);

    // Duplicating again yields a distinct "(copy 2)" name.
    const secondId = await duplicateTemplate(template.id);
    const second = await prisma.template.findUniqueOrThrow({
      where: { id: secondId },
    });
    expect(second.name).toBe(`${PREFIX} Source (copy 2)`);
  });

  it("returns mapped questions for a control", async () => {
    const control = await prisma.control.findFirst({ select: { id: true } });
    if (!control) throw new Error("no seeded control");

    const template = await createTemplate({
      name: `${PREFIX} Mapping`,
      description: "",
    });
    const section = await addSection(template.id, "Section");
    await addQuestion(
      section.id,
      buildQuestion({
        text: "Mapped question?",
        type: "YES_NO",
        controlIds: [control.id],
      }),
    );

    const mapped = await getControlWithMappings(control.id);
    if (!mapped) throw new Error("control missing");
    const templateIds = mapped.questionControls
      .filter((link) => link.question.section !== null)
      .map((link) => link.question.section.template.id);
    expect(templateIds).toContain(template.id);
  });
});
