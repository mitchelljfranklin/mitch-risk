import { randomUUID } from "node:crypto";

import {
  Prisma,
  type AssessmentStatus,
} from "../../prisma/generated/prisma/client";
import bcrypt from "bcryptjs";

import { getTemplateForBuilder } from "@/lib/db/templates";
import { endOfUtcDay, utcDayStartOf } from "@/lib/calendar-dates";
import { copyJson } from "@/lib/json";
import {
  MAX_EVIDENCE_FILES_PER_QUESTION,
  computeQuestionVisibility,
  computeVisibleQuestionIds,
  findMissingRequiredQuestions,
  hasAnswer,
  toPortalAnswerValue,
  type PortalAnswers,
} from "@/lib/portal";
import { refreshVendorScore, scoreAssessment } from "@/lib/db/scoring";
import { remapConditionalLogic } from "@/lib/portal";
import { isValidPortalSaveRevision } from "@/lib/portal-save-revision";
import { prisma } from "@/lib/prisma";
import {
  clampPageToTotal,
  normalisePage,
  normalisePageSize,
} from "@/lib/pagination";
import { storage } from "@/lib/storage";
import {
  type AssessmentInput,
  type AssessmentSort,
} from "@/lib/schemas/assessment";
import { isPasswordWithinMaxBytes } from "@/lib/schemas/auth";
import { type SaveProgressInput } from "@/lib/schemas/portal";
import { isEncryptedPayload } from "@/lib/crypto";
import {
  decryptAccessToken,
  encryptAccessToken,
  expiryFromNow,
  generateAccessToken,
  hashToken,
} from "@/lib/tokens";

class PortalAssessmentLockedError extends Error {}
class PortalAssessmentStaleSaveError extends Error {}

const OVERDUE_STATUSES: AssessmentStatus[] = ["SENT", "IN_PROGRESS"];

const DEFAULT_ASSESSMENT_PAGE_SIZE = 25;
const DAY_MS = 24 * 60 * 60 * 1000;
const PROGRESS_BATCH_SIZE = 500;

function assessmentOrderBy(
  sort: AssessmentSort | undefined,
): Prisma.AssessmentOrderByWithRelationInput[] {
  const primary: Prisma.AssessmentOrderByWithRelationInput = (() => {
    switch (sort) {
      case "created-asc":
        return { createdAt: "asc" };
      case "due-asc":
        return { dueDate: { sort: "asc", nulls: "last" } };
      case "due-desc":
        return { dueDate: { sort: "desc", nulls: "last" } };
      case "score-asc":
        return { score: { sort: "asc", nulls: "last" } };
      case "score-desc":
        return { score: { sort: "desc", nulls: "last" } };
      case "vendor":
        return { vendor: { name: "asc" } };
      case "vendor-desc":
        return { vendor: { name: "desc" } };
      case "status":
        return { status: "asc" };
      case "status-desc":
        return { status: "desc" };
      default:
        return { createdAt: "desc" };
    }
  })();
  return [primary, { id: "asc" }];
}

export type AssessmentFilters = {
  query?: string;
  status?: string;
  vendorId?: string;
  reviewerId?: string;
  fromDate?: string;
  toDate?: string;
  overdue?: boolean;
  sort?: AssessmentSort;
  page?: number;
  pageSize?: number;
};

function buildAssessmentWhere(
  filters?: AssessmentFilters,
): Prisma.AssessmentWhereInput {
  const where: Prisma.AssessmentWhereInput = {};

  if (filters?.query) {
    const term = filters.query;
    where.OR = [
      { title: { contains: term, mode: "insensitive" } },
      { vendor: { name: { contains: term, mode: "insensitive" } } },
    ];
  }

  if (filters?.vendorId) {
    where.vendorId = filters.vendorId;
  }

  if (filters?.reviewerId) {
    where.reviewerId = filters.reviewerId;
  }

  if (filters?.overdue) {
    where.dueDate = { lt: utcDayStartOf(new Date()) };
    if (filters?.status) {
      where.status =
        filters.status === "SENT" || filters.status === "IN_PROGRESS"
          ? filters.status
          : { in: [] };
    } else {
      where.status = { in: OVERDUE_STATUSES };
    }
  } else if (filters?.status) {
    where.status = filters.status as AssessmentStatus;
  }

  if (filters?.fromDate) {
    where.createdAt = {
      ...((where.createdAt as Prisma.DateTimeFilter) ?? {}),
      gte: new Date(filters.fromDate),
    };
  }

  if (filters?.toDate) {
    const toDate = endOfUtcDay(utcDayStartOf(new Date(filters.toDate)));
    if (!where.createdAt) {
      where.createdAt = { lte: toDate };
    } else {
      (where.createdAt as Prisma.DateTimeFilter).lte = toDate;
    }
  }

  return where;
}

const ASSESSMENT_LIST_INCLUDE = {
  vendor: { select: { name: true, tier: true } },
  template: { select: { name: true, version: true } },
  reviewer: { select: { name: true } },
  _count: { select: { questions: true } },
} satisfies Prisma.AssessmentInclude;

export async function listAssessments(filters?: AssessmentFilters) {
  const where = buildAssessmentWhere(filters);
  let page = normalisePage(filters?.page);
  const pageSize = normalisePageSize(
    filters?.pageSize,
    DEFAULT_ASSESSMENT_PAGE_SIZE,
    1000,
  );
  const findPage = (pageNumber: number) =>
    prisma.assessment.findMany({
      where,
      orderBy: assessmentOrderBy(filters?.sort),
      take: pageSize,
      skip: (pageNumber - 1) * pageSize,
      include: ASSESSMENT_LIST_INCLUDE,
    });

  const [initialAssessments, totalCount] = await Promise.all([
    findPage(page),
    prisma.assessment.count({ where }),
  ]);
  let assessments = initialAssessments;

  if (assessments.length === 0 && totalCount > 0) {
    page = clampPageToTotal(page, pageSize, totalCount);
    assessments = await findPage(page);
  }

  return { assessments, totalCount, page, pageSize };
}

export function listAssessmentsForExport(filters?: AssessmentFilters) {
  return prisma.assessment.findMany({
    where: buildAssessmentWhere(filters),
    orderBy: assessmentOrderBy(filters?.sort),
    take: 100_000,
    include: ASSESSMENT_LIST_INCLUDE,
  });
}

export type AssessmentSummary = {
  inProgress: { count: number; vendorCount: number };
  awaitingVendor: {
    count: number;
    oldestSentAt: Date | null;
    oldestSentDays: number | null;
  };
  underReview: { count: number; flaggedCount: number };
  completed: { count: number };
};

export async function getAssessmentSummary(options?: {
  reviewerId?: string;
}): Promise<AssessmentSummary> {
  const baseWhere: Prisma.AssessmentWhereInput = options?.reviewerId
    ? { reviewerId: options.reviewerId }
    : {};
  const now = new Date();
  const twelveMonthsAgo = new Date(now);
  twelveMonthsAgo.setFullYear(twelveMonthsAgo.getFullYear() - 1);

  const [
    inProgressCount,
    inProgressVendorGroups,
    awaitingVendorCount,
    oldestAwaiting,
    underReviewCount,
    flaggedCount,
    completedCount,
  ] = await Promise.all([
    prisma.assessment.count({
      where: { ...baseWhere, status: "IN_PROGRESS" },
    }),
    prisma.assessment.groupBy({
      by: ["vendorId"],
      where: { ...baseWhere, status: "IN_PROGRESS" },
    }),
    prisma.assessment.count({
      where: { ...baseWhere, status: "SENT" },
    }),
    prisma.assessment.findFirst({
      where: { ...baseWhere, status: "SENT" },
      orderBy: [
        { sentAt: { sort: "asc", nulls: "last" } },
        { createdAt: "asc" },
        { id: "asc" },
      ],
      select: { sentAt: true, createdAt: true },
    }),
    prisma.assessment.count({
      where: {
        ...baseWhere,
        status: { in: ["SUBMITTED", "UNDER_REVIEW"] },
      },
    }),
    prisma.assessment.count({
      where: {
        ...baseWhere,
        status: { in: ["SUBMITTED", "UNDER_REVIEW"] },
        responses: {
          some: { review: { decision: "CLARIFICATION_REQUESTED" } },
        },
      },
    }),
    prisma.assessment.count({
      where: {
        ...baseWhere,
        status: "COMPLETED",
        completedAt: { gte: twelveMonthsAgo },
      },
    }),
  ]);

  const oldestSentAt =
    oldestAwaiting?.sentAt ?? oldestAwaiting?.createdAt ?? null;
  const oldestSentDays =
    oldestSentAt === null
      ? null
      : Math.max(
          0,
          Math.floor((now.getTime() - oldestSentAt.getTime()) / DAY_MS),
        );

  return {
    inProgress: {
      count: inProgressCount,
      vendorCount: inProgressVendorGroups.length,
    },
    awaitingVendor: {
      count: awaitingVendorCount,
      oldestSentAt,
      oldestSentDays,
    },
    underReview: {
      count: underReviewCount,
      flaggedCount,
    },
    completed: { count: completedCount },
  };
}

export type AssessmentProgress = {
  answered: number;
  total: number;
  percent: number;
};

export async function getAssessmentProgressByIds(
  assessmentIds: string[],
): Promise<Map<string, AssessmentProgress>> {
  const progressByAssessment = new Map<string, AssessmentProgress>();
  if (assessmentIds.length === 0) {
    return progressByAssessment;
  }

  for (
    let start = 0;
    start < assessmentIds.length;
    start += PROGRESS_BATCH_SIZE
  ) {
    const batchIds = assessmentIds.slice(start, start + PROGRESS_BATCH_SIZE);
    const [questions, responses] = await Promise.all([
      prisma.assessmentQuestion.findMany({
        where: { assessmentId: { in: batchIds } },
        select: { id: true, assessmentId: true, conditionalLogic: true },
      }),
      prisma.response.findMany({
        where: { assessmentId: { in: batchIds } },
        select: {
          assessmentId: true,
          assessmentQuestionId: true,
          value: true,
          isNotApplicable: true,
        },
      }),
    ]);

    const questionsByAssessment = new Map<string, typeof questions>();
    for (const question of questions) {
      const assessmentQuestions =
        questionsByAssessment.get(question.assessmentId) ?? [];
      assessmentQuestions.push(question);
      questionsByAssessment.set(question.assessmentId, assessmentQuestions);
    }

    const answersByAssessment = new Map<string, PortalAnswers>();
    for (const response of responses) {
      const answers = answersByAssessment.get(response.assessmentId) ?? {};
      answers[response.assessmentQuestionId] = {
        value: toPortalAnswerValue(response.value),
        isNotApplicable: response.isNotApplicable,
      };
      answersByAssessment.set(response.assessmentId, answers);
    }

    for (const assessmentId of batchIds) {
      const assessmentQuestions = questionsByAssessment.get(assessmentId) ?? [];
      const answers = answersByAssessment.get(assessmentId) ?? {};
      const questionVisibility = computeQuestionVisibility(
        assessmentQuestions,
        answers,
      );
      const visibleQuestions = assessmentQuestions.filter(
        (question) => questionVisibility.get(question.id) !== false,
      );
      const answered = visibleQuestions.filter((question) =>
        hasAnswer(answers[question.id]),
      ).length;
      const total = visibleQuestions.length;
      progressByAssessment.set(assessmentId, {
        answered,
        total,
        percent: total === 0 ? 0 : Math.round((answered / total) * 100),
      });
    }
  }

  return progressByAssessment;
}

export function getAssessment(id: string) {
  return prisma.assessment.findUnique({
    where: { id },
    include: {
      vendor: true,
      template: { select: { name: true, version: true } },
      reviewer: { select: { id: true, name: true, email: true } },
      questions: {
        orderBy: [{ order: "asc" }, { createdAt: "asc" }, { id: "asc" }],
      },
      responses: {
        include: {
          review: {
            include: {
              reviewer: { select: { name: true, email: true } },
            },
          },
        },
      },
      evidence: {
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      },
      findings: {
        orderBy: [{ severity: "asc" }, { id: "asc" }],
        include: { resolvedBy: { select: { name: true } } },
      },
      comments: {
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        include: {
          replies: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
        },
      },
    },
  });
}

export function getAssessmentForCsvExport(id: string) {
  return prisma.assessment.findUnique({
    where: { id },
    include: {
      vendor: { select: { name: true } },
      template: { select: { name: true, version: true } },
      reviewer: { select: { name: true } },
      questions: {
        orderBy: [{ order: "asc" }, { createdAt: "asc" }, { id: "asc" }],
        include: { response: true },
      },
      findings: { include: { resolvedBy: { select: { name: true } } } },
    },
  });
}

export function getAssessmentTitle(id: string) {
  return prisma.assessment.findUnique({
    where: { id },
    select: { title: true },
  });
}

export function getAssessmentForSubmissionNotification(id: string) {
  return prisma.assessment.findUnique({
    where: { id },
    select: {
      id: true,
      title: true,
      score: true,
      reviewerId: true,
      vendor: { select: { name: true } },
      reviewer: { select: { email: true, name: true } },
    },
  });
}

export function getAssessmentForEmailRetry(id: string) {
  return prisma.assessment.findUnique({
    where: { id },
    select: {
      title: true,
      accessToken: true,
      tokenHash: true,
      tokenExpiresAt: true,
      dueDate: true,
      vendor: { select: { name: true } },
      reviewer: { select: { name: true } },
    },
  });
}

export function listAssessmentsForVendor(vendorId: string, limit: number) {
  return prisma.assessment.findMany({
    where: { vendorId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    include: {
      template: { select: { name: true, version: true } },
    },
    take: limit,
  });
}

export function getAssessmentAuditSnapshot(id: string) {
  return prisma.assessment.findUnique({
    where: { id },
    select: { title: true, dueDate: true, status: true },
  });
}

export function createAssessment(vendorId: string, input: AssessmentInput) {
  return prisma.assessment.create({
    data: {
      vendorId,
      templateId: input.templateId,
      title: input.title,
      dueDate: input.dueDate ? new Date(input.dueDate) : null,
      reviewerId: input.reviewerId || null,
      status: "DRAFT",
    },
  });
}

export async function createRecurringAssessmentInstance(params: {
  sourceAssessmentId: string;
  now: Date;
  dueDate: Date | string;
  nextRunAt: Date;
}): Promise<{
  assessmentId: string;
  accessToken: string;
  previousNextRunAt: Date;
} | null> {
  return prisma.$transaction(async (tx) => {
    const initial = await tx.assessment.findUnique({
      where: { id: params.sourceAssessmentId },
      select: { vendorId: true },
    });
    if (!initial) {
      return null;
    }
    const vendorLocked = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "vendors" WHERE id = ${initial.vendorId} FOR UPDATE
    `;
    if (vendorLocked.length === 0) {
      return null;
    }
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "assessments" WHERE id = ${params.sourceAssessmentId} FOR UPDATE
    `;
    if (locked.length === 0) {
      return null;
    }
    const source = await tx.assessment.findUnique({
      where: { id: params.sourceAssessmentId },
      select: {
        vendorId: true,
        title: true,
        templateId: true,
        reviewerId: true,
        recurrence: true,
        nextRunAt: true,
        status: true,
        portalPasswordHash: true,
      },
    });
    if (
      !source ||
      source.status === "DRAFT" ||
      source.recurrence === "NONE" ||
      !source.templateId ||
      !source.nextRunAt ||
      source.nextRunAt.getTime() > params.now.getTime()
    ) {
      return null;
    }
    const created = await tx.assessment.create({
      data: {
        vendorId: source.vendorId,
        templateId: source.templateId,
        title: source.title,
        reviewerId: source.reviewerId,
        dueDate: new Date(params.dueDate),
        status: "DRAFT",
        recurrence: source.recurrence,
        nextRunAt: params.nextRunAt,
      },
      select: { id: true },
    });
    const { accessToken } = await sendAssessmentInTransaction(
      tx,
      created.id,
      undefined,
      { portalPasswordHash: source.portalPasswordHash },
    );
    await tx.assessment.update({
      where: { id: params.sourceAssessmentId },
      data: { nextRunAt: null },
    });
    return {
      assessmentId: created.id,
      accessToken,
      previousNextRunAt: source.nextRunAt,
    };
  });
}

export function updateAssessment(
  id: string,
  input: { title?: string; dueDate?: string },
) {
  return prisma.assessment.updateMany({
    where: { id, status: "DRAFT" },
    data: {
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.dueDate !== undefined
        ? { dueDate: input.dueDate ? new Date(input.dueDate) : null }
        : {}),
    },
  });
}

async function deleteStoredFiles(storageKeys: string[]): Promise<void> {
  for (const key of storageKeys) {
    try {
      await storage.delete(key);
    } catch (error: unknown) {
      console.error(
        "Failed to delete stored file:",
        error instanceof Error ? error.message : String(error),
      );
      // Best-effort: a missing file must never block the database delete.
      // The orphan-sweep cron is the backstop for any leftovers.
    }
  }
}

export async function deleteAssessment(id: string): Promise<void> {
  const initial = await prisma.assessment.findUnique({
    where: { id },
    select: { vendorId: true },
  });
  if (!initial) {
    await prisma.assessment.delete({ where: { id } });
    return;
  }
  const storageKeys = await prisma.$transaction(async (tx) => {
    const vendorLocked = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "vendors" WHERE id = ${initial.vendorId} FOR UPDATE
    `;
    if (vendorLocked.length === 0) {
      await tx.assessment.delete({ where: { id } });
      return [];
    }
    await tx.$queryRaw`SELECT id FROM "assessments" WHERE id = ${id} FOR UPDATE`;
    const assessment = await tx.assessment.findUniqueOrThrow({
      where: { id },
      select: { vendorId: true },
    });
    const evidence = await tx.evidence.findMany({
      where: { assessmentId: id },
      select: { storageKey: true },
    });
    await tx.assessment.delete({ where: { id } });
    await refreshVendorScore(tx, assessment.vendorId);
    return evidence.map((item) => item.storageKey);
  });
  await deleteStoredFiles(storageKeys);
}

export type AppendPortalEvidenceResult =
  | {
      ok: true;
      evidence: {
        id: string;
        fileName: string;
        assessmentQuestionId: string;
      };
      fileNames: string[];
    }
  | { ok: false; reason: "locked" | "notFound" | "tooMany" };

export async function appendPortalEvidence(params: {
  token: string;
  assessmentQuestionId: string;
  fileName: string;
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
}): Promise<AppendPortalEvidenceResult> {
  const tokenHash = hashToken(params.token);
  return await prisma.$transaction(async (tx) => {
    const initial = await tx.assessment.findFirst({
      where: { tokenHash },
      select: { id: true },
    });
    if (!initial) {
      return { ok: false, reason: "locked" };
    }

    await tx.$queryRaw`SELECT id FROM "assessments" WHERE id = ${initial.id} FOR UPDATE`;

    const current = await tx.assessment.findUnique({
      where: { id: initial.id },
      select: {
        id: true,
        status: true,
        tokenExpiresAt: true,
        tokenHash: true,
      },
    });
    if (
      !current ||
      current.tokenHash !== tokenHash ||
      !isPortalEditable(current.status, current.tokenExpiresAt)
    ) {
      return { ok: false, reason: "locked" };
    }

    const question = await tx.assessmentQuestion.findFirst({
      where: {
        id: params.assessmentQuestionId,
        assessmentId: current.id,
      },
      select: { id: true, type: true },
    });
    if (!question || question.type !== "FILE_UPLOAD") {
      return { ok: false, reason: "notFound" };
    }

    const [visibilityQuestions, visibilityResponses] = await Promise.all([
      tx.assessmentQuestion.findMany({
        where: { assessmentId: current.id },
        select: { id: true, conditionalLogic: true },
      }),
      tx.response.findMany({
        where: { assessmentId: current.id },
        select: {
          assessmentQuestionId: true,
          value: true,
          isNotApplicable: true,
        },
      }),
    ]);
    const visibleQuestionIds = computeVisibleQuestionIds(
      visibilityQuestions,
      visibilityResponses,
    );
    if (!visibleQuestionIds.has(question.id)) {
      return { ok: false, reason: "notFound" };
    }

    const existing = await tx.evidence.findMany({
      where: {
        assessmentId: current.id,
        assessmentQuestionId: question.id,
      },
      select: { fileName: true },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    if (existing.length >= MAX_EVIDENCE_FILES_PER_QUESTION) {
      return { ok: false, reason: "tooMany" };
    }

    const evidence = await tx.evidence.create({
      data: {
        assessmentId: current.id,
        assessmentQuestionId: question.id,
        fileName: params.fileName,
        storageKey: params.storageKey,
        mimeType: params.mimeType,
        sizeBytes: params.sizeBytes,
      },
    });

    const fileNames = [
      ...existing.map((item) => item.fileName),
      params.fileName,
    ];
    const response = await tx.response.upsert({
      where: { assessmentQuestionId: question.id },
      update: {
        value: fileNames as Prisma.InputJsonValue,
        isNotApplicable: false,
      },
      create: {
        assessmentId: current.id,
        assessmentQuestionId: question.id,
        value: fileNames as Prisma.InputJsonValue,
        isNotApplicable: false,
      },
      select: { id: true },
    });
    await tx.answerReview.deleteMany({
      where: { responseId: response.id },
    });
    await tx.assessment.updateMany({
      where: { id: current.id, status: "SENT" },
      data: { status: "IN_PROGRESS" },
    });

    return {
      ok: true,
      evidence: {
        id: evidence.id,
        fileName: evidence.fileName,
        assessmentQuestionId: question.id,
      },
      fileNames,
    };
  });
}

export type RemovePortalEvidenceResult =
  | {
      ok: true;
      assessmentQuestionId: string | null;
      fileNames: string[];
      storageKey: string;
    }
  | { ok: false; reason: "locked" | "notFound" };

export async function removePortalEvidence(params: {
  token: string;
  evidenceId: string;
}): Promise<RemovePortalEvidenceResult> {
  const tokenHash = hashToken(params.token);
  return await prisma.$transaction(async (tx) => {
    const initial = await tx.assessment.findFirst({
      where: { tokenHash },
      select: { id: true },
    });
    if (!initial) {
      return { ok: false, reason: "locked" };
    }

    await tx.$queryRaw`SELECT id FROM "assessments" WHERE id = ${initial.id} FOR UPDATE`;

    const current = await tx.assessment.findUnique({
      where: { id: initial.id },
      select: {
        id: true,
        status: true,
        tokenExpiresAt: true,
        tokenHash: true,
      },
    });
    if (
      !current ||
      current.tokenHash !== tokenHash ||
      !isPortalEditable(current.status, current.tokenExpiresAt)
    ) {
      return { ok: false, reason: "locked" };
    }

    const evidence = await tx.evidence.findFirst({
      where: { id: params.evidenceId, assessmentId: current.id },
    });
    if (!evidence) {
      return { ok: false, reason: "notFound" };
    }

    await tx.evidence.delete({ where: { id: evidence.id } });
    let fileNames: string[] = [];

    if (evidence.assessmentQuestionId) {
      const remaining = await tx.evidence.findMany({
        where: {
          assessmentId: current.id,
          assessmentQuestionId: evidence.assessmentQuestionId,
        },
        select: { fileName: true },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      });
      fileNames = remaining.map((item) => item.fileName);

      const value =
        fileNames.length > 0
          ? (fileNames as Prisma.InputJsonValue)
          : Prisma.DbNull;
      const response = await tx.response.upsert({
        where: {
          assessmentQuestionId: evidence.assessmentQuestionId,
        },
        update: { value, isNotApplicable: false },
        create: {
          assessmentId: current.id,
          assessmentQuestionId: evidence.assessmentQuestionId,
          value,
          isNotApplicable: false,
        },
        select: { id: true },
      });
      await tx.answerReview.deleteMany({
        where: { responseId: response.id },
      });
      await tx.assessment.updateMany({
        where: { id: current.id, status: "SENT" },
        data: { status: "IN_PROGRESS" },
      });
    }

    return {
      ok: true,
      assessmentQuestionId: evidence.assessmentQuestionId,
      fileNames,
      storageKey: evidence.storageKey,
    };
  });
}

async function sendAssessmentInTransaction(
  tx: Prisma.TransactionClient,
  id: string,
  portalPassword?: string,
  options: { portalPasswordHash?: string | null } = {},
): Promise<{ accessToken: string }> {
  const assessment = await tx.assessment.findUnique({
    where: { id },
    select: { templateId: true, status: true },
  });
  if (!assessment) {
    throw new Error("Assessment not found");
  }
  if (!assessment.templateId) {
    throw new Error("Assessment has no template");
  }
  if (assessment.status !== "DRAFT") {
    throw new Error("Assessment has already been sent");
  }

  const template = await getTemplateForBuilder(assessment.templateId, tx);
  if (!template) {
    throw new Error("Template not found");
  }
  if (template.status !== "PUBLISHED") {
    throw new Error("Template is not published");
  }
  const questionCount = template.sections.reduce(
    (count, section) => count + section.questions.length,
    0,
  );
  if (questionCount === 0) {
    throw new Error("Template has no questions");
  }

  if (portalPassword && !isPasswordWithinMaxBytes(portalPassword)) {
    throw new Error("Portal password is too long");
  }

  const token = generateAccessToken();
  const passwordHash =
    options.portalPasswordHash !== undefined
      ? options.portalPasswordHash
      : portalPassword
        ? await bcrypt.hash(portalPassword, 12)
        : null;
  const sentAt = new Date();

  const claimed = await tx.assessment.updateMany({
    where: { id, status: "DRAFT" },
    data: {
      status: "SENT",
      sentAt,
      accessToken: encryptAccessToken(token),
      tokenHash: hashToken(token),
      tokenExpiresAt: expiryFromNow(),
      portalPasswordHash: passwordHash,
    },
  });
  if (claimed.count === 0) {
    throw new Error("Assessment has already been sent");
  }

  await tx.assessmentQuestion.deleteMany({ where: { assessmentId: id } });

  // Snapshot ids are generated client-side and passed explicitly, so the
  // template→snapshot map is exact without relying on INSERT ... RETURNING
  // row order (which Postgres does not guarantee). Conditional-logic rules
  // are remapped through this map — a scrambled mapping would silently gate
  // questions on the wrong answers.
  const flattened = template.sections.flatMap((section) =>
    section.questions.map((question) => ({ section, question })),
  );
  const questionIdMap = new Map<string, string>();
  const snapshotRows = flattened.map(({ section, question }, index) => {
    const snapshotId = randomUUID();
    questionIdMap.set(question.id, snapshotId);
    return {
      id: snapshotId,
      assessmentId: id,
      sourceQuestionId: question.id,
      sectionTitle: section.title,
      text: question.text,
      helpText: question.helpText,
      type: question.type,
      riskWeight: question.riskWeight,
      required: question.required,
      expectedAnswer: copyJson(question.expectedAnswer),
      options: copyJson(question.options),
      conditionalLogic: Prisma.DbNull,
      controlIds: question.controls.map((link) => link.controlId),
      order: index,
    };
  });

  await tx.assessmentQuestion.createMany({ data: snapshotRows });

  for (const section of template.sections) {
    for (const question of section.questions) {
      const newId = questionIdMap.get(question.id);
      if (!newId) continue;
      const remapped = remapConditionalLogic(
        question.conditionalLogic,
        questionIdMap,
      );
      if (remapped) {
        await tx.assessmentQuestion.update({
          where: { id: newId },
          data: {
            conditionalLogic: remapped as unknown as Prisma.InputJsonValue,
          },
        });
      }
    }
  }

  return { accessToken: token };
}

export async function sendAssessment(
  id: string,
  portalPassword?: string,
  options: { portalPasswordHash?: string | null } = {},
): Promise<{ accessToken: string }> {
  return prisma.$transaction((tx) =>
    sendAssessmentInTransaction(tx, id, portalPassword, options),
  );
}

export function revokeAssessmentToken(id: string) {
  return prisma.assessment.update({
    where: { id },
    data: { accessToken: null, tokenHash: null },
  });
}

export function setAssessmentRecipients(id: string, emails: string[]) {
  const unique = [
    ...new Set(emails.filter((email) => email.trim().length > 0)),
  ];
  return prisma.assessment.update({
    where: { id },
    data: { portalRecipients: unique },
  });
}

export function extendAssessmentToken(id: string, days = 30) {
  return prisma.assessment.update({
    where: { id },
    data: { tokenExpiresAt: expiryFromNow(days) },
  });
}

export async function regenerateAssessmentToken(id: string) {
  const token = generateAccessToken();
  const updated = await prisma.assessment.update({
    where: { id },
    data: {
      accessToken: encryptAccessToken(token),
      tokenHash: hashToken(token),
      tokenExpiresAt: expiryFromNow(),
    },
  });
  return { ...updated, accessToken: token };
}

export async function encryptLegacyAccessTokens(): Promise<number> {
  const rows = await prisma.assessment.findMany({
    where: { accessToken: { not: null } },
    select: { id: true, accessToken: true },
  });
  let encrypted = 0;
  for (const row of rows) {
    if (!row.accessToken || isEncryptedPayload(row.accessToken)) {
      continue;
    }
    const result = await prisma.assessment.updateMany({
      where: { id: row.id, accessToken: row.accessToken },
      data: { accessToken: encryptAccessToken(row.accessToken) },
    });
    if (result.count > 0) {
      encrypted += 1;
    }
  }
  return encrypted;
}

export function getAssessmentByToken(token: string) {
  const tokenHash = hashToken(token);
  return prisma.assessment.findFirst({
    where: { tokenHash },
    include: {
      vendor: { select: { name: true } },
      questions: {
        orderBy: [{ order: "asc" }, { createdAt: "asc" }, { id: "asc" }],
      },
      responses: { include: { review: true } },
      evidence: {
        select: {
          id: true,
          fileName: true,
          assessmentQuestionId: true,
          mimeType: true,
          note: true,
        },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      },
      comments: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
    },
  });
}

export async function getAssessmentPortalToken(
  id: string,
): Promise<string | null> {
  const assessment = await prisma.assessment.findUnique({
    where: { id },
    select: { accessToken: true },
  });
  return decryptAccessToken(assessment?.accessToken);
}

export function getAssessmentForToken(token: string) {
  const tokenHash = hashToken(token);
  return prisma.assessment.findFirst({
    where: { tokenHash },
    select: {
      id: true,
      status: true,
      tokenExpiresAt: true,
      portalPasswordHash: true,
    },
  });
}

export function isTokenExpired(tokenExpiresAt: Date | null): boolean {
  return tokenExpiresAt === null || tokenExpiresAt.getTime() < Date.now();
}

export function isPortalEditable(status: string, tokenExpiresAt: Date | null) {
  if (isTokenExpired(tokenExpiresAt)) {
    return false;
  }
  return status === "SENT" || status === "IN_PROGRESS";
}

function answerValuesMatch(
  currentValue: Prisma.JsonValue | null,
  nextValue: unknown,
): boolean {
  return (
    JSON.stringify(currentValue ?? null) === JSON.stringify(nextValue ?? null)
  );
}

async function saveResponsesInternal(
  token: string,
  answers: SaveProgressInput["answers"],
  revision: number | undefined,
): Promise<{ ok: boolean; stale?: boolean }> {
  if (revision !== undefined && !isValidPortalSaveRevision(revision)) {
    return { ok: false };
  }
  const tokenHash = hashToken(token);
  const assessment = await getAssessmentForToken(token);
  if (
    !assessment ||
    !isPortalEditable(assessment.status, assessment.tokenExpiresAt)
  ) {
    return { ok: false };
  }

  const validQuestions = await prisma.assessmentQuestion.findMany({
    where: { assessmentId: assessment.id },
    select: { id: true, type: true },
  });
  const validQuestionIds = new Set(
    validQuestions.map((question) => question.id),
  );
  const questionTypeById = new Map(
    validQuestions.map((question) => [question.id, question.type]),
  );

  try {
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "assessments" WHERE id = ${assessment.id} FOR UPDATE`;

      const current = await tx.assessment.findUnique({
        where: { id: assessment.id },
        select: {
          status: true,
          tokenExpiresAt: true,
          tokenHash: true,
          saveRevision: true,
        },
      });
      if (
        !current ||
        current.tokenHash !== tokenHash ||
        !isPortalEditable(current.status, current.tokenExpiresAt)
      ) {
        throw new PortalAssessmentLockedError();
      }
      if (revision !== undefined && revision <= current.saveRevision) {
        throw new PortalAssessmentStaleSaveError();
      }
      const nextRevision = revision ?? current.saveRevision + 1;
      if (!isValidPortalSaveRevision(nextRevision)) {
        throw new PortalAssessmentLockedError();
      }

      const answersToSave = answers.filter((answer) =>
        validQuestionIds.has(answer.assessmentQuestionId),
      );
      const fileUploadQuestionIds = answersToSave
        .filter(
          (answer) =>
            questionTypeById.get(answer.assessmentQuestionId) === "FILE_UPLOAD",
        )
        .map((answer) => answer.assessmentQuestionId);
      const evidenceByQuestionId = new Map<string, string[]>();
      if (fileUploadQuestionIds.length > 0) {
        const evidenceRows = await tx.evidence.findMany({
          where: {
            assessmentId: assessment.id,
            assessmentQuestionId: { in: fileUploadQuestionIds },
          },
          select: { assessmentQuestionId: true, fileName: true },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        });
        for (const row of evidenceRows) {
          if (!row.assessmentQuestionId) continue;
          const fileNames =
            evidenceByQuestionId.get(row.assessmentQuestionId) ?? [];
          fileNames.push(row.fileName);
          evidenceByQuestionId.set(row.assessmentQuestionId, fileNames);
        }
      }
      const normalizedAnswers = answersToSave.map((answer) => {
        if (answer.isNotApplicable) {
          return { ...answer, value: null };
        }
        if (
          questionTypeById.get(answer.assessmentQuestionId) !== "FILE_UPLOAD"
        ) {
          return answer;
        }
        const fileNames = evidenceByQuestionId.get(answer.assessmentQuestionId);
        return {
          ...answer,
          value: fileNames && fileNames.length > 0 ? fileNames : null,
        };
      });
      const existingResponses = await tx.response.findMany({
        where: { assessmentId: assessment.id },
        select: {
          assessmentQuestionId: true,
          value: true,
          isNotApplicable: true,
        },
      });
      const existingResponseByQuestionId = new Map(
        existingResponses.map((response) => [
          response.assessmentQuestionId,
          response,
        ]),
      );
      const changedQuestionIds = new Set<string>();
      for (const answer of normalizedAnswers) {
        const existing = existingResponseByQuestionId.get(
          answer.assessmentQuestionId,
        );
        if (
          !existing ||
          existing.isNotApplicable !== answer.isNotApplicable ||
          !answerValuesMatch(existing.value, answer.value)
        ) {
          changedQuestionIds.add(answer.assessmentQuestionId);
        }
      }

      const operations = normalizedAnswers.map((answer) => {
        const value = answer.value === null ? Prisma.DbNull : answer.value;
        return tx.response.upsert({
          where: { assessmentQuestionId: answer.assessmentQuestionId },
          update: { value, isNotApplicable: answer.isNotApplicable },
          create: {
            assessmentId: assessment.id,
            assessmentQuestionId: answer.assessmentQuestionId,
            value,
            isNotApplicable: answer.isNotApplicable,
          },
        });
      });

      const savedResponses = await Promise.all(operations);
      const changedResponseIds = savedResponses
        .filter((response) =>
          changedQuestionIds.has(response.assessmentQuestionId),
        )
        .map((response) => response.id);

      if (changedResponseIds.length > 0) {
        await tx.answerReview.deleteMany({
          where: { responseId: { in: changedResponseIds } },
        });
      }

      await tx.assessment.updateMany({
        where: { id: assessment.id, status: "SENT" },
        data: { status: "IN_PROGRESS" },
      });
      await tx.$executeRaw`UPDATE "assessments" SET "saveRevision" = ${nextRevision} WHERE "id" = ${assessment.id}`;
    });
  } catch (error: unknown) {
    if (error instanceof PortalAssessmentStaleSaveError) {
      return { ok: false, stale: true };
    }
    if (
      error instanceof PortalAssessmentLockedError ||
      (error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2034")
    ) {
      return { ok: false };
    }
    throw error;
  }

  return { ok: true };
}

export function saveResponses(
  token: string,
  answers: SaveProgressInput["answers"],
  options: { revision: number },
): Promise<{ ok: boolean; stale?: boolean }> {
  const revision = options?.revision;
  if (!isValidPortalSaveRevision(revision)) {
    return Promise.resolve({ ok: false });
  }
  return saveResponsesInternal(token, answers, revision);
}

export function saveResponsesForInternalUse(
  token: string,
  answers: SaveProgressInput["answers"],
): Promise<{ ok: boolean; stale?: boolean }> {
  return saveResponsesInternal(token, answers, undefined);
}

export type SubmitAssessmentResult =
  | {
      ok: true;
      missing: 0;
      missingQuestionIds: string[];
      assessmentId: string;
    }
  | {
      ok: false;
      missing: number;
      missingQuestionIds: string[];
    };

export async function submitAssessment(
  token: string,
): Promise<SubmitAssessmentResult> {
  const tokenHash = hashToken(token);
  const claim = await prisma.$transaction(async (tx) => {
    const initial = await tx.assessment.findFirst({
      where: { tokenHash },
      select: { id: true },
    });
    if (!initial) {
      return { ok: false as const, missing: -1, missingQuestionIds: [] };
    }

    await tx.$queryRaw`SELECT id FROM "assessments" WHERE id = ${initial.id} FOR UPDATE`;

    const assessment = await tx.assessment.findUnique({
      where: { id: initial.id },
      include: {
        questions: {
          select: {
            id: true,
            type: true,
            required: true,
            conditionalLogic: true,
          },
        },
        responses: {
          select: {
            assessmentQuestionId: true,
            value: true,
            isNotApplicable: true,
          },
        },
      },
    });

    if (
      !assessment ||
      assessment.tokenHash !== tokenHash ||
      !isPortalEditable(assessment.status, assessment.tokenExpiresAt)
    ) {
      return { ok: false as const, missing: -1, missingQuestionIds: [] };
    }

    const evidenceRows = await tx.evidence.findMany({
      where: { assessmentId: assessment.id },
      select: { assessmentQuestionId: true },
    });
    const questionsWithEvidence = new Set(
      evidenceRows
        .map((row) => row.assessmentQuestionId)
        .filter((questionId): questionId is string => Boolean(questionId)),
    );
    const questionTypeById = new Map(
      assessment.questions.map((question) => [question.id, question.type]),
    );

    const answers: PortalAnswers = {};
    for (const response of assessment.responses) {
      const isFileUpload =
        questionTypeById.get(response.assessmentQuestionId) === "FILE_UPLOAD";
      const hasEvidence = questionsWithEvidence.has(
        response.assessmentQuestionId,
      );
      answers[response.assessmentQuestionId] = {
        value:
          isFileUpload && !hasEvidence
            ? null
            : toPortalAnswerValue(response.value),
        isNotApplicable: response.isNotApplicable,
      };
    }

    const missing = findMissingRequiredQuestions(
      assessment.questions.map((question) => ({
        id: question.id,
        required: question.required,
        conditionalLogic: question.conditionalLogic,
      })),
      answers,
    );

    if (missing.length > 0) {
      return {
        ok: false as const,
        missing: missing.length,
        missingQuestionIds: missing.map((question) => question.id),
      };
    }

    const previousStatus = assessment.status;
    const previousSubmittedAt = assessment.submittedAt;
    const claimedSubmittedAt = new Date();
    const claimed = await tx.assessment.updateMany({
      where: {
        id: assessment.id,
        tokenHash,
        status: { in: ["SENT", "IN_PROGRESS"] },
      },
      data: { status: "SUBMITTED", submittedAt: claimedSubmittedAt },
    });
    if (claimed.count === 0) {
      return { ok: false as const, missing: -1, missingQuestionIds: [] };
    }

    return {
      ok: true as const,
      assessmentId: assessment.id,
      previousStatus,
      previousSubmittedAt,
      claimedSubmittedAt,
    };
  });

  if (!claim.ok) {
    return claim;
  }

  try {
    await scoreAssessment(claim.assessmentId);
  } catch (error: unknown) {
    console.error(
      "Scoring failed for assessment:",
      claim.assessmentId,
      error instanceof Error ? error.message : String(error),
    );
    const restored = await prisma.assessment.updateMany({
      where: {
        id: claim.assessmentId,
        status: "SUBMITTED",
        submittedAt: claim.claimedSubmittedAt,
      },
      data: {
        status: claim.previousStatus,
        submittedAt: claim.previousSubmittedAt,
      },
    });
    if (restored.count === 0) {
      console.error(
        "Failed to roll back submission state after scoring failure:",
        claim.assessmentId,
      );
    }
    throw new Error("Assessment scoring failed, please try submitting again.");
  }

  return {
    ok: true,
    missing: 0,
    missingQuestionIds: [],
    assessmentId: claim.assessmentId,
  };
}

export function getEvidence(id: string) {
  return prisma.evidence.findUnique({ where: { id } });
}

export function getEvidenceWithAssessmentVendor(id: string) {
  return prisma.evidence.findUnique({
    where: { id },
    include: { assessment: { select: { vendorId: true } } },
  });
}

export function getAssessmentVisibilityContext(id: string) {
  return prisma.assessment.findUnique({
    where: { id },
    select: {
      questions: {
        select: { id: true, conditionalLogic: true },
      },
      responses: {
        select: {
          assessmentQuestionId: true,
          value: true,
          isNotApplicable: true,
        },
      },
    },
  });
}

export function getAssessmentForEmail(id: string): Promise<{
  title: string;
  accessToken: string | null;
  dueDate: Date | null;
  vendorName: string;
  vendorContactEmail: string;
} | null> {
  return prisma.assessment
    .findUnique({
      where: { id },
      select: {
        title: true,
        accessToken: true,
        dueDate: true,
        vendor: { select: { name: true, contactEmail: true } },
      },
    })
    .then((record) =>
      record
        ? {
            title: record.title,
            accessToken: decryptAccessToken(record.accessToken),
            dueDate: record.dueDate,
            vendorName: record.vendor.name,
            vendorContactEmail: record.vendor.contactEmail,
          }
        : null,
    );
}

export function getAssessmentQuestion(id: string) {
  return prisma.assessmentQuestion.findUnique({
    where: { id },
    select: { assessmentId: true, type: true },
  });
}
