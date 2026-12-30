import {
  Prisma,
  type QuestionType,
  type RiskWeight,
  TemplateStatus,
} from "../../prisma/generated/prisma/client";

import { copyJson } from "@/lib/json";
import { prisma } from "@/lib/prisma";
import {
  CONDITION_OPERATORS,
  hasConditionalLogicCycle,
  parseConditionalLogic,
  remapConditionalLogic,
} from "@/lib/portal";
import {
  CONDITIONAL_RULES_MAX_COUNT,
  CONDITION_VALUE_MAX_LENGTH,
  QUESTION_EXPECTED_ANSWER_MAX_ITEMS,
  QUESTION_EXPECTED_ANSWER_MAX_LENGTH,
  QUESTION_HELP_TEXT_MAX_LENGTH,
  QUESTION_OPTIONS_MAX_COUNT,
  QUESTION_OPTION_MAX_LENGTH,
  QUESTION_TEXT_MAX_LENGTH,
  QUESTION_TYPES,
  SECTION_TITLE_MAX_LENGTH,
  TEMPLATE_DESCRIPTION_MAX_LENGTH,
  TEMPLATE_NAME_MAX_LENGTH,
  expectedAnswerErrorKey,
  expectedAnswerOptionErrorKey,
  type QuestionInput,
  type TemplateInput,
  validateExpectedAnswer,
} from "@/lib/schemas/template";

export class TemplateUnavailableError extends Error {
  constructor(message = "Template is missing or no longer editable.") {
    super(message);
    this.name = "TemplateUnavailableError";
  }
}

export class TemplateConditionalLogicError extends Error {
  constructor(
    message = "Conditional logic cannot reference an unknown question or create a cycle.",
  ) {
    super(message);
    this.name = "TemplateConditionalLogicError";
  }
}

async function validateQuestionConditionalLogic(
  tx: Prisma.TransactionClient,
  templateId: string,
  questionId: string | null,
  logic: QuestionInput["conditionalLogic"],
): Promise<void> {
  if (logic.rules.length === 0) {
    return;
  }
  const templateQuestions = await tx.question.findMany({
    where: { section: { templateId } },
    select: { id: true, conditionalLogic: true },
  });
  const allowedControllerIds = new Set(
    templateQuestions
      .map((question) => question.id)
      .filter((id) => id !== questionId),
  );
  if (logic.rules.some((rule) => !allowedControllerIds.has(rule.questionId))) {
    throw new TemplateConditionalLogicError();
  }
  const editedQuestionId = questionId ?? "__new_question__";
  const questionsWithEdit = templateQuestions.map((question) =>
    question.id === editedQuestionId
      ? { ...question, conditionalLogic: logic }
      : question,
  );
  if (!questionsWithEdit.some((question) => question.id === editedQuestionId)) {
    questionsWithEdit.push({
      id: editedQuestionId,
      conditionalLogic: logic,
    });
  }
  if (hasConditionalLogicCycle(questionsWithEdit)) {
    throw new TemplateConditionalLogicError();
  }
}

async function lockTemplateForEdit(
  tx: Prisma.TransactionClient,
  templateId: string,
): Promise<void> {
  const rows = await tx.$queryRaw<{ status: string }[]>`
    SELECT status::text AS status FROM "templates" WHERE id = ${templateId} FOR UPDATE
  `;
  if (!rows[0] || rows[0].status !== "DRAFT") {
    throw new TemplateUnavailableError();
  }
}

export function listTemplates() {
  return prisma.template.findMany({
    orderBy: [{ name: "asc" }, { version: "asc" }, { id: "asc" }],
    include: { _count: { select: { sections: true } } },
  });
}

export function getTemplateStatus(id: string) {
  return prisma.template.findUnique({
    where: { id },
    select: { name: true, status: true },
  });
}

export function getTemplateMetadata(id: string) {
  return prisma.template.findUnique({
    where: { id },
    select: { name: true, description: true },
  });
}

export function getSectionForTemplate(templateId: string, sectionId: string) {
  return prisma.section.findFirst({
    where: { id: sectionId, templateId },
    select: { id: true },
  });
}

export function getQuestionForTemplate(templateId: string, questionId: string) {
  return prisma.question.findFirst({
    where: { id: questionId, section: { templateId } },
    select: { id: true },
  });
}

export function listPublishedTemplates() {
  return prisma.template.findMany({
    where: { status: "PUBLISHED" },
    orderBy: [{ name: "asc" }, { version: "desc" }, { id: "asc" }],
    select: { id: true, name: true, version: true },
  });
}

export function getQuestion(id: string) {
  return prisma.question.findUnique({
    where: { id },
    include: {
      controls: true,
      section: { select: { templateId: true } },
    },
  });
}

export async function listTemplateQuestions(templateId: string): Promise<
  {
    id: string;
    text: string;
    type: QuestionType;
    options: string[];
    conditionalLogic: Prisma.JsonValue | null;
  }[]
> {
  const sections = await prisma.section.findMany({
    where: { templateId },
    orderBy: [{ order: "asc" }, { createdAt: "asc" }, { id: "asc" }],
    include: {
      questions: {
        orderBy: [{ order: "asc" }, { createdAt: "asc" }, { id: "asc" }],
        select: {
          id: true,
          text: true,
          type: true,
          options: true,
          conditionalLogic: true,
        },
      },
    },
  });

  return sections.flatMap((section) =>
    section.questions.map((question) => ({
      id: question.id,
      text: question.text,
      type: question.type,
      options: Array.isArray(question.options)
        ? question.options.map(String)
        : [],
      conditionalLogic: question.conditionalLogic,
    })),
  );
}

const templateForBuilderInclude = {
  sections: {
    orderBy: [{ order: "asc" }, { createdAt: "asc" }, { id: "asc" }],
    include: {
      questions: {
        orderBy: [{ order: "asc" }, { createdAt: "asc" }, { id: "asc" }],
        include: {
          controls: {
            include: { control: { include: { framework: true } } },
          },
        },
      },
    },
  },
} satisfies Prisma.TemplateInclude;

export function getTemplateForBuilder(
  templateId: string,
  client: typeof prisma | Prisma.TransactionClient = prisma,
) {
  return client.template.findUnique({
    where: { id: templateId },
    include: templateForBuilderInclude,
  });
}

export type TemplateForBuilder = NonNullable<
  Awaited<ReturnType<typeof getTemplateForBuilder>>
>;

export function createTemplate(input: TemplateInput) {
  return prisma.template.create({
    data: { name: input.name, description: input.description || null },
  });
}

export function updateTemplate(id: string, input: TemplateInput) {
  return prisma.$transaction(async (tx) => {
    await lockTemplateForEdit(tx, id);
    return tx.template.update({
      where: { id },
      data: { name: input.name, description: input.description || null },
    });
  });
}

export function getTemplateVersionChain(templateId: string): Promise<
  {
    id: string;
    name: string;
    version: number;
    status: string;
    updatedAt: Date;
  }[]
> {
  return prisma.$queryRaw`
    WITH RECURSIVE ancestors AS (
      SELECT id, "parentTemplateId"
      FROM templates
      WHERE id = ${templateId}
      UNION ALL
      SELECT t.id, t."parentTemplateId"
      FROM templates t
      INNER JOIN ancestors a ON t.id = a."parentTemplateId"
    ),
    root AS (
      SELECT id FROM ancestors WHERE "parentTemplateId" IS NULL LIMIT 1
    ),
    chain AS (
      SELECT id, name, "version", "status", "parentTemplateId", "updatedAt"
      FROM templates
      WHERE id = COALESCE((SELECT id FROM root), ${templateId})
      UNION ALL
      SELECT t.id, t.name, t."version", t."status", t."parentTemplateId", t."updatedAt"
      FROM templates t
      INNER JOIN chain c ON t."parentTemplateId" = c.id
    )
    SELECT id, name, "version", "status", "updatedAt"
    FROM chain
    ORDER BY "version" ASC
  `;
}

export type DeleteTemplateResult =
  | { deleted: true }
  | { deleted: false; reason: "notFound" }
  | { deleted: false; reason: "inUse"; assessmentCount: number };

export async function deleteTemplate(
  id: string,
): Promise<DeleteTemplateResult> {
  return prisma.$transaction(async (tx) => {
    const rootRows = await tx.$queryRaw<{ id: string }[]>`
      WITH RECURSIVE ancestors AS (
        SELECT id, "parentTemplateId" FROM templates WHERE id = ${id}
        UNION ALL
        SELECT t.id, t."parentTemplateId"
        FROM templates t
        INNER JOIN ancestors a ON t.id = a."parentTemplateId"
      )
      SELECT id FROM ancestors WHERE "parentTemplateId" IS NULL LIMIT 1
    `;
    const rootId = rootRows[0]?.id ?? id;
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(1919246443, hashtext(${rootId}))::text`;
    const lockedRows = await tx.$queryRaw<
      { parentTemplateId: string | null }[]
    >`
      SELECT "parentTemplateId" FROM "templates" WHERE id = ${id} FOR UPDATE
    `;
    const target = lockedRows[0];
    if (!target) {
      return { deleted: false, reason: "notFound" };
    }
    const assessmentCount = await tx.assessment.count({
      where: { templateId: id },
    });
    if (assessmentCount > 0) {
      return { deleted: false, reason: "inUse", assessmentCount };
    }
    await tx.template.updateMany({
      where: { parentTemplateId: id },
      data: { parentTemplateId: target.parentTemplateId },
    });
    await tx.template.delete({ where: { id } });
    return { deleted: true };
  });
}

export async function addSection(templateId: string, title: string) {
  return prisma.$transaction(async (tx) => {
    await lockTemplateForEdit(tx, templateId);
    const highestOrder = await tx.section.aggregate({
      where: { templateId },
      _max: { order: true },
    });
    const order = (highestOrder._max.order ?? -1) + 1;
    return tx.section.create({ data: { templateId, title, order } });
  });
}

export function updateSection(id: string, title: string) {
  return prisma.$transaction(async (tx) => {
    const section = await tx.section.findUnique({
      where: { id },
      select: { templateId: true },
    });
    if (!section) throw new TemplateUnavailableError();
    await lockTemplateForEdit(tx, section.templateId);
    return tx.section.update({ where: { id }, data: { title } });
  });
}

async function pruneConditionalLogicReferences(
  tx: Prisma.TransactionClient,
  templateId: string,
  removedQuestionIds: ReadonlySet<string>,
): Promise<void> {
  if (removedQuestionIds.size === 0) return;
  const questions = await tx.question.findMany({
    where: { section: { templateId } },
    select: { id: true, conditionalLogic: true },
  });
  for (const question of questions) {
    const logic = parseConditionalLogic(question.conditionalLogic);
    if (!logic) continue;
    const remainingRules = logic.rules.filter(
      (rule) => !removedQuestionIds.has(rule.questionId),
    );
    if (remainingRules.length === logic.rules.length) continue;
    await tx.question.update({
      where: { id: question.id },
      data: {
        conditionalLogic:
          remainingRules.length > 0
            ? ({
                match: logic.match,
                rules: remainingRules,
              } as unknown as Prisma.InputJsonValue)
            : Prisma.DbNull,
      },
    });
  }
}

export async function deleteSection(id: string): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const located = await tx.section.findUnique({
      where: { id },
      select: { templateId: true },
    });
    if (!located) return false;
    await lockTemplateForEdit(tx, located.templateId);
    const section = await tx.section.findUnique({
      where: { id },
      select: {
        templateId: true,
        questions: { select: { id: true } },
      },
    });
    if (!section) return false;
    const removedIds = new Set(
      section.questions.map((question) => question.id),
    );
    await tx.section.delete({ where: { id } });
    await pruneConditionalLogicReferences(tx, section.templateId, removedIds);
    return true;
  });
}

function computeExpectedAnswer(
  type: QuestionType,
  raw: string | number | string[],
): Prisma.InputJsonValue | typeof Prisma.DbNull {
  if (raw === null || raw === undefined) {
    return Prisma.DbNull;
  }

  if (typeof raw === "string" && raw.trim() === "") {
    return Prisma.DbNull;
  }

  if (Array.isArray(raw)) {
    return raw.length > 0 ? raw : Prisma.DbNull;
  }

  if (type === "NUMERIC" || type === "RATING") {
    if (typeof raw === "number") {
      return Number.isFinite(raw) ? raw : Prisma.DbNull;
    }
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : Prisma.DbNull;
  }

  const trimmed = String(raw).trim();
  return trimmed || Prisma.DbNull;
}

function buildQuestionScalarFields(data: QuestionInput) {
  const options: Prisma.InputJsonValue =
    data.type === "MULTIPLE_CHOICE" ||
    data.type === "COMBOBOX" ||
    data.type === "MULTI_SELECT"
      ? data.options
      : [];
  const expectedAnswer = computeExpectedAnswer(data.type, data.expectedAnswer);
  const conditionalLogic: Prisma.InputJsonValue | typeof Prisma.DbNull =
    data.conditionalLogic.rules.length > 0
      ? (data.conditionalLogic as unknown as Prisma.InputJsonValue)
      : Prisma.DbNull;

  return {
    text: data.text,
    helpText: data.helpText || null,
    type: data.type,
    riskWeight: data.riskWeight,
    required: data.required,
    options,
    expectedAnswer,
    conditionalLogic,
  };
}

export async function addQuestion(sectionId: string, data: QuestionInput) {
  return prisma.$transaction(async (tx) => {
    const section = await tx.section.findUnique({
      where: { id: sectionId },
      select: { templateId: true },
    });
    if (!section) throw new TemplateUnavailableError();
    await lockTemplateForEdit(tx, section.templateId);
    await validateQuestionConditionalLogic(
      tx,
      section.templateId,
      null,
      data.conditionalLogic,
    );
    const highestOrder = await tx.question.aggregate({
      where: { sectionId },
      _max: { order: true },
    });
    const order = (highestOrder._max.order ?? -1) + 1;
    return tx.question.create({
      data: {
        sectionId,
        order,
        ...buildQuestionScalarFields(data),
        controls: {
          create: data.controlIds.map((controlId) => ({ controlId })),
        },
      },
    });
  });
}

export function updateQuestion(id: string, data: QuestionInput) {
  return prisma.$transaction(async (tx) => {
    const question = await tx.question.findUnique({
      where: { id },
      select: { section: { select: { templateId: true } } },
    });
    if (!question) throw new TemplateUnavailableError();
    await lockTemplateForEdit(tx, question.section.templateId);
    await validateQuestionConditionalLogic(
      tx,
      question.section.templateId,
      id,
      data.conditionalLogic,
    );
    await tx.questionControl.deleteMany({ where: { questionId: id } });
    return tx.question.update({
      where: { id },
      data: {
        ...buildQuestionScalarFields(data),
        controls: {
          create: data.controlIds.map((controlId) => ({ controlId })),
        },
      },
    });
  });
}

export function countExistingControls(
  controlIds: readonly string[],
): Promise<number> {
  const uniqueIds = [...new Set(controlIds)];
  if (uniqueIds.length === 0) {
    return Promise.resolve(0);
  }
  return prisma.control.count({ where: { id: { in: uniqueIds } } });
}

export async function deleteQuestion(id: string): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const located = await tx.question.findUnique({
      where: { id },
      select: { section: { select: { templateId: true } } },
    });
    if (!located) return false;
    await lockTemplateForEdit(tx, located.section.templateId);
    const question = await tx.question.findUnique({
      where: { id },
      select: { section: { select: { templateId: true } } },
    });
    if (!question) return false;
    await tx.question.delete({ where: { id } });
    await pruneConditionalLogicReferences(
      tx,
      question.section.templateId,
      new Set([id]),
    );
    return true;
  });
}

export function countTemplateQuestions(templateId: string): Promise<number> {
  return prisma.question.count({
    where: { section: { templateId } },
  });
}

export function publishTemplate(id: string) {
  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ id: string; status: string }[]>`
      SELECT id, status FROM "templates" WHERE id = ${id} FOR UPDATE
    `;
    if (!locked[0] || locked[0].status !== TemplateStatus.DRAFT) {
      return null;
    }
    const questionCount = await tx.question.count({
      where: { section: { templateId: id } },
    });
    if (questionCount === 0) {
      return null;
    }
    return tx.template.update({
      where: { id },
      data: { status: TemplateStatus.PUBLISHED },
    });
  });
}

export function unpublishTemplate(id: string) {
  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ id: string; status: string }[]>`
      SELECT id, status FROM "templates" WHERE id = ${id} FOR UPDATE
    `;
    if (!locked[0] || locked[0].status !== TemplateStatus.PUBLISHED) {
      return null;
    }
    return tx.template.update({
      where: { id },
      data: { status: TemplateStatus.DRAFT },
    });
  });
}

export async function createNewVersion(templateId: string): Promise<string> {
  return prisma.$transaction(async (tx) => {
    const rootRows = await tx.$queryRaw<{ id: string }[]>`
      WITH RECURSIVE ancestors AS (
        SELECT id, "parentTemplateId" FROM templates WHERE id = ${templateId}
        UNION ALL
        SELECT t.id, t."parentTemplateId"
        FROM templates t
        INNER JOIN ancestors a ON t.id = a."parentTemplateId"
      )
      SELECT id FROM ancestors WHERE "parentTemplateId" IS NULL LIMIT 1
    `;
    const rootId = rootRows[0]?.id ?? templateId;
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(1919246443, hashtext(${rootId}))::text`;
    const lockedSource = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "templates" WHERE id = ${templateId} FOR UPDATE
    `;
    if (!lockedSource[0]) {
      throw new TemplateUnavailableError();
    }
    const source = await tx.template.findUnique({
      where: { id: templateId },
      include: templateForBuilderInclude,
    });
    if (!source) {
      throw new TemplateUnavailableError();
    }
    const versionRows = await tx.$queryRaw<{ maxVersion: number | null }[]>`
      WITH RECURSIVE chain AS (
        SELECT id, "version" FROM templates WHERE id = ${rootId}
        UNION ALL
        SELECT t.id, t."version"
        FROM templates t
        INNER JOIN chain c ON t."parentTemplateId" = c.id
      )
      SELECT MAX("version")::int AS "maxVersion" FROM chain
    `;
    const nextVersion = (versionRows[0]?.maxVersion ?? source.version) + 1;

    const clone = await tx.template.create({
      data: {
        name: source.name,
        description: source.description,
        version: nextVersion,
        status: TemplateStatus.DRAFT,
        parentTemplateId: source.id,
      },
    });

    const questionIdMap = new Map<string, string>();

    for (const section of source.sections) {
      const newSection = await tx.section.create({
        data: {
          templateId: clone.id,
          title: section.title,
          order: section.order,
        },
      });

      for (const question of section.questions) {
        const newQuestion = await tx.question.create({
          data: {
            sectionId: newSection.id,
            text: question.text,
            helpText: question.helpText,
            type: question.type,
            riskWeight: question.riskWeight,
            required: question.required,
            options: copyJson(question.options),
            expectedAnswer: copyJson(question.expectedAnswer),
            conditionalLogic: Prisma.DbNull,
            order: question.order,
            controls: {
              create: question.controls.map((link) => ({
                controlId: link.controlId,
              })),
            },
          },
        });
        questionIdMap.set(question.id, newQuestion.id);
      }
    }

    await remapClonedConditionalLogic(tx, source, questionIdMap);

    return clone.id;
  });
}

type TemplateTx = Prisma.TransactionClient;

async function remapClonedConditionalLogic(
  tx: TemplateTx,
  source: TemplateForBuilder,
  questionIdMap: Map<string, string>,
): Promise<void> {
  for (const section of source.sections) {
    for (const question of section.questions) {
      const newId = questionIdMap.get(question.id);
      if (!newId) continue;
      const remapped = remapConditionalLogic(
        question.conditionalLogic,
        questionIdMap,
      );
      if (remapped) {
        await tx.question.update({
          where: { id: newId },
          data: {
            conditionalLogic: remapped as unknown as Prisma.InputJsonValue,
          },
        });
      }
    }
  }
}

async function uniqueCopyName(base: string): Promise<string> {
  let candidate = `${base} (copy)`;
  let attempt = 2;
  while (await prisma.template.findFirst({ where: { name: candidate } })) {
    candidate = `${base} (copy ${attempt})`;
    attempt += 1;
  }
  return candidate;
}

export async function duplicateTemplate(templateId: string): Promise<string> {
  const source = await getTemplateForBuilder(templateId);
  if (!source) {
    throw new TemplateUnavailableError();
  }
  const name = await uniqueCopyName(source.name);

  return prisma.$transaction(async (tx) => {
    const clone = await tx.template.create({
      data: {
        name,
        description: source.description,
        version: 1,
        status: TemplateStatus.DRAFT,
      },
    });

    const questionIdMap = new Map<string, string>();

    for (const section of source.sections) {
      const newSection = await tx.section.create({
        data: {
          templateId: clone.id,
          title: section.title,
          order: section.order,
        },
      });

      for (const question of section.questions) {
        const newQuestion = await tx.question.create({
          data: {
            sectionId: newSection.id,
            text: question.text,
            helpText: question.helpText,
            type: question.type,
            riskWeight: question.riskWeight,
            required: question.required,
            options: copyJson(question.options),
            expectedAnswer: copyJson(question.expectedAnswer),
            conditionalLogic: Prisma.DbNull,
            order: question.order,
            controls: {
              create: question.controls.map((link) => ({
                controlId: link.controlId,
              })),
            },
          },
        });
        questionIdMap.set(question.id, newQuestion.id);
      }
    }

    await remapClonedConditionalLogic(tx, source, questionIdMap);

    return clone.id;
  });
}

export async function moveSection(
  sectionId: string,
  direction: "up" | "down",
): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const located = await tx.section.findUnique({
      where: { id: sectionId },
      select: { templateId: true },
    });
    if (!located) return false;
    await lockTemplateForEdit(tx, located.templateId);
    const section = await tx.section.findUnique({
      where: { id: sectionId },
      select: { id: true, order: true, templateId: true },
    });
    if (!section) return false;
    const neighbor = await tx.section.findFirst({
      where: {
        templateId: section.templateId,
        id: { not: section.id },
        order:
          direction === "up" ? { lt: section.order } : { gt: section.order },
      },
      orderBy: [{ order: direction === "up" ? "desc" : "asc" }, { id: "asc" }],
      select: { id: true, order: true },
    });
    if (!neighbor) return false;
    await tx.section.update({
      where: { id: section.id },
      data: { order: neighbor.order },
    });
    await tx.section.update({
      where: { id: neighbor.id },
      data: { order: section.order },
    });
    return true;
  });
}

export async function moveQuestion(
  questionId: string,
  direction: "up" | "down",
): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const located = await tx.question.findUnique({
      where: { id: questionId },
      select: { section: { select: { templateId: true } } },
    });
    if (!located) return false;
    await lockTemplateForEdit(tx, located.section.templateId);
    const question = await tx.question.findUnique({
      where: { id: questionId },
      select: { id: true, order: true, sectionId: true },
    });
    if (!question) return false;
    const neighbor = await tx.question.findFirst({
      where: {
        sectionId: question.sectionId,
        id: { not: question.id },
        order:
          direction === "up" ? { lt: question.order } : { gt: question.order },
      },
      orderBy: [{ order: direction === "up" ? "desc" : "asc" }, { id: "asc" }],
      select: { id: true, order: true },
    });
    if (!neighbor) return false;
    await tx.question.update({
      where: { id: question.id },
      data: { order: neighbor.order },
    });
    await tx.question.update({
      where: { id: neighbor.id },
      data: { order: question.order },
    });
    return true;
  });
}

export function getControlWithMappings(controlId: string) {
  return prisma.control.findUnique({
    where: { id: controlId },
    include: {
      framework: true,
      questionControls: {
        include: {
          question: {
            select: {
              id: true,
              text: true,
              section: {
                select: {
                  templateId: true,
                  template: {
                    select: {
                      id: true,
                      name: true,
                      version: true,
                      status: true,
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  });
}

export type TemplateImportJson = {
  name: string;
  description?: string | null;
  sections: {
    title: string;
    questions: {
      id?: string | null;
      text: string;
      helpText?: string | null;
      type: string;
      riskWeight: string;
      required?: boolean;
      options?: unknown;
      expectedAnswer?: unknown;
      conditionalLogic?: unknown;
      controlCodes?: unknown;
    }[];
  }[];
};

export type TemplateImportResult =
  { ok: true; templateId: string; name: string } | { ok: false; error: string };

export type TemplateImportTranslator = (
  key: string,
  values?: Record<string, string | number>,
) => string;

const CHOICE_QUESTION_TYPES = new Set([
  "MULTIPLE_CHOICE",
  "COMBOBOX",
  "MULTI_SELECT",
]);

function isStringArray(value: unknown): value is string[] {
  return (
    Array.isArray(value) && value.every((entry) => typeof entry === "string")
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isSupportedExpectedAnswerShape(value: unknown): boolean {
  return (
    typeof value === "string" ||
    typeof value === "number" ||
    isStringArray(value)
  );
}

function importTooLongMessage(
  translate: TemplateImportTranslator | undefined,
  where: string,
  field: string,
  max: number,
): string {
  return translate
    ? translate("tooLong", { where, field, max })
    : `${where}: ${field} exceeds the maximum allowed (${max}).`;
}

type NormalizedImportConditionalLogic = {
  match: "all" | "any";
  rules: { questionId: string; operator: string; value: string }[];
};

function normalizeImportedConditionalLogic(
  value: unknown,
): NormalizedImportConditionalLogic | null {
  if (!isRecord(value)) return null;

  let matchValue: unknown = value.match;
  let rulesSource: unknown = value.rules;
  if (
    value.match === undefined &&
    value.rules === undefined &&
    typeof value.questionId === "string" &&
    "equals" in value
  ) {
    if (value.equals !== undefined && typeof value.equals !== "string") {
      return null;
    }
    matchValue = "all";
    rulesSource = [
      {
        questionId: value.questionId,
        operator: "equals",
        value: typeof value.equals === "string" ? value.equals : "",
      },
    ];
  }

  if (matchValue !== "all" && matchValue !== "any") return null;
  if (!Array.isArray(rulesSource)) return null;

  const rules: NormalizedImportConditionalLogic["rules"] = [];
  for (const rawRule of rulesSource) {
    if (!isRecord(rawRule)) return null;
    if (
      typeof rawRule.questionId !== "string" ||
      rawRule.questionId.trim() === ""
    ) {
      return null;
    }
    if (
      typeof rawRule.operator !== "string" ||
      !(CONDITION_OPERATORS as readonly string[]).includes(rawRule.operator)
    ) {
      return null;
    }
    if (rawRule.value !== undefined && typeof rawRule.value !== "string") {
      return null;
    }
    rules.push({
      questionId: rawRule.questionId,
      operator: rawRule.operator,
      value: typeof rawRule.value === "string" ? rawRule.value : "",
    });
  }

  return { match: matchValue, rules };
}

/**
 * Control codes are unique per framework ([frameworkId, code]), so a code
 * matching more than one control row necessarily spans frameworks and cannot
 * be resolved from a template JSON that has no framework concept.
 */
export function findAmbiguousControlCodes(
  controls: { code: string }[],
): string[] {
  const countByCode = new Map<string, number>();
  for (const control of controls) {
    countByCode.set(control.code, (countByCode.get(control.code) ?? 0) + 1);
  }
  return [...countByCode.entries()]
    .filter(([, count]) => count > 1)
    .map(([code]) => code)
    .sort();
}

function validateTemplateQuestions(
  data: TemplateImportJson,
  translate?: TemplateImportTranslator,
): string | null {
  if (!isRecord(data)) {
    return translate
      ? translate("invalidStructure")
      : "Invalid template structure.";
  }
  if (typeof data.name !== "string" || data.name.trim() === "") {
    return translate ? translate("nameRequired") : "Template name is required.";
  }
  if (data.name.trim().length > TEMPLATE_NAME_MAX_LENGTH) {
    return importTooLongMessage(
      translate,
      "Template",
      "name",
      TEMPLATE_NAME_MAX_LENGTH,
    );
  }
  if (
    data.description !== undefined &&
    data.description !== null &&
    typeof data.description !== "string"
  ) {
    return translate
      ? translate("descriptionType", { where: "Template" })
      : "Template: description must be a string when provided.";
  }
  if (
    typeof data.description === "string" &&
    data.description.trim().length > TEMPLATE_DESCRIPTION_MAX_LENGTH
  ) {
    return importTooLongMessage(
      translate,
      "Template",
      "description",
      TEMPLATE_DESCRIPTION_MAX_LENGTH,
    );
  }
  if (!Array.isArray(data.sections) || data.sections.length === 0) {
    return translate
      ? translate("sectionsRequired")
      : "Template must contain at least one section.";
  }

  const sourceIds = new Set<string>();
  for (const section of data.sections) {
    if (!isRecord(section) || !Array.isArray(section.questions)) continue;
    for (const question of section.questions) {
      if (
        isRecord(question) &&
        typeof question.id === "string" &&
        question.id.trim() !== ""
      ) {
        sourceIds.add(question.id);
      }
    }
  }

  const validTypes: string[] = [...QUESTION_TYPES];
  const validWeights = ["CRITICAL", "HIGH", "MEDIUM", "LOW"];
  const conditionalEdges = new Map<string, string[]>();
  const conditionalWhereById = new Map<string, string>();

  for (const [sectionIndex, section] of data.sections.entries()) {
    if (!isRecord(section)) {
      return translate
        ? translate("invalidStructure")
        : "Invalid template structure.";
    }
    if (typeof section.title !== "string" || section.title.trim() === "") {
      return translate
        ? translate("sectionTitleRequired", { number: sectionIndex + 1 })
        : `Section ${sectionIndex + 1}: title is required.`;
    }
    if (section.title.trim().length > SECTION_TITLE_MAX_LENGTH) {
      return importTooLongMessage(
        translate,
        `Section ${sectionIndex + 1}`,
        "title",
        SECTION_TITLE_MAX_LENGTH,
      );
    }
    if (!Array.isArray(section.questions)) {
      return translate
        ? translate("questionsArray", { title: section.title })
        : `Section "${section.title}": questions must be an array.`;
    }
    for (const [questionIndex, question] of section.questions.entries()) {
      const where = `Section "${section.title}", question ${questionIndex + 1}`;
      if (!isRecord(question)) {
        return translate
          ? translate("invalidStructure")
          : "Invalid template structure.";
      }
      if (typeof question.text !== "string" || question.text.trim() === "") {
        return translate
          ? translate("textRequired", { where })
          : `${where}: text is required.`;
      }
      if (question.text.trim().length > QUESTION_TEXT_MAX_LENGTH) {
        return importTooLongMessage(
          translate,
          where,
          "text",
          QUESTION_TEXT_MAX_LENGTH,
        );
      }
      if (
        question.id !== undefined &&
        question.id !== null &&
        typeof question.id !== "string"
      ) {
        return translate
          ? translate("invalidStructure")
          : "Invalid template structure.";
      }
      if (
        question.helpText !== undefined &&
        question.helpText !== null &&
        typeof question.helpText !== "string"
      ) {
        return translate
          ? translate("helpTextType", { where })
          : `${where}: helpText must be a string when provided.`;
      }
      if (
        typeof question.helpText === "string" &&
        question.helpText.trim().length > QUESTION_HELP_TEXT_MAX_LENGTH
      ) {
        return importTooLongMessage(
          translate,
          where,
          "helpText",
          QUESTION_HELP_TEXT_MAX_LENGTH,
        );
      }
      if (
        typeof question.type !== "string" ||
        !validTypes.includes(question.type)
      ) {
        return translate
          ? translate("unknownType", { where, type: String(question.type) })
          : `${where}: unknown type "${String(question.type)}".`;
      }
      if (
        typeof question.riskWeight !== "string" ||
        !validWeights.includes(question.riskWeight)
      ) {
        return translate
          ? translate("unknownRiskWeight", {
              where,
              weight: String(question.riskWeight),
            })
          : `${where}: unknown risk weight "${String(question.riskWeight)}".`;
      }
      if (
        question.required !== undefined &&
        question.required !== null &&
        typeof question.required !== "boolean"
      ) {
        return translate
          ? translate("requiredType", { where })
          : `${where}: required must be a boolean when provided.`;
      }
      if (
        question.options !== undefined &&
        question.options !== null &&
        !isStringArray(question.options)
      ) {
        return translate
          ? translate("optionsType", { where })
          : `${where}: options must be an array of strings.`;
      }
      if (
        isStringArray(question.options) &&
        question.options.some((entry) => entry.trim() === "")
      ) {
        return translate
          ? translate("optionsType", { where })
          : `${where}: options must be an array of non-empty strings.`;
      }
      if (
        isStringArray(question.options) &&
        question.options.length > QUESTION_OPTIONS_MAX_COUNT
      ) {
        return importTooLongMessage(
          translate,
          where,
          "options",
          QUESTION_OPTIONS_MAX_COUNT,
        );
      }
      if (
        isStringArray(question.options) &&
        question.options.some(
          (entry) => entry.trim().length > QUESTION_OPTION_MAX_LENGTH,
        )
      ) {
        return importTooLongMessage(
          translate,
          where,
          "options",
          QUESTION_OPTION_MAX_LENGTH,
        );
      }
      if (
        CHOICE_QUESTION_TYPES.has(question.type) &&
        (!isStringArray(question.options) || question.options.length === 0)
      ) {
        return translate
          ? translate("optionsType", { where })
          : `${where}: choice questions require at least one option.`;
      }
      if (
        question.expectedAnswer !== undefined &&
        question.expectedAnswer !== null &&
        !isSupportedExpectedAnswerShape(question.expectedAnswer)
      ) {
        return translate
          ? translate("expectedAnswerType", { where })
          : `${where}: expectedAnswer must be a string, number, or array of strings.`;
      }
      if (
        typeof question.expectedAnswer === "string" &&
        question.expectedAnswer.trim().length >
          QUESTION_EXPECTED_ANSWER_MAX_LENGTH
      ) {
        return importTooLongMessage(
          translate,
          where,
          "expectedAnswer",
          QUESTION_EXPECTED_ANSWER_MAX_LENGTH,
        );
      }
      if (isStringArray(question.expectedAnswer)) {
        if (
          question.expectedAnswer.length > QUESTION_EXPECTED_ANSWER_MAX_ITEMS
        ) {
          return importTooLongMessage(
            translate,
            where,
            "expectedAnswer",
            QUESTION_EXPECTED_ANSWER_MAX_ITEMS,
          );
        }
        if (
          question.expectedAnswer.some(
            (entry) => entry.trim().length > QUESTION_OPTION_MAX_LENGTH,
          )
        ) {
          return importTooLongMessage(
            translate,
            where,
            "expectedAnswer",
            QUESTION_OPTION_MAX_LENGTH,
          );
        }
      }
      const expectedAnswerKey = expectedAnswerErrorKey(
        question.type as QuestionType,
        question.expectedAnswer,
      );
      if (expectedAnswerKey) {
        if (translate) {
          return translate(`expectedAnswer.${expectedAnswerKey}`, { where });
        }
        return `${where}: ${validateExpectedAnswer(
          question.type as QuestionType,
          question.expectedAnswer,
        )}`;
      }
      if (
        expectedAnswerOptionErrorKey(
          question.type as QuestionType,
          isStringArray(question.options) ? question.options : [],
          question.expectedAnswer,
        )
      ) {
        return translate
          ? translate("expectedAnswer.optionMissing", { where })
          : `${where}: expectedAnswer must match one of the configured options.`;
      }
      if (
        question.controlCodes !== undefined &&
        question.controlCodes !== null &&
        !isStringArray(question.controlCodes)
      ) {
        return translate
          ? translate("controlCodesType", { where })
          : `${where}: controlCodes must be an array of strings.`;
      }
      if (
        question.conditionalLogic !== undefined &&
        question.conditionalLogic !== null
      ) {
        const normalizedLogic = normalizeImportedConditionalLogic(
          question.conditionalLogic,
        );
        if (
          !normalizedLogic ||
          JSON.stringify(normalizedLogic).length > 10_000
        ) {
          return translate
            ? translate("conditionalLogicType", { where })
            : `${where}: conditionalLogic must be a valid object with rules.`;
        }
        if (normalizedLogic.rules.length > CONDITIONAL_RULES_MAX_COUNT) {
          return importTooLongMessage(
            translate,
            where,
            "conditionalLogic",
            CONDITIONAL_RULES_MAX_COUNT,
          );
        }
        if (
          normalizedLogic.rules.some(
            (rule) => rule.value.length > CONDITION_VALUE_MAX_LENGTH,
          )
        ) {
          return importTooLongMessage(
            translate,
            where,
            "conditionalLogic",
            CONDITION_VALUE_MAX_LENGTH,
          );
        }
        for (const rule of normalizedLogic.rules) {
          if (!sourceIds.has(rule.questionId)) {
            return translate
              ? translate("conditionalLogicReference", {
                  where,
                  id: rule.questionId,
                })
              : `${where}: conditionalLogic references unknown question id "${rule.questionId}".`;
          }
        }
        const questionId =
          typeof question.id === "string" && question.id.trim() !== ""
            ? question.id
            : "";
        if (questionId) {
          const ruleIds = normalizedLogic.rules.map((rule) => rule.questionId);
          if (ruleIds.includes(questionId)) {
            return translate
              ? translate("conditionalLogicCycle", { where })
              : `${where}: conditional logic cannot reference itself or form a cycle.`;
          }
          conditionalEdges.set(questionId, ruleIds);
          conditionalWhereById.set(questionId, where);
        }
      }
    }
  }

  const visitState = new Map<string, 1 | 2>();
  for (const startId of conditionalEdges.keys()) {
    if (visitState.has(startId)) continue;
    const stack: { id: string; nextIndex: number }[] = [
      { id: startId, nextIndex: 0 },
    ];
    visitState.set(startId, 1);
    while (stack.length > 0) {
      const frame = stack[stack.length - 1]!;
      const neighbors = conditionalEdges.get(frame.id) ?? [];
      if (frame.nextIndex >= neighbors.length) {
        visitState.set(frame.id, 2);
        stack.pop();
        continue;
      }
      const neighborId = neighbors[frame.nextIndex]!;
      frame.nextIndex += 1;
      const neighborState = visitState.get(neighborId);
      if (neighborState === 1) {
        const where =
          conditionalWhereById.get(neighborId) ??
          conditionalWhereById.get(frame.id) ??
          "";
        return translate
          ? translate("conditionalLogicCycle", { where })
          : `${where}: conditional logic cannot reference itself or form a cycle.`;
      }
      if (neighborState === 2) continue;
      visitState.set(neighborId, 1);
      stack.push({ id: neighborId, nextIndex: 0 });
    }
  }

  return null;
}

function normalizeImportedOptions(type: string, options: unknown): string[] {
  if (!CHOICE_QUESTION_TYPES.has(type) || !isStringArray(options)) {
    return [];
  }
  return options
    .map((option) => option.trim())
    .filter((option) => option !== "");
}

function normalizeImportedExpectedAnswer(
  expectedAnswer: unknown,
): Prisma.JsonValue | null {
  if (expectedAnswer === null || expectedAnswer === undefined) {
    return null;
  }
  if (typeof expectedAnswer === "string") {
    const trimmed = expectedAnswer.trim();
    return trimmed === "" ? null : trimmed;
  }
  if (typeof expectedAnswer === "number") {
    return expectedAnswer;
  }
  if (Array.isArray(expectedAnswer)) {
    const trimmed = expectedAnswer
      .filter((entry): entry is string => typeof entry === "string")
      .map((entry) => entry.trim())
      .filter((entry) => entry !== "");
    return trimmed.length > 0 ? trimmed : null;
  }
  return null;
}

export async function importTemplateFromJson(
  data: TemplateImportJson,
  translate?: TemplateImportTranslator,
): Promise<TemplateImportResult> {
  const validationError = validateTemplateQuestions(data, translate);
  if (validationError) {
    return { ok: false, error: validationError };
  }

  const allCodes = data.sections.flatMap((section) =>
    section.questions.flatMap((question) =>
      isStringArray(question.controlCodes) ? question.controlCodes : [],
    ),
  );
  const sourceQuestionIds = data.sections.flatMap((section) =>
    section.questions.flatMap((question) =>
      typeof question.id === "string" && question.id.trim() !== ""
        ? [question.id]
        : [],
    ),
  );
  if (new Set(sourceQuestionIds).size !== sourceQuestionIds.length) {
    return {
      ok: false,
      error: translate
        ? translate("invalidStructure")
        : "Invalid template structure.",
    };
  }
  const uniqueCodes = [...new Set(allCodes)];

  // Control codes are unique per framework, not globally. A code that exists
  // in more than one framework cannot be resolved without ambiguity, so fail
  // loudly rather than silently binding to the wrong framework's control.
  const controls =
    uniqueCodes.length > 0
      ? await prisma.control.findMany({
          where: { code: { in: uniqueCodes } },
          select: {
            id: true,
            code: true,
            framework: { select: { name: true } },
          },
        })
      : [];
  const frameworksByCode = new Map<string, string[]>();
  for (const control of controls) {
    const names = frameworksByCode.get(control.code) ?? [];
    names.push(control.framework.name);
    frameworksByCode.set(control.code, names);
  }
  const ambiguous = findAmbiguousControlCodes(controls);
  if (ambiguous.length > 0) {
    const quotedCodes = ambiguous.map((code) => `"${code}"`).join(", ");
    return {
      ok: false,
      error: translate
        ? translate("controlAmbiguous", { codes: quotedCodes })
        : `Control code${ambiguous.length !== 1 ? "s" : ""} ${quotedCodes} ${ambiguous.length !== 1 ? "are" : "is"} ambiguous — ${ambiguous.length !== 1 ? "they exist" : "it exists"} in multiple frameworks. Remove the duplicate or rename one of the controls.`,
    };
  }
  for (const code of uniqueCodes) {
    if (!frameworksByCode.has(code)) {
      return {
        ok: false,
        error: translate
          ? translate("controlNotFound", { code })
          : `Control code not found: ${code}`,
      };
    }
  }
  // Ambiguity was rejected above, so every remaining code maps to one control.
  const controlIdByCode = new Map(
    controls.map((control) => [control.code, control.id]),
  );

  const template = await prisma.$transaction(async (tx) => {
    const createdTemplate = await tx.template.create({
      data: {
        name: data.name.trim(),
        description:
          typeof data.description === "string" && data.description.trim() !== ""
            ? data.description.trim()
            : null,
        status: TemplateStatus.DRAFT,
        version: 1,
      },
    });

    const sourceToNewQuestionId = new Map<string, string>();
    const importedQuestions: {
      id: string;
      conditionalLogic: unknown;
    }[] = [];

    for (const [sectionIndex, section] of data.sections.entries()) {
      const createdSection = await tx.section.create({
        data: {
          templateId: createdTemplate.id,
          title: section.title.trim(),
          order: sectionIndex,
        },
      });

      for (const [questionIndex, question] of section.questions.entries()) {
        const controlIds = (
          isStringArray(question.controlCodes) ? question.controlCodes : []
        )
          .map((code) => controlIdByCode.get(code))
          .filter((id): id is string => !!id);

        const createdQuestion = await tx.question.create({
          data: {
            sectionId: createdSection.id,
            order: questionIndex,
            text: question.text.trim(),
            helpText:
              typeof question.helpText === "string" &&
              question.helpText.trim() !== ""
                ? question.helpText.trim()
                : null,
            type: question.type as QuestionType,
            riskWeight: question.riskWeight as RiskWeight,
            required: question.required ?? true,
            expectedAnswer: copyJson(
              normalizeImportedExpectedAnswer(question.expectedAnswer),
            ),
            options: copyJson(
              normalizeImportedOptions(
                question.type,
                question.options,
              ) as Prisma.JsonValue | null,
            ),
            controls: {
              create: [...new Set(controlIds)].map((controlId) => ({
                controlId,
              })),
            },
          },
        });
        if (typeof question.id === "string" && question.id.trim() !== "") {
          sourceToNewQuestionId.set(question.id, createdQuestion.id);
        }
        const normalizedConditionalLogic = normalizeImportedConditionalLogic(
          question.conditionalLogic,
        );
        importedQuestions.push({
          id: createdQuestion.id,
          conditionalLogic:
            normalizedConditionalLogic &&
            normalizedConditionalLogic.rules.length > 0
              ? normalizedConditionalLogic
              : null,
        });
      }
    }

    for (const importedQuestion of importedQuestions) {
      if (importedQuestion.conditionalLogic === null) continue;
      const remapped = remapConditionalLogic(
        importedQuestion.conditionalLogic,
        sourceToNewQuestionId,
      );
      if (remapped) {
        await tx.question.update({
          where: { id: importedQuestion.id },
          data: {
            conditionalLogic: remapped as unknown as Prisma.InputJsonValue,
          },
        });
      }
    }

    return createdTemplate;
  });

  return { ok: true, templateId: template.id, name: template.name };
}
