import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  addQuestion,
  addSection,
  createNewVersion,
  createTemplate,
  deleteQuestion,
  deleteSection,
  getTemplateForBuilder,
  getTemplateVersionChain,
  importTemplateFromJson,
  moveQuestion,
  moveSection,
  publishTemplate,
  unpublishTemplate,
  updateTemplate,
  type TemplateImportJson,
} from "@/lib/db/templates";
import { prisma } from "@/lib/prisma";
import { type QuestionInput } from "@/lib/schemas/template";

const TEST_TEMPLATE_NAME = "P2 Integration Template";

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
  await prisma.template.deleteMany({
    where: { name: { startsWith: TEST_TEMPLATE_NAME } },
  });
}

beforeAll(cleanup);

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

describe("template builder (integration)", () => {
  it("persists all question types, mappings, and conditional logic, then versions correctly", async () => {
    const controls = await prisma.control.findMany({ take: 2 });
    expect(controls.length).toBe(2);
    const [controlA, controlB] = controls;

    const template = await createTemplate({
      name: TEST_TEMPLATE_NAME,
      description: "Phase 2 integration",
    });
    expect(template.status).toBe("DRAFT");
    expect(template.version).toBe(1);

    const access = await addSection(template.id, "Access Control");
    const encryption = await addSection(template.id, "Encryption");

    const mfa = await addQuestion(
      access.id,
      buildQuestion({
        text: "Do you enforce MFA?",
        type: "YES_NO",
        riskWeight: "CRITICAL",
        expectedAnswer: "YES",
        controlIds: [controlA.id],
      }),
    );

    await addQuestion(
      access.id,
      buildQuestion({
        text: "Which MFA method?",
        type: "MULTIPLE_CHOICE",
        riskWeight: "HIGH",
        options: ["TOTP", "SMS", "Hardware key"],
        expectedAnswer: "Hardware key",
        controlIds: [controlB.id],
        conditionalLogic: {
          match: "all",
          rules: [{ questionId: mfa.id, operator: "equals", value: "YES" }],
        },
      }),
    );

    await addQuestion(
      encryption.id,
      buildQuestion({
        text: "Minimum key length (bits)?",
        type: "NUMERIC",
        expectedAnswer: "256",
      }),
    );
    await addQuestion(
      encryption.id,
      buildQuestion({
        text: "Describe key management",
        type: "FREE_TEXT",
        required: false,
      }),
    );
    await addQuestion(
      encryption.id,
      buildQuestion({ text: "Last key rotation date", type: "DATE" }),
    );
    await addQuestion(
      encryption.id,
      buildQuestion({
        text: "Upload your cryptography policy",
        type: "FILE_UPLOAD",
      }),
    );

    const saved = await getTemplateForBuilder(template.id);
    if (!saved) {
      throw new Error("template not found");
    }

    expect(saved.sections.length).toBe(2);
    const savedQuestions = saved.sections.flatMap(
      (section) => section.questions,
    );
    expect(savedQuestions.length).toBe(6);
    expect(new Set(savedQuestions.map((question) => question.type))).toEqual(
      new Set([
        "YES_NO",
        "MULTIPLE_CHOICE",
        "NUMERIC",
        "FREE_TEXT",
        "DATE",
        "FILE_UPLOAD",
      ]),
    );

    const savedMfa = savedQuestions.find(
      (question) => question.text === "Do you enforce MFA?",
    );
    const savedMc = savedQuestions.find(
      (question) => question.text === "Which MFA method?",
    );
    const savedNumeric = savedQuestions.find(
      (question) => question.type === "NUMERIC",
    );
    if (!savedMfa || !savedMc || !savedNumeric) {
      throw new Error("expected questions missing");
    }

    expect(savedMfa.expectedAnswer).toBe("YES");
    expect(savedMfa.controls.map((link) => link.controlId)).toEqual([
      controlA.id,
    ]);
    expect(savedMc.options).toEqual(["TOTP", "SMS", "Hardware key"]);
    expect(savedMc.expectedAnswer).toBe("Hardware key");
    expect(savedNumeric.expectedAnswer).toBe(256);
    expect(
      (savedMc.conditionalLogic as { rules: { questionId: string }[] }).rules[0]
        .questionId,
    ).toBe(savedMfa.id);

    const published = await publishTemplate(template.id);
    if (!published) {
      throw new Error("template publish failed");
    }
    expect(published.status).toBe("PUBLISHED");

    const newVersionId = await createNewVersion(template.id);
    const clone = await getTemplateForBuilder(newVersionId);
    if (!clone) {
      throw new Error("clone not found");
    }

    expect(clone.version).toBe(2);
    expect(clone.status).toBe("DRAFT");
    expect(clone.parentTemplateId).toBe(template.id);

    const cloneQuestions = clone.sections.flatMap(
      (section) => section.questions,
    );
    expect(cloneQuestions.length).toBe(6);

    const cloneMfa = cloneQuestions.find(
      (question) => question.text === "Do you enforce MFA?",
    );
    const cloneMc = cloneQuestions.find(
      (question) => question.text === "Which MFA method?",
    );
    if (!cloneMfa || !cloneMc) {
      throw new Error("clone questions missing");
    }

    const cloneRule = (
      cloneMc.conditionalLogic as { rules: { questionId: string }[] }
    ).rules[0];
    expect(cloneRule.questionId).toBe(cloneMfa.id);
    expect(cloneRule.questionId).not.toBe(mfa.id);
    expect(cloneMc.controls.map((link) => link.controlId)).toEqual([
      controlB.id,
    ]);
  });
});

describe("template new question types (integration)", () => {
  it("persists COMBOBOX, MULTI_SELECT, and RATING question types", async () => {
    const controls = await prisma.control.findMany({ take: 1 });
    expect(controls.length).toBe(1);

    const template = await createTemplate({
      name: TEST_TEMPLATE_NAME + " v2",
      description: "New types",
    });
    const section = await addSection(template.id, "Section");

    await addQuestion(
      section.id,
      buildQuestion({
        text: "Cloud provider?",
        type: "COMBOBOX",
        options: ["AWS", "GCP", "Azure"],
        expectedAnswer: "AWS",
        controlIds: [controls[0].id],
      }),
    );
    await addQuestion(
      section.id,
      buildQuestion({
        text: "Compliance frameworks?",
        type: "MULTI_SELECT",
        options: ["SOC2", "ISO27001", "PCI", "HIPAA"],
        expectedAnswer: ["SOC2", "ISO27001"],
        controlIds: [controls[0].id],
      }),
    );
    await addQuestion(
      section.id,
      buildQuestion({
        text: "Rate maturity?",
        type: "RATING",
        expectedAnswer: 4,
      }),
    );

    const saved = await getTemplateForBuilder(template.id);
    if (!saved) throw new Error("template not found");

    const questions = saved.sections.flatMap((section) => section.questions);
    expect(questions.length).toBe(3);

    const combobox = questions.find(
      (question) => question.text === "Cloud provider?",
    );
    const multi = questions.find(
      (question) => question.text === "Compliance frameworks?",
    );
    const rating = questions.find(
      (question) => question.text === "Rate maturity?",
    );
    if (!combobox || !multi || !rating) throw new Error("questions missing");

    expect(combobox.type).toBe("COMBOBOX");
    expect(combobox.options).toEqual(["AWS", "GCP", "Azure"]);
    expect(combobox.expectedAnswer).toBe("AWS");
    expect(combobox.controls[0].controlId).toBe(controls[0].id);

    expect(multi.type).toBe("MULTI_SELECT");
    expect(multi.options).toEqual(["SOC2", "ISO27001", "PCI", "HIPAA"]);
    expect(multi.expectedAnswer).toEqual(["SOC2", "ISO27001"]);

    expect(rating.type).toBe("RATING");
    expect(rating.expectedAnswer).toBe(4);

    await prisma.template.deleteMany({
      where: { name: TEST_TEMPLATE_NAME + " v2" },
    });
  });

  it("stores a blank numeric expected answer as null instead of zero", async () => {
    const template = await createTemplate({
      name: `${TEST_TEMPLATE_NAME} Numeric`,
      description: "",
    });
    const section = await addSection(template.id, "Section");
    const blank = await addQuestion(
      section.id,
      buildQuestion({
        text: "Blank numeric",
        type: "NUMERIC",
        expectedAnswer: "",
      }),
    );
    const zero = await addQuestion(
      section.id,
      buildQuestion({
        text: "Zero numeric",
        type: "NUMERIC",
        expectedAnswer: 0,
      }),
    );

    expect(blank.expectedAnswer).toBeNull();
    expect(zero.expectedAnswer).toBe(0);

    await prisma.template.delete({ where: { id: template.id } });
  });
});

describe("template version chain", () => {
  it("returns sorted version chain for a template with multiple versions", async () => {
    const template = await createTemplate({
      name: TEST_TEMPLATE_NAME + " Chain",
      description: "Chain test",
    });
    const section = await addSection(template.id, "Section");
    await addQuestion(
      section.id,
      buildQuestion({ text: "Q1?", type: "YES_NO" }),
    );
    await publishTemplate(template.id);

    const v2Id = await createNewVersion(template.id);
    await publishTemplate(v2Id);

    const chain = await getTemplateVersionChain(template.id);
    expect(chain.length).toBeGreaterThanOrEqual(2);

    // From the child version we must still see the full lineage (root + child),
    // not just the current node and its descendants.
    const v2Chain = await getTemplateVersionChain(v2Id);
    expect(v2Chain.map((entry) => entry.id)).toEqual(
      chain.map((entry) => entry.id),
    );
    expect(v2Chain.some((entry) => entry.id === template.id)).toBe(true);
    expect(v2Chain.some((entry) => entry.id === v2Id)).toBe(true);

    await prisma.template.deleteMany({
      where: { name: TEST_TEMPLATE_NAME + " Chain" },
    });
  });

  it("allocates unique version numbers for concurrent new-version requests", async () => {
    const name = `${TEST_TEMPLATE_NAME} Concurrent Versions`;
    const template = await createTemplate({ name, description: "" });
    const section = await addSection(template.id, "Section");
    await addQuestion(
      section.id,
      buildQuestion({ text: "Q1?", type: "YES_NO" }),
    );
    await publishTemplate(template.id);
    try {
      const versionIds = await Promise.all([
        createNewVersion(template.id),
        createNewVersion(template.id),
        createNewVersion(template.id),
      ]);
      const versions = await prisma.template.findMany({
        where: { id: { in: versionIds } },
        select: { version: true },
      });
      expect(
        versions.map((entry) => entry.version).sort((a, b) => a - b),
      ).toEqual([2, 3, 4]);
    } finally {
      await prisma.template.deleteMany({ where: { name } });
    }
  });

  it("rejects edits once a template has been published", async () => {
    const name = `${TEST_TEMPLATE_NAME} Published Edit`;
    const template = await createTemplate({ name, description: "" });
    const section = await addSection(template.id, "Section");
    await addQuestion(
      section.id,
      buildQuestion({ text: "Q1?", type: "YES_NO" }),
    );
    await publishTemplate(template.id);
    try {
      await expect(addSection(template.id, "Blocked")).rejects.toThrow(
        "Template is missing or no longer editable.",
      );
      await expect(
        updateTemplate(template.id, { name: "Changed", description: "" }),
      ).rejects.toThrow("Template is missing or no longer editable.");
    } finally {
      await prisma.template.deleteMany({ where: { name } });
    }
  });

  it("serializes an in-flight edit against publication", async () => {
    const name = `${TEST_TEMPLATE_NAME} Publish Race`;
    const template = await createTemplate({ name, description: "" });
    const section = await addSection(template.id, "Section");
    await addQuestion(
      section.id,
      buildQuestion({ text: "Q1?", type: "YES_NO" }),
    );
    try {
      const results = await Promise.allSettled([
        publishTemplate(template.id),
        addSection(template.id, "Concurrent Section"),
      ]);
      expect(results[0].status).toBe("fulfilled");
      const status = await prisma.template.findUniqueOrThrow({
        where: { id: template.id },
        select: { status: true },
      });
      expect(status.status).toBe("PUBLISHED");
      if (results[1].status === "rejected") {
        expect(String(results[1].reason)).toContain(
          "Template is missing or no longer editable.",
        );
      }
    } finally {
      await prisma.template.deleteMany({ where: { name } });
    }
  });
});

describe("template import (integration)", () => {
  const IMPORT_TEMPLATE_NAME = TEST_TEMPLATE_NAME + " Import";

  beforeAll(async () => {
    await prisma.template.deleteMany({ where: { name: IMPORT_TEMPLATE_NAME } });
  });

  it("persists MULTI_SELECT expectedAnswer as an array and NUMERIC as a number", async () => {
    const result = await importTemplateFromJson({
      name: IMPORT_TEMPLATE_NAME,
      sections: [
        {
          title: "Section",
          questions: [
            {
              text: "Compliance frameworks?",
              type: "MULTI_SELECT",
              riskWeight: "MEDIUM",
              required: true,
              options: ["SOC2", "ISO27001", "PCI"],
              expectedAnswer: ["SOC2", "ISO27001"],
            },
            {
              text: "Minimum key length?",
              type: "NUMERIC",
              riskWeight: "HIGH",
              required: true,
              expectedAnswer: 256,
            },
          ],
        },
      ],
    });

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error);

    const saved = await getTemplateForBuilder(result.templateId);
    if (!saved) throw new Error("template not found");

    const questions = saved.sections.flatMap((section) => section.questions);
    const multi = questions.find(
      (question) => question.text === "Compliance frameworks?",
    );
    const numeric = questions.find(
      (question) => question.text === "Minimum key length?",
    );
    if (!multi || !numeric) throw new Error("questions missing");

    expect(multi.options).toEqual(["SOC2", "ISO27001", "PCI"]);
    expect(multi.expectedAnswer).toEqual(["SOC2", "ISO27001"]);
    expect(numeric.expectedAnswer).toBe(256);

    await prisma.template.deleteMany({ where: { name: IMPORT_TEMPLATE_NAME } });
  });

  it("rejects a MULTI_SELECT expectedAnswer that is not an array", async () => {
    const result = await importTemplateFromJson({
      name: IMPORT_TEMPLATE_NAME,
      sections: [
        {
          title: "Section",
          questions: [
            {
              text: "Compliance frameworks?",
              type: "MULTI_SELECT",
              riskWeight: "MEDIUM",
              required: true,
              options: ["SOC2", "ISO27001"],
              expectedAnswer: "SOC2",
            },
          ],
        },
      ],
    });

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("expected import to fail");
    expect(result.error).toMatch(/array of strings/);
  });

  it("rejects a choice expectedAnswer that is not among the options", async () => {
    const result = await importTemplateFromJson({
      name: IMPORT_TEMPLATE_NAME,
      sections: [
        {
          title: "Section",
          questions: [
            {
              text: "Cloud provider?",
              type: "COMBOBOX",
              riskWeight: "MEDIUM",
              required: true,
              options: ["AWS", "GCP"],
              expectedAnswer: "Azure",
            },
          ],
        },
      ],
    });

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("expected import to fail");
    expect(result.error).toMatch(/configured options/);
  });

  it("rejects a NUMERIC expectedAnswer that is not a number", async () => {
    const result = await importTemplateFromJson({
      name: IMPORT_TEMPLATE_NAME,
      sections: [
        {
          title: "Section",
          questions: [
            {
              text: "Minimum key length?",
              type: "NUMERIC",
              riskWeight: "HIGH",
              required: true,
              expectedAnswer: "256",
            },
          ],
        },
      ],
    });

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("expected import to fail");
    expect(result.error).toMatch(/number/);
  });

  it("persists MULTIPLE_CHOICE expectedAnswer as an array of accepted answers", async () => {
    const result = await importTemplateFromJson({
      name: IMPORT_TEMPLATE_NAME,
      sections: [
        {
          title: "Section",
          questions: [
            {
              text: "Implementation maturity?",
              type: "MULTIPLE_CHOICE",
              riskWeight: "HIGH",
              required: true,
              options: ["Not Done", "Implemented", "Optimized", "Perfect"],
              expectedAnswer: ["Optimized", "Perfect"],
            },
          ],
        },
      ],
    });

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error);

    const saved = await getTemplateForBuilder(result.templateId);
    if (!saved) throw new Error("template not found");

    const question = saved.sections[0].questions[0];
    expect(question.options).toEqual([
      "Not Done",
      "Implemented",
      "Optimized",
      "Perfect",
    ]);
    expect(question.expectedAnswer).toEqual(["Optimized", "Perfect"]);

    await prisma.template.deleteMany({ where: { name: IMPORT_TEMPLATE_NAME } });
  });

  it("rejects a MULTIPLE_CHOICE expectedAnswer that is a number", async () => {
    const result = await importTemplateFromJson({
      name: IMPORT_TEMPLATE_NAME,
      sections: [
        {
          title: "Section",
          questions: [
            {
              text: "Implementation maturity?",
              type: "MULTIPLE_CHOICE",
              riskWeight: "HIGH",
              required: true,
              options: ["Not Done", "Implemented"],
              expectedAnswer: 1,
            },
          ],
        },
      ],
    });

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("expected import to fail");
    expect(result.error).toMatch(/string/);
  });

  it("rejects a question with missing or blank text", async () => {
    const result = await importTemplateFromJson({
      name: IMPORT_TEMPLATE_NAME,
      sections: [
        {
          title: "Section",
          questions: [
            {
              text: "",
              type: "YES_NO",
              riskWeight: "HIGH",
            },
          ],
        },
      ],
    });

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("expected import to fail");
    expect(result.error).toMatch(/text is required/);
  });

  it("rejects malformed options and controlCodes shapes", async () => {
    const badOptions = await importTemplateFromJson({
      name: IMPORT_TEMPLATE_NAME,
      sections: [
        {
          title: "Section",
          questions: [
            {
              text: "Pick one?",
              type: "MULTIPLE_CHOICE",
              riskWeight: "HIGH",
              options: "Not Done, Implemented",
            },
          ],
        },
      ],
    });
    expect(badOptions.ok).toBe(false);
    if (badOptions.ok) throw new Error("expected import to fail");
    expect(badOptions.error).toMatch(/options must be an array of strings/);

    const badCodes = await importTemplateFromJson({
      name: IMPORT_TEMPLATE_NAME,
      sections: [
        {
          title: "Section",
          questions: [
            {
              text: "Covered?",
              type: "YES_NO",
              riskWeight: "MEDIUM",
              controlCodes: "A.5.1",
            },
          ],
        },
      ],
    });
    expect(badCodes.ok).toBe(false);
    if (badCodes.ok) throw new Error("expected import to fail");
    expect(badCodes.error).toMatch(/controlCodes must be an array of strings/);
  });

  it("persists explicit section and question order", async () => {
    const result = await importTemplateFromJson({
      name: IMPORT_TEMPLATE_NAME,
      sections: [
        {
          title: "Second Section",
          questions: [{ text: "Q2?", type: "YES_NO", riskWeight: "LOW" }],
        },
        {
          title: "First Section",
          questions: [
            { text: "Q1?", type: "YES_NO", riskWeight: "LOW" },
            {
              text: "Q3?",
              type: "COMBOBOX",
              riskWeight: "LOW",
              options: ["A", "B"],
              expectedAnswer: ["A"],
            },
          ],
        },
      ],
    });

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error);

    const saved = await getTemplateForBuilder(result.templateId);
    if (!saved) throw new Error("template not found");

    expect(saved.sections.map((section) => section.title)).toEqual([
      "Second Section",
      "First Section",
    ]);
    const first = saved.sections[1].questions;
    expect(first.map((question) => question.order)).toEqual([0, 1]);

    await prisma.template.deleteMany({ where: { name: IMPORT_TEMPLATE_NAME } });
  });

  it("accepts exported nullable fields and remaps conditional logic question ids", async () => {
    const name = "Import Round Trip Integration";
    const result = await importTemplateFromJson({
      name,
      description: null,
      sections: [
        {
          title: "Access",
          questions: [
            {
              id: "old-question-1",
              text: "Do you enforce MFA?",
              helpText: null,
              type: "YES_NO",
              riskWeight: "HIGH",
              required: true,
              options: null,
              expectedAnswer: null,
              conditionalLogic: null,
              controlCodes: [],
            },
            {
              id: "old-question-2",
              text: "Which method?",
              helpText: null,
              type: "MULTIPLE_CHOICE",
              riskWeight: "MEDIUM",
              required: false,
              options: ["TOTP", "SMS"],
              expectedAnswer: "TOTP",
              conditionalLogic: {
                match: "all",
                rules: [
                  {
                    questionId: "old-question-1",
                    operator: "equals",
                    value: "YES",
                  },
                ],
              },
              controlCodes: [],
            },
          ],
        },
      ],
    });

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error);
    const saved = await getTemplateForBuilder(result.templateId);
    if (!saved) throw new Error("template not found");
    const [first, second] = saved.sections[0].questions;
    expect(first).toBeDefined();
    expect(second).toBeDefined();
    const logic = second.conditionalLogic as {
      rules: { questionId: string }[];
    };
    expect(logic.rules[0]?.questionId).toBe(first.id);

    await prisma.template.deleteMany({ where: { name } });
  });

  it("normalizes whitespace in imported choice options and expected answers", async () => {
    const name = "Import Whitespace Choice Integration";
    await prisma.template.deleteMany({ where: { name } });
    const result = await importTemplateFromJson({
      name,
      description: null,
      sections: [
        {
          title: "Access",
          questions: [
            {
              id: "old-choice",
              text: "Which method?",
              type: "MULTIPLE_CHOICE",
              riskWeight: "MEDIUM",
              required: true,
              options: ["  TOTP  ", " SMS "],
              expectedAnswer: " TOTP ",
              controlCodes: [],
            },
            {
              id: "old-multi",
              text: "Which tools?",
              type: "MULTI_SELECT",
              riskWeight: "LOW",
              required: true,
              options: [" AWS ", "GCP"],
              expectedAnswer: [" AWS "],
              controlCodes: [],
            },
          ],
        },
      ],
    });

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error);
    const saved = await getTemplateForBuilder(result.templateId);
    if (!saved) throw new Error("template not found");
    const [choice, multi] = saved.sections[0].questions;
    expect(choice.options).toEqual(["TOTP", "SMS"]);
    expect(choice.expectedAnswer).toBe("TOTP");
    expect(multi.options).toEqual(["AWS", "GCP"]);
    expect(multi.expectedAnswer).toEqual(["AWS"]);
    await prisma.template.deleteMany({ where: { name } });
  });

  it("rejects imported template fields outside editor bounds", async () => {
    const baseQuestion = {
      id: "q1",
      text: "Do you enforce MFA?",
      type: "YES_NO",
      riskWeight: "HIGH",
      required: true,
    };
    const invalidPayloads: {
      label: string;
      payload: Record<string, unknown>;
    }[] = [
      {
        label: "template name",
        payload: {
          name: "x".repeat(201),
          sections: [{ title: "Access", questions: [baseQuestion] }],
        },
      },
      {
        label: "template description",
        payload: {
          name: "Bounds Import",
          description: "x".repeat(10001),
          sections: [{ title: "Access", questions: [baseQuestion] }],
        },
      },
      {
        label: "section title",
        payload: {
          name: "Bounds Import",
          sections: [{ title: "x".repeat(201), questions: [baseQuestion] }],
        },
      },
      {
        label: "question text",
        payload: {
          name: "Bounds Import",
          sections: [
            {
              title: "Access",
              questions: [{ ...baseQuestion, text: "x".repeat(2001) }],
            },
          ],
        },
      },
      {
        label: "question help text",
        payload: {
          name: "Bounds Import",
          sections: [
            {
              title: "Access",
              questions: [{ ...baseQuestion, helpText: "x".repeat(10001) }],
            },
          ],
        },
      },
      {
        label: "option count",
        payload: {
          name: "Bounds Import",
          sections: [
            {
              title: "Access",
              questions: [
                {
                  ...baseQuestion,
                  type: "MULTIPLE_CHOICE",
                  options: Array.from(
                    { length: 101 },
                    (_, index) => `Option ${index}`,
                  ),
                },
              ],
            },
          ],
        },
      },
      {
        label: "option length",
        payload: {
          name: "Bounds Import",
          sections: [
            {
              title: "Access",
              questions: [
                {
                  ...baseQuestion,
                  type: "MULTIPLE_CHOICE",
                  options: ["x".repeat(501)],
                },
              ],
            },
          ],
        },
      },
      {
        label: "expected answer",
        payload: {
          name: "Bounds Import",
          sections: [
            {
              title: "Access",
              questions: [
                {
                  ...baseQuestion,
                  type: "FREE_TEXT",
                  expectedAnswer: "x".repeat(2001),
                },
              ],
            },
          ],
        },
      },
      {
        label: "conditional rule count",
        payload: {
          name: "Bounds Import",
          sections: [
            {
              title: "Access",
              questions: [
                { ...baseQuestion, id: "q0" },
                {
                  ...baseQuestion,
                  id: "q1",
                  conditionalLogic: {
                    match: "all",
                    rules: Array.from({ length: 51 }, () => ({
                      questionId: "q0",
                      operator: "equals",
                      value: "YES",
                    })),
                  },
                },
              ],
            },
          ],
        },
      },
      {
        label: "conditional rule value",
        payload: {
          name: "Bounds Import",
          sections: [
            {
              title: "Access",
              questions: [
                { ...baseQuestion, id: "q0" },
                {
                  ...baseQuestion,
                  id: "q1",
                  conditionalLogic: {
                    match: "all",
                    rules: [
                      {
                        questionId: "q0",
                        operator: "equals",
                        value: "x".repeat(1001),
                      },
                    ],
                  },
                },
              ],
            },
          ],
        },
      },
    ];

    for (const testCase of invalidPayloads) {
      const result = await importTemplateFromJson(
        testCase.payload as unknown as TemplateImportJson,
      );
      expect(result.ok, testCase.label).toBe(false);
      if (result.ok) continue;
      expect(result.error, testCase.label).toMatch(/maximum allowed/);
    }
    expect(
      await prisma.template.count({ where: { name: "Bounds Import" } }),
    ).toBe(0);
  });

  it("returns a validation error instead of throwing for malformed structures", async () => {
    const result = await importTemplateFromJson(
      null as unknown as TemplateImportJson,
    );
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("expected import to fail");
    expect(result.error).toContain("Invalid template structure");
  });

  it("rejects malformed conditional logic instead of silently normalizing it", async () => {
    const name = "Import Invalid Conditional Logic";
    await prisma.template.deleteMany({ where: { name } });

    const baseQuestion = {
      id: "q1",
      text: "Do you enforce MFA?",
      type: "YES_NO",
      riskWeight: "HIGH",
      required: true,
      options: null,
      expectedAnswer: null,
      controlCodes: [],
    };
    const invalidLogicCases = [
      {
        match: "all",
        rules: [{ questionId: "q1", operator: "bogus", value: "YES" }],
      },
      {
        match: "sometimes",
        rules: [{ questionId: "q1", operator: "equals", value: "YES" }],
      },
      {
        match: "all",
        rules: [
          { questionId: "q1", operator: "equals", value: "YES" },
          { operator: "equals", value: "NO" },
        ],
      },
    ];

    for (const conditionalLogic of invalidLogicCases) {
      const result = await importTemplateFromJson({
        name,
        sections: [
          {
            title: "Access",
            questions: [
              baseQuestion,
              {
                text: "Which method?",
                type: "MULTIPLE_CHOICE",
                riskWeight: "MEDIUM",
                required: false,
                options: ["TOTP", "SMS"],
                expectedAnswer: "TOTP",
                conditionalLogic,
                controlCodes: [],
              },
            ],
          },
        ],
      });
      expect(result.ok).toBe(false);
      if (result.ok) throw new Error("expected import to fail");
      expect(result.error).toContain("conditionalLogic");
    }

    const created = await prisma.template.findFirst({ where: { name } });
    expect(created).toBeNull();
  });

  it("rejects self-referential and cyclic imported conditional logic", async () => {
    const name = "Import Cyclic Conditional Logic";
    await prisma.template.deleteMany({ where: { name } });
    const baseQuestion = (id: string, conditionalLogic: unknown = null) => ({
      id,
      text: `Question ${id}`,
      type: "YES_NO",
      riskWeight: "HIGH",
      required: true,
      options: null,
      expectedAnswer: null,
      conditionalLogic,
      controlCodes: [],
    });
    const cases: {
      label: string;
      questions: ReturnType<typeof baseQuestion>[];
    }[] = [
      {
        label: "self reference",
        questions: [
          baseQuestion("q1", {
            match: "all",
            rules: [{ questionId: "q1", operator: "equals", value: "YES" }],
          }),
        ],
      },
      {
        label: "two-question cycle",
        questions: [
          baseQuestion("q1", {
            match: "all",
            rules: [{ questionId: "q2", operator: "equals", value: "YES" }],
          }),
          baseQuestion("q2", {
            match: "all",
            rules: [{ questionId: "q1", operator: "equals", value: "YES" }],
          }),
        ],
      },
      {
        label: "three-question cycle",
        questions: [
          baseQuestion("q1", {
            match: "all",
            rules: [{ questionId: "q2", operator: "equals", value: "YES" }],
          }),
          baseQuestion("q2", {
            match: "all",
            rules: [{ questionId: "q3", operator: "equals", value: "YES" }],
          }),
          baseQuestion("q3", {
            match: "all",
            rules: [{ questionId: "q1", operator: "equals", value: "YES" }],
          }),
        ],
      },
    ];

    for (const testCase of cases) {
      const result = await importTemplateFromJson({
        name,
        sections: [{ title: "Access", questions: testCase.questions }],
      });
      expect(result.ok, testCase.label).toBe(false);
      if (result.ok) throw new Error(`expected ${testCase.label} to fail`);
      expect(result.error).toMatch(/conditional logic/i);
    }
    expect(await prisma.template.count({ where: { name } })).toBe(0);
  });

  it("keeps section and question order unique after deleting and adding items", async () => {
    const name = "Order Collision Test Template";
    await prisma.template.deleteMany({ where: { name } });
    const template = await createTemplate({ name, description: "" });
    try {
      const sectionA = await addSection(template.id, "A");
      const sectionB = await addSection(template.id, "B");
      const sectionC = await addSection(template.id, "C");
      expect(await deleteSection(sectionB.id)).toBe(true);
      expect(await deleteSection(sectionB.id)).toBe(false);
      const sectionD = await addSection(template.id, "D");

      let builder = await getTemplateForBuilder(template.id);
      expect(builder?.sections.map((section) => section.id)).toEqual([
        sectionA.id,
        sectionC.id,
        sectionD.id,
      ]);
      expect(builder?.sections.map((section) => section.order)).toEqual([
        0, 2, 3,
      ]);
      expect(
        new Set(builder?.sections.map((section) => section.order)).size,
      ).toBe(3);

      expect(await moveSection(sectionA.id, "up")).toBe(false);
      expect(await moveSection(sectionD.id, "up")).toBe(true);
      builder = await getTemplateForBuilder(template.id);
      expect(builder?.sections.map((section) => section.id)).toEqual([
        sectionA.id,
        sectionD.id,
        sectionC.id,
      ]);

      const questionA = await addQuestion(
        sectionA.id,
        buildQuestion({ text: "A?", type: "YES_NO" }),
      );
      const questionB = await addQuestion(
        sectionA.id,
        buildQuestion({ text: "B?", type: "YES_NO" }),
      );
      const questionC = await addQuestion(
        sectionA.id,
        buildQuestion({ text: "C?", type: "YES_NO" }),
      );
      expect(await deleteQuestion(questionB.id)).toBe(true);
      expect(await deleteQuestion(questionB.id)).toBe(false);
      const questionD = await addQuestion(
        sectionA.id,
        buildQuestion({ text: "D?", type: "YES_NO" }),
      );

      builder = await getTemplateForBuilder(template.id);
      const sectionAQuestions = builder?.sections.find(
        (section) => section.id === sectionA.id,
      )?.questions;
      expect(sectionAQuestions?.map((question) => question.id)).toEqual([
        questionA.id,
        questionC.id,
        questionD.id,
      ]);
      expect(sectionAQuestions?.map((question) => question.order)).toEqual([
        0, 2, 3,
      ]);

      expect(await moveQuestion(questionD.id, "up")).toBe(true);
      expect(await moveQuestion(questionA.id, "up")).toBe(false);
      builder = await getTemplateForBuilder(template.id);
      expect(
        builder?.sections
          .find((section) => section.id === sectionA.id)
          ?.questions.map((question) => question.id),
      ).toEqual([questionA.id, questionD.id, questionC.id]);
    } finally {
      await prisma.template.deleteMany({ where: { name } });
    }
  });

  it("returns null when publishing an empty or already-published template", async () => {
    const name = "Publish Guard Template";
    await prisma.template.deleteMany({ where: { name } });
    const template = await createTemplate({ name, description: "" });
    try {
      expect(await publishTemplate(template.id)).toBeNull();
      expect(
        (
          await prisma.template.findUniqueOrThrow({
            where: { id: template.id },
            select: { status: true },
          })
        ).status,
      ).toBe("DRAFT");

      expect(await unpublishTemplate(template.id)).toBeNull();
      expect(
        (
          await prisma.template.findUniqueOrThrow({
            where: { id: template.id },
            select: { status: true },
          })
        ).status,
      ).toBe("DRAFT");

      const section = await addSection(template.id, "General");
      await addQuestion(
        section.id,
        buildQuestion({ text: "Publishable?", type: "YES_NO" }),
      );
      expect((await publishTemplate(template.id))?.status).toBe("PUBLISHED");
      expect(await publishTemplate(template.id)).toBeNull();
      expect((await unpublishTemplate(template.id))?.status).toBe("DRAFT");
      expect(await unpublishTemplate(template.id)).toBeNull();

      await prisma.template.update({
        where: { id: template.id },
        data: { status: "ARCHIVED" },
      });
      expect(await unpublishTemplate(template.id)).toBeNull();
      expect(
        (
          await prisma.template.findUniqueOrThrow({
            where: { id: template.id },
            select: { status: true },
          })
        ).status,
      ).toBe("ARCHIVED");
    } finally {
      await prisma.template.deleteMany({ where: { name } });
    }
  });

  it("accepts empty conditional logic rules as a no-op", async () => {
    const name = "Import Empty Conditional Logic";
    await prisma.template.deleteMany({ where: { name } });

    const result = await importTemplateFromJson({
      name,
      sections: [
        {
          title: "Access",
          questions: [
            {
              text: "Do you enforce MFA?",
              type: "YES_NO",
              riskWeight: "HIGH",
              required: true,
              options: null,
              expectedAnswer: null,
              conditionalLogic: { match: "all", rules: [] },
              controlCodes: [],
            },
          ],
        },
      ],
    });

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error);
    const saved = await getTemplateForBuilder(result.templateId);
    expect(saved?.sections[0]?.questions[0]?.conditionalLogic).toBeNull();
    await prisma.template.deleteMany({ where: { name } });
  });
});
