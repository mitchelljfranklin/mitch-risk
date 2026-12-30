import { computeTotalScore, scoreResponses } from "@/lib/scoring";
import { computeQuestionVisibility, toPortalAnswerValue } from "@/lib/portal";
import { prisma } from "@/lib/prisma";
import {
  assessmentTimestamp,
  compareAssessmentsByLatest,
} from "@/lib/latest-assessment";
import { AUTOMATED_FINDING_DESCRIPTION } from "@/lib/schemas/findings";
import { scoringSettingsSchema } from "@/lib/settings/schema";
import { dispatchWebhook } from "@/lib/webhooks";
import {
  type Prisma,
  type RiskWeight,
} from "../../prisma/generated/prisma/client";

export async function refreshVendorScore(
  client: Prisma.TransactionClient,
  vendorId: string,
): Promise<void> {
  const scoredAssessments = await client.assessment.findMany({
    where: {
      vendorId,
      status: { in: ["SUBMITTED", "UNDER_REVIEW", "COMPLETED"] },
      score: { not: null },
    },
    select: {
      id: true,
      score: true,
      submittedAt: true,
      completedAt: true,
      createdAt: true,
    },
  });
  const latest = [...scoredAssessments].sort(compareAssessmentsByLatest)[0];
  await client.vendor.update({
    where: { id: vendorId },
    data: {
      overallScore: latest?.score ?? null,
      lastAssessedAt: latest ? new Date(assessmentTimestamp(latest)) : null,
    },
  });
}

async function readCurrentRiskWeights(
  client: Prisma.TransactionClient,
): Promise<Record<RiskWeight, number>> {
  const row = await client.appSetting.findUnique({
    where: { key: "scoring.riskWeights" },
    select: { value: true },
  });
  return scoringSettingsSchema.parse({ riskWeights: row?.value }).riskWeights;
}

function sameRiskWeights(
  first: Record<RiskWeight, number>,
  second: Record<RiskWeight, number>,
): boolean {
  return (
    first.CRITICAL === second.CRITICAL &&
    first.HIGH === second.HIGH &&
    first.MEDIUM === second.MEDIUM &&
    first.LOW === second.LOW
  );
}

type ScoreAssessmentOptions = {
  riskWeights?: Record<RiskWeight, number>;
  expectedRiskWeights?: Record<RiskWeight, number>;
  notifyWebhooks?: boolean;
  preserveUpdatedAt?: boolean;
};

async function scoreAssessmentInternal(
  assessmentId: string,
  options: ScoreAssessmentOptions = {},
): Promise<boolean> {
  const newFindingIds: string[] = [];
  const scored = await prisma.$transaction(async (tx) => {
    const initial = await tx.assessment.findUnique({
      where: { id: assessmentId },
      select: { vendorId: true },
    });
    if (!initial) {
      throw new Error("Assessment not found");
    }
    const vendorLocked = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "vendors" WHERE id = ${initial.vendorId} FOR UPDATE
    `;
    if (vendorLocked.length === 0) {
      throw new Error("Assessment not found");
    }
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "assessments" WHERE id = ${assessmentId} FOR UPDATE
    `;
    if (locked.length === 0) {
      throw new Error("Assessment not found");
    }
    const assessment = await tx.assessment.findUnique({
      where: { id: assessmentId },
      include: {
        questions: {
          select: {
            id: true,
            type: true,
            riskWeight: true,
            expectedAnswer: true,
            conditionalLogic: true,
            controlIds: true,
            text: true,
          },
        },
        responses: {
          select: {
            id: true,
            assessmentQuestionId: true,
            value: true,
            isNotApplicable: true,
            isCompliant: true,
          },
        },
      },
    });
    if (!assessment) {
      throw new Error("Assessment not found");
    }
    if (options.expectedRiskWeights) {
      const currentWeights = await readCurrentRiskWeights(tx);
      if (!sameRiskWeights(currentWeights, options.expectedRiskWeights)) {
        return false;
      }
    }
    const riskWeights =
      options.riskWeights ?? (await readCurrentRiskWeights(tx));

    const answers: Record<
      string,
      {
        value: ReturnType<typeof toPortalAnswerValue>;
        isNotApplicable: boolean;
      }
    > = {};
    for (const response of assessment.responses) {
      answers[response.assessmentQuestionId] = {
        value: toPortalAnswerValue(response.value),
        isNotApplicable: response.isNotApplicable,
      };
    }
    const questionVisibility = computeQuestionVisibility(
      assessment.questions,
      answers,
    );
    const visibleQuestions = assessment.questions.filter(
      (question) => questionVisibility.get(question.id) !== false,
    );
    const visibleQuestionIds = new Set(
      visibleQuestions.map((question) => question.id),
    );
    const visibleResponses = assessment.responses.filter((response) =>
      visibleQuestionIds.has(response.assessmentQuestionId),
    );
    const hiddenResponses = assessment.responses.filter(
      (response) => !visibleQuestionIds.has(response.assessmentQuestionId),
    );
    const visibleScored = scoreResponses(
      visibleQuestions,
      visibleResponses,
      riskWeights,
    );
    const hiddenScored = hiddenResponses.map((response) => ({
      id: response.id,
      isCompliant: null,
      weightedScore: 0,
      maxScore: 0,
    }));
    const scoredForPersistence = [...visibleScored, ...hiddenScored];
    const totalScore = computeTotalScore(visibleScored);

    // Resolve every referenced control code in one query up front, rather than
    // one query per non-compliant response inside the transaction (N+1).
    const referencedControlIds = [
      ...new Set(visibleQuestions.flatMap((question) => question.controlIds)),
    ];
    const controls =
      referencedControlIds.length > 0
        ? await tx.control.findMany({
            where: { id: { in: referencedControlIds } },
            select: { id: true, code: true },
          })
        : [];
    const controlCodeById = new Map(
      controls.map((control) => [control.id, control.code]),
    );

    // Group responses by their identical result tuple so a whole assessment
    // is reconciled in a handful of updateMany statements instead of one
    // round-trip per answer (129+ on the full NIST questionnaire).
    const responseGroups = new Map<
      string,
      {
        ids: string[];
        data: {
          isCompliant: boolean | null;
          weightedScore: number;
          maxScore: number;
        };
      }
    >();
    for (const result of scoredForPersistence) {
      const key = `${result.isCompliant}|${result.weightedScore}|${result.maxScore}`;
      const group = responseGroups.get(key) ?? {
        ids: [],
        data: {
          isCompliant: result.isCompliant,
          weightedScore: result.weightedScore,
          maxScore: result.maxScore,
        },
      };
      group.ids.push(result.id);
      responseGroups.set(key, group);
    }
    for (const group of responseGroups.values()) {
      await tx.response.updateMany({
        where: { id: { in: group.ids } },
        data: group.data,
      });
    }

    await tx.assessment.update({
      where: { id: assessmentId },
      data: {
        score: totalScore,
        ...(options.preserveUpdatedAt
          ? { updatedAt: assessment.updatedAt }
          : {}),
      },
    });

    // Upsert OPEN auto-findings keyed by responseId so reviewer-set status/notes
    // survive a rescore. Closed auto-findings remain as history even when the
    // question becomes hidden or the response becomes compliant; only OPEN
    // auto-findings are removed for those responses. Only a response that moves
    // from compliant/hidden back to non-compliant gets a new OPEN finding, so
    // rescoring does not re-raise a finding a reviewer resolved while the
    // response was still non-compliant. Manual findings (responseId = null) are
    // left untouched.
    const nonCompliantResponseIds = visibleScored
      .filter((result) => result.isCompliant === false)
      .map((result) => result.id);

    await tx.finding.deleteMany({
      where: {
        assessmentId,
        responseId: { not: null },
        status: "OPEN",
        NOT: { responseId: { in: nonCompliantResponseIds } },
      },
    });

    const responseMap = new Map(
      assessment.responses.map((response) => [response.id, response]),
    );
    const questionMap = new Map(
      assessment.questions.map((question) => [question.id, question]),
    );

    const existingFindings = await tx.finding.findMany({
      where: {
        assessmentId,
        responseId: { in: nonCompliantResponseIds },
      },
      select: { id: true, responseId: true, status: true },
    });
    const findingByResponseId = new Map(
      existingFindings
        .filter((finding) => finding.status === "OPEN")
        .map((finding) => [finding.responseId, finding.id]),
    );
    const resolvedResponseIds = new Set(
      existingFindings
        .filter((finding) => finding.status !== "OPEN")
        .map((finding) => finding.responseId),
    );

    const preparedFindings: {
      responseId: string;
      existingId: string | null;
      data: {
        controlCodes: string[];
        severity: RiskWeight;
        title: string;
      };
    }[] = [];
    for (const result of visibleScored) {
      if (result.isCompliant !== false) {
        continue;
      }
      const response = responseMap.get(result.id);
      if (!response) {
        continue;
      }
      const question = questionMap.get(response.assessmentQuestionId);
      if (!question) {
        continue;
      }
      const existingId = findingByResponseId.get(result.id) ?? null;
      const previouslyNonCompliant = response.isCompliant === false;
      if (
        !existingId &&
        previouslyNonCompliant &&
        resolvedResponseIds.has(result.id)
      ) {
        continue;
      }

      preparedFindings.push({
        responseId: result.id,
        existingId,
        data: {
          controlCodes: question.controlIds
            .map((controlId) => controlCodeById.get(controlId))
            .filter((code): code is string => Boolean(code)),
          severity: question.riskWeight,
          title: question.text.slice(0, 100),
        },
      });
    }

    for (const finding of preparedFindings) {
      if (!finding.existingId) {
        continue;
      }
      await tx.finding.update({
        where: { id: finding.existingId },
        data: finding.data,
      });
    }

    const toCreate = preparedFindings.filter((finding) => !finding.existingId);
    if (toCreate.length > 0) {
      // Single statement instead of one create per non-compliant answer;
      // returned ids feed the FINDING_CREATED webhooks below.
      const created = await tx.finding.createManyAndReturn({
        data: toCreate.map((finding) => ({
          assessmentId,
          responseId: finding.responseId,
          ...finding.data,
          description: AUTOMATED_FINDING_DESCRIPTION,
        })),
        select: { id: true },
        skipDuplicates: true,
      });
      newFindingIds.push(...created.map((finding) => finding.id));
    }

    if (assessment.vendorId) {
      await refreshVendorScore(tx, assessment.vendorId);
    }
    return true;
  });
  if (!scored) {
    return false;
  }

  if (options.notifyWebhooks !== false && newFindingIds.length > 0) {
    try {
      const assessmentWithVendor = await prisma.assessment.findUnique({
        where: { id: assessmentId },
        select: {
          id: true,
          title: true,
          vendor: { select: { id: true, name: true } },
        },
      });
      if (assessmentWithVendor) {
        const newFindings = await prisma.finding.findMany({
          where: { id: { in: newFindingIds } },
          select: { id: true, title: true, severity: true },
        });
        for (const finding of newFindings) {
          dispatchWebhook("FINDING_CREATED", {
            findingId: finding.id,
            findingTitle: finding.title,
            severity: finding.severity,
            assessmentId,
            assessmentTitle: assessmentWithVendor.title,
            vendorId: assessmentWithVendor.vendor.id,
            vendorName: assessmentWithVendor.vendor.name,
          }).catch((error: unknown) => {
            console.error(
              "Failed to dispatch finding-created webhook:",
              error instanceof Error ? error.message : String(error),
            );
          });
        }
      }
    } catch (error: unknown) {
      console.error(
        "Scoring post-commit notification failed for assessment:",
        assessmentId,
        error instanceof Error ? error.message : String(error),
      );
    }
  }
  return true;
}

export async function scoreAssessment(
  assessmentId: string,
  options: {
    riskWeights?: Record<RiskWeight, number>;
    notifyWebhooks?: boolean;
    preserveUpdatedAt?: boolean;
  } = {},
): Promise<void> {
  await scoreAssessmentInternal(assessmentId, options);
}

export type RescoreScoredAssessmentsResult = {
  scoredCount: number;
  eligibleCount: number;
  completed: boolean;
};

export async function rescoreScoredAssessments(
  riskWeights: Record<RiskWeight, number>,
  options: {
    assessmentIds?: readonly string[];
    requireCurrentWeights?: boolean;
    shouldContinue?: () => boolean;
  } = {},
): Promise<RescoreScoredAssessmentsResult> {
  const eligibleAssessments = await prisma.assessment.findMany({
    where: { status: { in: ["SUBMITTED", "UNDER_REVIEW", "COMPLETED"] } },
    select: { id: true },
  });
  const requestedIds = options.assessmentIds
    ? new Set(options.assessmentIds)
    : null;
  const assessments = requestedIds
    ? eligibleAssessments.filter((assessment) =>
        requestedIds.has(assessment.id),
      )
    : eligibleAssessments;
  let scoredCount = 0;
  let aborted = false;
  for (const assessment of assessments) {
    if (options.shouldContinue && !options.shouldContinue()) {
      aborted = true;
      break;
    }
    const scored = await scoreAssessmentInternal(assessment.id, {
      riskWeights,
      ...(options.requireCurrentWeights === false
        ? {}
        : { expectedRiskWeights: riskWeights }),
      notifyWebhooks: false,
      preserveUpdatedAt: true,
    });
    if (scored) {
      scoredCount += 1;
    }
  }
  return {
    scoredCount,
    eligibleCount: eligibleAssessments.length,
    completed: !aborted && scoredCount === eligibleAssessments.length,
  };
}
