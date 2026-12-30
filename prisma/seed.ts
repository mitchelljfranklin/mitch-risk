import {
  Prisma,
  PrismaClient,
  QuestionType,
  RiskWeight,
} from "./generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

import {
  ALL_PERMISSIONS,
  SYSTEM_ROLE_DEFINITIONS,
  SYSTEM_ROLE_NAMES,
  findNewPermissionKeys,
  systemRolePermissionAdditions,
} from "../lib/permissions";
import { iso27001 } from "./seed-data/iso27001";
import { soc2 } from "./seed-data/soc2";
import { nistCsf } from "./seed-data/nist-csf";
import { essentialEight } from "./seed-data/essential-eight";
import { nistCsfFullTemplate } from "./seed-data/templates/nist-csf";
import { iso27001FullTemplate } from "./seed-data/templates/iso27001";
import { soc2FullTemplate } from "./seed-data/templates/soc2";
import { essentialEightFullTemplate } from "./seed-data/templates/essential-eight";
import {
  starterTemplateDefinitions,
  type StarterQuestionSeed,
} from "./seed-data/starter-templates";
import { type FrameworkSeed, type TemplateSeed } from "./seed-data/types";

const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL!,
});

const prisma = new PrismaClient({ adapter });

type SeedDatabase = Prisma.TransactionClient;
const SEED_LOCK_KEY = 1919246444;
const SEED_LOCK_NAME = 2;

type DefaultSetting = {
  category: string;
  key: string;
  value: Prisma.InputJsonValue;
  isSecret?: boolean;
};

const defaultSettings: DefaultSetting[] = [
  { category: "organization", key: "organization.name", value: "mitch-risk" },
  { category: "organization", key: "organization.supportEmail", value: "" },
  {
    category: "organization",
    key: "organization.defaultLocale",
    value: "en",
  },
  { category: "assessments", key: "assessments.defaultDueInDays", value: 21 },
  {
    category: "assessments",
    key: "assessments.reminderOffsetDays",
    value: [7, 1],
  },
  { category: "assessments", key: "assessments.escalationAfterDays", value: 3 },
  {
    category: "scoring",
    key: "scoring.riskWeights",
    value: { CRITICAL: 10, HIGH: 6, MEDIUM: 3, LOW: 1 },
  },
  {
    category: "scoring",
    key: "scoring.ragThresholds",
    value: { amber: 0.6, green: 0.85 },
  },
  { category: "files", key: "files.maxUploadMb", value: 20 },
  {
    category: "files",
    key: "files.allowedExtensions",
    value: ["pdf", "png", "jpg", "jpeg", "docx", "xlsx"],
  },
  { category: "audit", key: "audit.retentionDays", value: 90 },
  { category: "appearance", key: "appearance.primaryHex", value: "" },
  { category: "appearance", key: "appearance.secondaryHex", value: "" },
  { category: "appearance", key: "appearance.logoKey", value: "" },
  { category: "api", key: "api.enabled", value: false },
  { category: "api", key: "api.defaultRateLimitPerMin", value: 30 },
  {
    category: "assessments",
    key: "assessments.loginRateLimitPerMin",
    value: 10,
  },
  {
    category: "assessments",
    key: "assessments.emailLogRetentionDays",
    value: 14,
  },
  {
    category: "assessments",
    key: "assessments.sessionTimeoutMinutes",
    value: 30,
  },
  { category: "trustcenter", key: "trustcenter.enabled", value: false },
  { category: "trustcenter", key: "trustcenter.intro", value: "" },
  { category: "trustcenter", key: "trustcenter.contactEmail", value: "" },
  {
    category: "trustcenter",
    key: "trustcenter.includeInInvites",
    value: false,
  },
  { category: "trustcenter", key: "trustcenter.pageLoadsPerMin", value: 30 },
  { category: "trustcenter", key: "trustcenter.downloadsPerMin", value: 30 },
];

async function seedDefaultSettings(database: SeedDatabase) {
  for (const setting of defaultSettings) {
    await database.appSetting.upsert({
      where: { key: setting.key },
      update: {
        category: setting.category,
        isSecret: setting.isSecret ?? false,
      },
      create: {
        category: setting.category,
        key: setting.key,
        value: setting.value,
        isSecret: setting.isSecret ?? false,
      },
    });
  }

  console.log(`Seeded ${defaultSettings.length} default settings.`);
}

async function seedSystemRoles(database: SeedDatabase) {
  const adminName = SYSTEM_ROLE_NAMES.ADMIN;
  const adminRole = await database.role.findUnique({
    where: { name: adminName },
  });
  if (!adminRole) {
    for (const definition of SYSTEM_ROLE_DEFINITIONS) {
      await database.role.create({
        data: {
          name: definition.name,
          description: definition.description,
          permissions: [...definition.permissions],
          isSystem: true,
        },
      });
    }
    console.log(`Seeded ${SYSTEM_ROLE_DEFINITIONS.length} system roles.`);
    return;
  }

  const newKeys = findNewPermissionKeys(adminRole.permissions);
  await database.role.update({
    where: { id: adminRole.id },
    data: { permissions: [...ALL_PERMISSIONS], isSystem: true },
  });
  for (const definition of SYSTEM_ROLE_DEFINITIONS) {
    if (definition.name === adminName) continue;
    const role = await database.role.findUnique({
      where: { name: definition.name },
    });
    if (!role) {
      await database.role.create({
        data: {
          name: definition.name,
          description: definition.description,
          permissions: [...definition.permissions],
          isSystem: true,
        },
      });
      continue;
    }
    const permissionsToGain = systemRolePermissionAdditions(
      definition.permissions,
      newKeys,
    );
    if (permissionsToGain.length > 0) {
      await database.role.update({
        where: { id: role.id },
        data: {
          permissions: [
            ...new Set([...role.permissions, ...permissionsToGain]),
          ],
          isSystem: true,
        },
      });
    }
  }
  console.log(`Converged ${SYSTEM_ROLE_DEFINITIONS.length} system roles.`);
}

async function seedFramework(
  database: SeedDatabase,
  framework: FrameworkSeed,
): Promise<number> {
  const record = await database.framework.upsert({
    where: {
      name_version: { name: framework.name, version: framework.version },
    },
    update: {},
    create: {
      name: framework.name,
      version: framework.version,
      description: framework.description,
    },
  });

  for (const [index, control] of framework.controls.entries()) {
    await database.control.upsert({
      where: {
        frameworkId_code: { frameworkId: record.id, code: control.code },
      },
      update: {},
      create: {
        frameworkId: record.id,
        domain: control.domain,
        code: control.code,
        title: control.title,
        guidance: control.guidance,
        order: index,
        isSharedResponsibility: control.isSharedResponsibility ?? false,
      },
    });
  }

  return framework.controls.length;
}

type MappedStarterQuestion = {
  question: StarterQuestionSeed;
  expectedOrder: number;
  controlId: string;
};

function starterQuestionMatchKey(text: string, controlId: string): string {
  return `${text}\u0000${controlId}`;
}

function buildStarterQuestionCreateData(
  sectionId: string,
  entry: MappedStarterQuestion,
) {
  const { question } = entry;
  const options = question.options ?? [];
  let expectedAnswer: unknown = undefined;
  if (question.type === "YES_NO") expectedAnswer = "YES";
  else if (question.type === "COMBOBOX") expectedAnswer = options[0];
  else if (question.type === "MULTI_SELECT")
    expectedAnswer = options.slice(0, 2);
  return {
    sectionId,
    text: question.text,
    type: question.type as QuestionType,
    riskWeight: question.riskWeight as RiskWeight,
    required: true,
    expectedAnswer:
      expectedAnswer !== undefined
        ? (expectedAnswer as Prisma.InputJsonValue)
        : Prisma.DbNull,
    options: options as Prisma.InputJsonValue,
    order: entry.expectedOrder,
    controls: { create: [{ controlId: entry.controlId }] },
  };
}

function frameworkSeedKey(name: string, version: string): string {
  return `${name}\u0000${version}`;
}

async function seedStarterTemplates(database: SeedDatabase) {
  const frameworkPairs = [
    ...new Map(
      starterTemplateDefinitions.map((setup) => [
        frameworkSeedKey(setup.frameworkName, setup.frameworkVersion),
        { name: setup.frameworkName, version: setup.frameworkVersion },
      ]),
    ).values(),
  ];
  const frameworks = await database.framework.findMany({
    where: { OR: frameworkPairs },
    select: { id: true, name: true, version: true },
  });
  const controls = await database.control.findMany({
    where: { frameworkId: { in: frameworks.map((framework) => framework.id) } },
    orderBy: { order: "asc" },
    select: { id: true, code: true, frameworkId: true },
  });
  const controlsByFramework = new Map<string, { id: string; code: string }[]>();
  for (const framework of frameworks) {
    controlsByFramework.set(
      frameworkSeedKey(framework.name, framework.version),
      controls.filter((control) => control.frameworkId === framework.id),
    );
  }

  const mappedSetups = starterTemplateDefinitions.map((setup) => {
    const frameworkControls = controlsByFramework.get(
      frameworkSeedKey(setup.frameworkName, setup.frameworkVersion),
    );
    if (!frameworkControls || frameworkControls.length === 0) {
      throw new Error(
        `Framework "${setup.frameworkName}" version "${setup.frameworkVersion}" has no controls for starter template "${setup.name}".`,
      );
    }
    const mappedQuestions: MappedStarterQuestion[] = setup.questions.map(
      (question, index) => {
        const control = frameworkControls[question.controlIndex];
        if (!control) {
          throw new Error(
            `Starter template "${setup.name}" question ${index + 1} references missing control index ${question.controlIndex} for framework "${setup.frameworkName}" version "${setup.frameworkVersion}".`,
          );
        }
        return { question, expectedOrder: index, controlId: control.id };
      },
    );
    return { setup, mappedQuestions };
  });

  for (const { setup, mappedQuestions } of mappedSetups) {
    const template = await database.template.upsert({
      where: { id: setup.id },
      update: {},
      create: {
        id: setup.id,
        name: setup.name,
        description: setup.description,
        status: "PUBLISHED",
        version: 1,
      },
    });
    const existingSections = await database.section.findMany({
      where: { templateId: template.id },
      orderBy: [{ order: "asc" }, { id: "asc" }],
      select: {
        id: true,
        title: true,
        order: true,
        questions: {
          orderBy: [{ order: "asc" }, { id: "asc" }],
          select: {
            id: true,
            text: true,
            order: true,
            controls: { select: { controlId: true } },
          },
        },
      },
    });
    const existingQuestions = existingSections.flatMap((section) =>
      section.questions.map((question) => ({
        ...question,
        sectionId: section.id,
      })),
    );
    if (existingQuestions.length === 0) {
      const section =
        existingSections[0] ??
        (await database.section.create({
          data: { templateId: template.id, title: "Core controls", order: 0 },
        }));
      for (const entry of mappedQuestions) {
        await database.question.create({
          data: buildStarterQuestionCreateData(section.id, entry),
        });
      }
      console.log(
        `Seeded starter template "${setup.name}" (${mappedQuestions.length} questions).`,
      );
      continue;
    }

    const expectedOrderByKey = new Map(
      mappedQuestions.map((entry) => [
        starterQuestionMatchKey(entry.question.text, entry.controlId),
        entry.expectedOrder,
      ]),
    );
    const existingByKey = new Map<string, (typeof existingQuestions)[number]>();
    const duplicateQuestionIds: string[] = [];
    for (const question of existingQuestions) {
      if (question.controls.length !== 1) continue;
      const matchKey = starterQuestionMatchKey(
        question.text,
        question.controls[0]!.controlId,
      );
      const expectedOrder = expectedOrderByKey.get(matchKey);
      if (expectedOrder === undefined) continue;
      const current = existingByKey.get(matchKey);
      if (!current) {
        existingByKey.set(matchKey, question);
        continue;
      }
      if (current.order !== expectedOrder && question.order === expectedOrder) {
        existingByKey.set(matchKey, question);
        duplicateQuestionIds.push(current.id);
      } else {
        duplicateQuestionIds.push(question.id);
      }
    }
    if (duplicateQuestionIds.length > 0) {
      await database.question.deleteMany({
        where: { id: { in: duplicateQuestionIds } },
      });
    }
    let repaired = duplicateQuestionIds.length > 0;
    const sectionId = existingSections[0]?.id ?? null;
    const targetSectionId =
      sectionId ??
      (
        await database.section.create({
          data: { templateId: template.id, title: "Core controls", order: 0 },
          select: { id: true },
        })
      ).id;
    for (const entry of mappedQuestions) {
      const matchKey = starterQuestionMatchKey(
        entry.question.text,
        entry.controlId,
      );
      const existing = existingByKey.get(matchKey);
      if (existing) {
        if (existing.order !== entry.expectedOrder) {
          await database.question.update({
            where: { id: existing.id },
            data: { order: entry.expectedOrder },
          });
          repaired = true;
        }
        continue;
      }
      await database.question.create({
        data: buildStarterQuestionCreateData(targetSectionId, entry),
      });
      repaired = true;
    }
    if (repaired) {
      console.log(
        `Repaired starter template "${setup.name}" (${mappedQuestions.length} questions).`,
      );
    }
  }
}

const fullTemplates: TemplateSeed[] = [
  nistCsfFullTemplate,
  iso27001FullTemplate,
  soc2FullTemplate,
  essentialEightFullTemplate,
];

async function seedFullTemplates(database: SeedDatabase) {
  for (const templateSeed of fullTemplates) {
    const framework = await database.framework.findUnique({
      where: {
        name_version: {
          name: templateSeed.frameworkName,
          version: templateSeed.frameworkVersion,
        },
      },
      select: { id: true },
    });
    if (!framework) {
      throw new Error(
        `Framework "${templateSeed.frameworkName}" version "${templateSeed.frameworkVersion}" not found for full template "${templateSeed.name}". Run db:seed prerequisites first.`,
      );
    }

    const controlCodes = templateSeed.sections.flatMap((section) =>
      section.questions.map((question) => question.controlCode),
    );
    const controls = await database.control.findMany({
      where: { frameworkId: framework.id, code: { in: controlCodes } },
      select: { id: true, code: true },
    });
    const controlByCode = new Map(
      controls.map((control) => [control.code, control.id]),
    );
    const missingControlCodes = [...new Set(controlCodes)].filter(
      (code) => !controlByCode.has(code),
    );
    if (missingControlCodes.length > 0) {
      throw new Error(
        `Full template "${templateSeed.name}" references missing controls: ${missingControlCodes.join(", ")}.`,
      );
    }

    const template = await database.template.upsert({
      where: { id: templateSeed.id },
      update: {},
      create: {
        id: templateSeed.id,
        name: templateSeed.name,
        description: templateSeed.description,
        status: "PUBLISHED",
        version: 1,
      },
    });
    const existingSections = await database.section.findMany({
      where: { templateId: template.id },
      select: {
        id: true,
        title: true,
        order: true,
        questions: { select: { id: true, order: true } },
      },
    });
    let createdSections = 0;
    let createdQuestions = 0;
    for (const [sectionIndex, sectionSeed] of templateSeed.sections.entries()) {
      const existingSection = existingSections.find(
        (section) => section.order === sectionIndex,
      );
      let targetSectionId: string;
      let existingQuestionOrders: Set<number>;
      if (existingSection) {
        targetSectionId = existingSection.id;
        existingQuestionOrders = new Set(
          existingSection.questions.map((question) => question.order),
        );
      } else {
        const createdSection = await database.section.create({
          data: {
            templateId: template.id,
            title: sectionSeed.title,
            order: sectionIndex,
          },
          select: { id: true },
        });
        targetSectionId = createdSection.id;
        existingQuestionOrders = new Set();
        createdSections += 1;
      }
      for (const [questionIndex, question] of sectionSeed.questions.entries()) {
        if (existingQuestionOrders.has(questionIndex)) continue;
        const controlId = controlByCode.get(question.controlCode)!;
        await database.question.create({
          data: {
            sectionId: targetSectionId,
            text: question.text,
            type: question.type as QuestionType,
            riskWeight: question.riskWeight as RiskWeight,
            required: true,
            expectedAnswer: question.expectedAnswer as Prisma.InputJsonValue,
            options: (question.options ?? []) as Prisma.InputJsonValue,
            order: questionIndex,
            controls: { create: [{ controlId }] },
          },
        });
        createdQuestions += 1;
      }
    }
    if (createdSections > 0 || createdQuestions > 0) {
      console.log(
        `Repaired full template "${templateSeed.name}" (${createdSections} sections, ${createdQuestions} questions added).`,
      );
    }
  }
}

async function main() {
  await prisma.$transaction(
    async (database) => {
      await database.$queryRaw`
        SELECT pg_advisory_xact_lock(${SEED_LOCK_KEY}, ${SEED_LOCK_NAME})::text
      `;
      await seedSystemRoles(database);
      await seedDefaultSettings(database);
      const isoControls = await seedFramework(database, iso27001);
      const soc2Controls = await seedFramework(database, soc2);
      const nistControls = await seedFramework(database, nistCsf);
      const e8Controls = await seedFramework(database, essentialEight);
      await seedStarterTemplates(database);
      await seedFullTemplates(database);
      console.log(
        `Seeded ${iso27001.name} (${isoControls} controls), ${soc2.name} (${soc2Controls} controls), ${nistCsf.name} (${nistControls} controls), ${essentialEight.name} (${e8Controls} controls).`,
      );
    },
    { maxWait: 120_000, timeout: 300_000 },
  );
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
