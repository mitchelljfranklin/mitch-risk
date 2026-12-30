import { Prisma, type RiskWeight } from "../../prisma/generated/prisma/client";

import { summarizeAttention } from "@/lib/attention";
import { utcDayStartOf } from "@/lib/calendar-dates";
import { prisma } from "@/lib/prisma";
import { failedEmailAttentionWhere } from "@/lib/db/notifications";
import {
  assessmentTimestamp,
  compareAssessmentsByLatest,
} from "@/lib/latest-assessment";
import { getScoringSettings } from "@/lib/settings";
import {
  computeDomainCompliance,
  computeRiskByTier,
  computeScoreTrend,
  ragBand,
} from "@/lib/dashboard-insights";
import {
  computeLatestCompletedScoreTrend,
  lastTwelveUtcMonthStarts,
  subtractUtcMonthsClamped,
  type CompletedScoreSample,
} from "@/lib/dashboard-overview";

export type DomainScore = {
  domain: string;
  frameworkId: string;
  frameworkName: string;
  complianceRatio: number;
  controlCount: number;
};

export type FrameworkCompliance = {
  frameworkId: string;
  frameworkName: string;
  frameworkVersion: string;
  mappedControlCount: number;
  domains: { domain: string; complianceRatio: number; controlCount: number }[];
};

type QuestionWithResponse = {
  controlIds: string[];
  riskWeight: RiskWeight;
  response: { isNotApplicable: boolean; isCompliant: boolean | null } | null;
};

function toDomainQuestionInputs(
  questions: QuestionWithResponse[],
  controlDomainMap: Map<string, string>,
) {
  return questions
    .filter((question) =>
      question.controlIds.some((controlId) => controlDomainMap.has(controlId)),
    )
    .map((question) => ({
      controlIds: question.controlIds,
      riskWeight: question.riskWeight,
      isNotApplicable: question.response?.isNotApplicable ?? false,
      isCompliant: question.response?.isCompliant ?? null,
    }));
}

async function getFrameworkCompliance(
  assessmentId: string,
): Promise<FrameworkCompliance[]> {
  const questions = await prisma.assessmentQuestion.findMany({
    where: { assessmentId },
    include: { response: true },
  });

  const controlIds = [
    ...new Set(questions.flatMap((question) => question.controlIds)),
  ];
  if (controlIds.length === 0) {
    return [];
  }

  const controls = await prisma.control.findMany({
    where: { id: { in: controlIds } },
    select: {
      id: true,
      domain: true,
      framework: { select: { id: true, name: true, version: true } },
    },
  });

  const byFramework = new Map<
    string,
    { name: string; version: string; domainMap: Map<string, string> }
  >();
  for (const control of controls) {
    const entry = byFramework.get(control.framework.id) ?? {
      name: control.framework.name,
      version: control.framework.version,
      domainMap: new Map<string, string>(),
    };
    entry.domainMap.set(control.id, control.domain);
    byFramework.set(control.framework.id, entry);
  }

  const { riskWeights } = await getScoringSettings();

  const result: FrameworkCompliance[] = [];
  for (const [frameworkId, frameworkInfo] of byFramework.entries()) {
    const mappedControlIds = new Set<string>();
    for (const question of questions) {
      for (const controlId of question.controlIds) {
        if (frameworkInfo.domainMap.has(controlId)) {
          mappedControlIds.add(controlId);
        }
      }
    }

    const domains = computeDomainCompliance(
      toDomainQuestionInputs(questions, frameworkInfo.domainMap),
      frameworkInfo.domainMap,
      riskWeights,
    ).map((domain) => ({
      domain: domain.domain,
      complianceRatio: domain.ratio,
      controlCount: domain.controlCount,
    }));

    result.push({
      frameworkId,
      frameworkName: frameworkInfo.name,
      frameworkVersion: frameworkInfo.version,
      mappedControlCount: mappedControlIds.size,
      domains,
    });
  }

  return result.sort((a, b) => a.frameworkName.localeCompare(b.frameworkName));
}

export async function getVendorProfile(vendorId: string) {
  const vendor = await prisma.vendor.findUnique({
    where: { id: vendorId },
    include: {
      assessments: {
        where: { status: { notIn: ["DRAFT", "SENT", "IN_PROGRESS"] } },
        select: {
          id: true,
          title: true,
          submittedAt: true,
          completedAt: true,
          createdAt: true,
          score: true,
        },
      },
    },
  });
  if (!vendor) {
    return null;
  }

  const assessments = [...vendor.assessments].sort(compareAssessmentsByLatest);
  const latest = assessments[0];
  let frameworkCompliance: FrameworkCompliance[] = [];
  if (latest) {
    frameworkCompliance = await getFrameworkCompliance(latest.id);
  }

  const domainBreakdown: DomainScore[] = frameworkCompliance.flatMap(
    (framework) =>
      framework.domains.map((domain) => ({
        domain: domain.domain,
        frameworkId: framework.frameworkId,
        frameworkName: framework.frameworkName,
        complianceRatio: domain.complianceRatio,
        controlCount: domain.controlCount,
      })),
  );

  return {
    overallScore: vendor.overallScore,
    lastAssessedAt: vendor.lastAssessedAt,
    history: assessments.map((assessment) => ({
      id: assessment.id,
      title: assessment.title,
      submittedAt: assessment.submittedAt,
      score: assessment.score,
    })),
    trend: computeScoreTrend(
      // Sorted newest-first above; the regression expects oldest-first.
      [...assessments].reverse().map((assessment) => assessment.score),
    ),
    domainBreakdown,
    frameworkCompliance,
  };
}

export type HeatmapControl = {
  id: string;
  code: string;
  title: string;
  domain: string;
  complianceRatio: number;
  rag: "green" | "amber" | "red" | "none";
  isSharedResponsibility: boolean;
};

export async function getVendorHeatmap(
  vendorId: string,
  frameworkId: string,
): Promise<HeatmapControl[]> {
  const controls = await prisma.control.findMany({
    where: { frameworkId },
    orderBy: [{ order: "asc" }, { code: "asc" }, { id: "asc" }],
    select: {
      id: true,
      code: true,
      title: true,
      domain: true,
      isSharedResponsibility: true,
    },
  });
  const frameworkControlIds = controls.map((control) => control.id);
  if (frameworkControlIds.length === 0) {
    return [];
  }

  const assessments = await prisma.assessment.findMany({
    where: {
      vendorId,
      status: { notIn: ["DRAFT", "SENT", "IN_PROGRESS"] },
      questions: {
        some: { controlIds: { hasSome: frameworkControlIds } },
      },
    },
    select: {
      id: true,
      createdAt: true,
      submittedAt: true,
      completedAt: true,
    },
  });
  const latestAssessment = [...assessments].sort(compareAssessmentsByLatest)[0];
  if (!latestAssessment) {
    return [];
  }

  const questions = await prisma.assessmentQuestion.findMany({
    where: { assessmentId: latestAssessment.id },
    include: { response: true },
  });

  const controlMap = new Map(
    controls.map((control) => [
      control.id,
      {
        compliant: 0,
        total: 0,
        code: control.code,
        title: control.title,
        domain: control.domain,
        isSharedResponsibility: control.isSharedResponsibility,
      },
    ]),
  );

  for (const question of questions) {
    if (
      !question.response ||
      question.response.isNotApplicable ||
      question.response.isCompliant === null
    ) {
      continue;
    }
    for (const controlId of question.controlIds) {
      const entry = controlMap.get(controlId);
      if (!entry) {
        continue;
      }
      entry.total += 1;
      if (question.response.isCompliant) {
        entry.compliant += 1;
      }
    }
  }

  const settings = await getScoringSettings();
  const { green, amber } = settings.ragThresholds;

  return [...controlMap.entries()].map(([id, entry]) => {
    const hasQuestions = entry.total > 0;
    const ratio = hasQuestions ? entry.compliant / entry.total : 0;
    let rag: HeatmapControl["rag"];
    if (!hasQuestions) {
      rag = "none";
    } else if (ratio >= green) {
      rag = "green";
    } else if (ratio >= amber) {
      rag = "amber";
    } else {
      rag = "red";
    }
    return {
      id,
      code: entry.code,
      title: entry.title,
      domain: entry.domain,
      complianceRatio: ratio,
      rag,
      isSharedResponsibility: entry.isSharedResponsibility,
    };
  });
}

export type VendorFrameworkSummary = {
  frameworkId: string;
  frameworkName: string;
  frameworkVersion: string;
  ratio: number | null;
  assessedControlCount: number;
  totalControlCount: number;
  gapCount: number;
  domains: DomainRadarPoint[];
  assessment: { id: string; title: string; date: Date } | null;
};

export async function getVendorFrameworkSummaries(
  vendorId: string,
  frameworks: { id: string; name: string; version: string }[],
): Promise<VendorFrameworkSummary[]> {
  return Promise.all(
    frameworks.map(async (framework) => {
      const [heatmap, radar] = await Promise.all([
        getVendorHeatmap(vendorId, framework.id),
        getVendorDomainRadar(vendorId, framework.id),
      ]);
      const totalControlCount = heatmap.length;
      const assessedControlCount = heatmap.filter(
        (control) => control.rag !== "none",
      ).length;
      const gapCount = heatmap.filter(
        (control) => control.rag === "red",
      ).length;

      let weightedTotal = 0;
      let weightTotal = 0;
      for (const domain of radar.domains) {
        const weight = Math.max(1, domain.controlCount);
        weightedTotal += domain.currentRatio * weight;
        weightTotal += weight;
      }

      return {
        frameworkId: framework.id,
        frameworkName: framework.name,
        frameworkVersion: framework.version,
        ratio: weightTotal > 0 ? weightedTotal / weightTotal : null,
        assessedControlCount,
        totalControlCount,
        gapCount,
        domains: radar.domains,
        assessment: radar.assessment,
      };
    }),
  );
}

export type DomainRadarPoint = {
  domain: string;
  current: number;
  currentRatio: number;
  controlCount: number;
  previous: number | null;
};

export async function getVendorDomainRadar(
  vendorId: string,
  frameworkId: string,
): Promise<{
  domains: DomainRadarPoint[];
  hasPrevious: boolean;
  assessment: { id: string; title: string; date: Date } | null;
}> {
  const controls = await prisma.control.findMany({
    where: { frameworkId },
    select: { id: true, domain: true },
  });
  const controlDomainMap = new Map(
    controls.map((control) => [control.id, control.domain]),
  );
  const controlCountByDomain = new Map<string, number>();
  for (const control of controls) {
    controlCountByDomain.set(
      control.domain,
      (controlCountByDomain.get(control.domain) ?? 0) + 1,
    );
  }
  const frameworkControlIds = controls.map((control) => control.id);

  const allAssessments =
    frameworkControlIds.length === 0
      ? []
      : await prisma.assessment.findMany({
          where: {
            vendorId,
            status: { notIn: ["DRAFT", "SENT", "IN_PROGRESS"] },
            questions: {
              some: { controlIds: { hasSome: frameworkControlIds } },
            },
          },
          select: {
            id: true,
            title: true,
            createdAt: true,
            submittedAt: true,
            completedAt: true,
          },
        });
  const assessments = [...allAssessments]
    .sort(compareAssessmentsByLatest)
    .slice(0, 2);

  const { riskWeights } = await getScoringSettings();

  const computeForAssessment = async (assessmentId: string) => {
    const questions = await prisma.assessmentQuestion.findMany({
      where: { assessmentId },
      include: { response: true },
    });
    return computeDomainCompliance(
      toDomainQuestionInputs(questions, controlDomainMap),
      controlDomainMap,
      riskWeights,
    );
  };

  const [currentAssessment, previousAssessment] = assessments;
  if (!currentAssessment) {
    return { domains: [], hasPrevious: false, assessment: null };
  }

  const current = await computeForAssessment(currentAssessment.id);
  const previous = previousAssessment
    ? await computeForAssessment(previousAssessment.id)
    : [];

  const previousMap = new Map(
    previous.map((entry) => [entry.domain, entry.ratio]),
  );

  const domains = current.map((entry) => {
    const previousRatio = previousMap.get(entry.domain);
    return {
      domain: entry.domain,
      current: Math.round(entry.ratio * 100),
      currentRatio: entry.ratio,
      controlCount: controlCountByDomain.get(entry.domain) ?? 0,
      previous:
        previousRatio === undefined ? null : Math.round(previousRatio * 100),
    };
  });

  return {
    domains,
    hasPrevious: previous.length > 0,
    assessment: {
      id: currentAssessment.id,
      title: currentAssessment.title,
      date: new Date(assessmentTimestamp(currentAssessment)),
    },
  };
}

function computeScoreDistribution(
  vendors: Array<{ overallScore: number | null }>,
  ragThresholds: { green: number; amber: number },
) {
  const distribution = { green: 0, amber: 0, red: 0, unscored: 0 };
  let totalScore = 0;
  let scoredCount = 0;

  for (const vendor of vendors) {
    if (vendor.overallScore === null) {
      distribution.unscored++;
    } else {
      totalScore += vendor.overallScore;
      scoredCount++;
      distribution[ragBand(vendor.overallScore, ragThresholds)]++;
    }
  }

  return { distribution, totalScore, scoredCount };
}

type VendorWithAssessments = {
  id: string;
  assessments: Array<{ id: string }>;
};

const TOP_DEFICIENT_CONTROL_LIMIT = 10;

// Aggregated in SQL (controlIds is a scalar array, so counts run through
// unnest) — pulling every non-compliant response into Node does not scale
// with portfolio size.
async function computeTopDeficientControls(
  allVendors: VendorWithAssessments[],
): Promise<
  {
    code: string;
    title: string;
    vendorCount: number;
    frameworkName: string | null;
    frameworkVersion: string | null;
    domain: string | null;
  }[]
> {
  const latestPerVendor = new Map<string, string>();
  for (const vendor of allVendors) {
    const latest = vendor.assessments[0];
    if (latest) {
      latestPerVendor.set(vendor.id, latest.id);
    }
  }

  const latestIds = [...latestPerVendor.values()];
  if (latestIds.length === 0) {
    return [];
  }

  const rows = await prisma.$queryRaw<
    { control_id: string; vendor_count: bigint }[]
  >`
    SELECT u.ctrl AS control_id, COUNT(DISTINCT a."vendorId") AS vendor_count
    FROM responses r
    JOIN assessment_questions aq ON aq.id = r."assessmentQuestionId"
    JOIN assessments a ON a.id = r."assessmentId"
    CROSS JOIN LATERAL unnest(aq."controlIds") AS u(ctrl)
    JOIN "controls" c ON c.id = u.ctrl
    WHERE r."isCompliant" = false
      AND a."status" NOT IN ('DRAFT', 'SENT', 'IN_PROGRESS')
      AND a."id" IN (${Prisma.join(latestIds)})
    GROUP BY u.ctrl
    ORDER BY vendor_count DESC, u.ctrl ASC
    LIMIT ${TOP_DEFICIENT_CONTROL_LIMIT}
  `;

  if (rows.length === 0) {
    return [];
  }
  const controlIds = rows.map((row) => row.control_id);
  const topControls = await prisma.control.findMany({
    where: { id: { in: controlIds } },
    select: {
      id: true,
      code: true,
      title: true,
      domain: true,
      framework: { select: { name: true, version: true } },
    },
  });
  const controlMap = new Map(
    topControls.map((control) => [control.id, control]),
  );

  const deficientControls: {
    code: string;
    title: string;
    vendorCount: number;
    frameworkName: string;
    frameworkVersion: string;
    domain: string;
  }[] = [];
  for (const row of rows) {
    const control = controlMap.get(row.control_id);
    if (!control) continue;
    deficientControls.push({
      code: control.code,
      title: control.title,
      vendorCount: Number(row.vendor_count),
      frameworkName: control.framework.name,
      frameworkVersion: control.framework.version,
      domain: control.domain,
    });
  }
  return deficientControls;
}

export async function getDashboardData(
  options: {
    includeFailedEmails?: boolean;
    includeAssessmentAttentionLists?: boolean;
    includeAssessmentData?: boolean;
    now?: Date;
  } = {},
) {
  const includeFailedEmails = options.includeFailedEmails ?? true;
  const includeAssessmentAttentionLists =
    options.includeAssessmentAttentionLists ?? true;
  const includeAssessmentData = options.includeAssessmentData ?? true;
  const now = options.now ?? new Date();
  const todayStart = utcDayStartOf(now);

  if (!includeAssessmentData) {
    const [vendorRows, scoringSettings] = await Promise.all([
      prisma.vendor.findMany({
        orderBy: [{ name: "asc" }, { id: "asc" }],
        select: {
          id: true,
          name: true,
          tier: true,
          overallScore: true,
          lastAssessedAt: true,
          createdAt: true,
        },
      }),
      getScoringSettings(),
    ]);
    const ragThresholds = scoringSettings.ragThresholds;
    const { distribution, totalScore, scoredCount } = computeScoreDistribution(
      vendorRows,
      ragThresholds,
    );
    const averageScore = scoredCount > 0 ? totalScore / scoredCount : null;
    const riskByTier = computeRiskByTier(
      vendorRows.map((vendor) => ({
        tier: vendor.tier,
        overallScore: vendor.overallScore,
      })),
      ragThresholds,
    );
    const vendorsByTier: Record<string, number> = {
      CRITICAL: 0,
      HIGH: 0,
      MEDIUM: 0,
      LOW: 0,
      Unspecified: 0,
    };
    for (const vendor of vendorRows) {
      const tier =
        vendor.tier && vendor.tier in vendorsByTier
          ? vendor.tier
          : "Unspecified";
      vendorsByTier[tier] += 1;
    }
    const vendorTrend = computeVendorTrend(vendorRows, now);
    const failedEmails = includeFailedEmails
      ? await prisma.notificationLog.findMany({
          where: failedEmailAttentionWhere(now),
          select: {
            id: true,
            sentTo: true,
            subject: true,
            status: true,
            sentAt: true,
          },
          orderBy: [{ sentAt: "desc" }, { id: "desc" }],
        })
      : [];
    const belowThreshold = vendorRows.filter(
      (vendor) =>
        vendor.overallScore !== null &&
        vendor.overallScore < ragThresholds.amber,
    );
    const attentionBreakdown = {
      unreviewed: 0,
      overdueAssessments: 0,
      belowThreshold: belowThreshold.length,
      reassessments: 0,
      clarifications: 0,
      failedEmails: failedEmails.length,
    };
    const needsAttentionSummary = summarizeAttention(attentionBreakdown);
    return {
      vendors: vendorRows.map((vendor) => ({
        id: vendor.id,
        name: vendor.name,
        tier: vendor.tier,
        overallScore: vendor.overallScore,
        lastAssessedAt: vendor.lastAssessedAt,
        overdueCount: 0,
        assessmentCount: 0,
        latestAssessmentTitle: null,
        latestAssessmentDate: null,
      })),
      vendorCount: vendorRows.length,
      averageScore,
      openFindings: 0,
      needsAttention: needsAttentionSummary.totalItems,
      attentionBreakdown,
      scoreDistribution: distribution,
      topDeficientControls: [],
      riskByTier,
      assessmentStatusCounts: {
        DRAFT: 0,
        SENT: 0,
        IN_PROGRESS: 0,
        SUBMITTED: 0,
        UNDER_REVIEW: 0,
        COMPLETED: 0,
        OVERDUE: 0,
      },
      vendorsByTier,
      portfolioScoreTrend: [],
      vendorTrend,
      findingTrend: "stable" as const,
      scoreTrend: "stable" as const,
      attentionGroups: {
        overdue: [],
        belowThreshold: belowThreshold.map((vendor) => ({
          vendorId: vendor.id,
          vendorName: vendor.name,
          score: vendor.overallScore,
        })),
        unreviewed: [],
        clarifications: [],
        failedEmails: failedEmails.map((email) => ({
          id: email.id,
          sentTo: email.sentTo,
          subject: email.subject,
          status: email.status,
          sentAt: email.sentAt,
        })),
        amberThreshold: ragThresholds.amber,
      },
    };
  }

  const allVendors = await prisma.vendor.findMany({
    orderBy: [{ name: "asc" }, { id: "asc" }],
    select: {
      id: true,
      name: true,
      tier: true,
      overallScore: true,
      lastAssessedAt: true,
      createdAt: true,
      assessments: {
        where: { status: { notIn: ["DRAFT", "SENT", "IN_PROGRESS"] } },
        select: {
          id: true,
          title: true,
          createdAt: true,
          submittedAt: true,
          completedAt: true,
          score: true,
        },
      },
      _count: {
        select: {
          assessments: {
            where: {
              status: { in: ["SENT", "IN_PROGRESS"] },
              dueDate: { lt: todayStart },
            },
          },
        },
      },
    },
  });

  for (const vendor of allVendors) {
    vendor.assessments.sort(compareAssessmentsByLatest);
  }

  const findingTrendCutoff = subtractUtcMonthsClamped(now, 6);
  const [openFindings, priorOpenFindings, statusGroups, overdueCount] =
    await Promise.all([
      prisma.finding.count({ where: { status: "OPEN" } }),
      prisma.finding.count({
        where: {
          createdAt: { lte: findingTrendCutoff },
          OR: [
            { resolvedAt: { gt: findingTrendCutoff } },
            { resolvedAt: null, status: "OPEN" },
          ],
        },
      }),
      prisma.assessment.groupBy({ by: ["status"], _count: { _all: true } }),
      prisma.assessment.count({
        where: {
          status: { in: ["SENT", "IN_PROGRESS"] },
          dueDate: { lt: todayStart },
        },
      }),
    ]);

  const assessmentStatusCounts: Record<string, number> = {
    DRAFT: 0,
    SENT: 0,
    IN_PROGRESS: 0,
    SUBMITTED: 0,
    UNDER_REVIEW: 0,
    COMPLETED: 0,
    OVERDUE: overdueCount,
  };
  for (const group of statusGroups) {
    assessmentStatusCounts[group.status] = group._count._all;
  }

  const { green: greenThreshold, amber: amberThreshold } = (
    await getScoringSettings()
  ).ragThresholds;
  const ragThresholds = { green: greenThreshold, amber: amberThreshold };

  const reassessmentHorizon = new Date(
    now.getTime() + 60 * 24 * 60 * 60 * 1000,
  );
  const failedEmailsPromise = includeFailedEmails
    ? prisma.notificationLog.findMany({
        where: failedEmailAttentionWhere(now),
        select: {
          id: true,
          sentTo: true,
          subject: true,
          status: true,
          sentAt: true,
        },
        orderBy: [{ sentAt: "desc" }, { id: "desc" }],
      })
    : Promise.resolve(
        [] as {
          id: string;
          sentTo: string;
          subject: string;
          status: string;
          sentAt: Date;
        }[],
      );
  const [
    reassessmentCount,
    unreviewedAssessments,
    clarificationAssessments,
    failedEmails,
  ] = await Promise.all([
    prisma.assessment.count({
      where: {
        status: { not: "DRAFT" },
        recurrence: { not: "NONE" },
        nextRunAt: { not: null, lte: reassessmentHorizon },
      },
    }),
    prisma.assessment.findMany({
      where: { status: "SUBMITTED" },
      select: {
        id: true,
        title: true,
        vendorId: true,
        submittedAt: true,
        createdAt: true,
        vendor: { select: { name: true } },
      },
      orderBy: [{ submittedAt: "asc" }, { createdAt: "asc" }, { id: "asc" }],
    }),
    prisma.assessment.findMany({
      where: {
        status: "IN_PROGRESS",
        responses: {
          some: { review: { decision: { not: "APPROVED" } } },
        },
      },
      select: {
        id: true,
        title: true,
        vendorId: true,
        vendor: { select: { name: true } },
      },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    }),
    failedEmailsPromise,
  ]);

  const attentionBreakdown = {
    unreviewed: unreviewedAssessments.length,
    overdueAssessments: overdueCount,
    belowThreshold: allVendors.filter(
      (vendor) =>
        vendor.overallScore !== null && vendor.overallScore < amberThreshold,
    ).length,
    reassessments: reassessmentCount,
    clarifications: clarificationAssessments.length,
    failedEmails: failedEmails.length,
  };
  const needsAttentionSummary = summarizeAttention(attentionBreakdown);
  const needsAttention = needsAttentionSummary.totalItems;

  const riskByTier = computeRiskByTier(
    allVendors.map((vendor) => ({
      tier: vendor.tier,
      overallScore: vendor.overallScore,
    })),
    ragThresholds,
  );

  const { distribution, totalScore, scoredCount } = computeScoreDistribution(
    allVendors,
    ragThresholds,
  );

  const completedSamples: CompletedScoreSample[] = [];
  for (const vendor of allVendors) {
    for (const assessment of vendor.assessments) {
      if (assessment.score === null) {
        continue;
      }
      const completedAt = new Date(assessmentTimestamp(assessment));
      if (completedAt.getTime() > now.getTime()) {
        continue;
      }
      completedSamples.push({
        assessmentId: assessment.id,
        vendorId: vendor.id,
        score: assessment.score,
        completedAt,
      });
    }
  }
  const monthlyScoreTrend = computeLatestCompletedScoreTrend(
    completedSamples,
    lastTwelveUtcMonthStarts(now),
  );
  const portfolioScoreTrend: number[] = [];
  for (const point of monthlyScoreTrend) {
    if (point.averageScore !== null) {
      portfolioScoreTrend.push(point.averageScore);
    }
  }
  if (portfolioScoreTrend.length === 0 && allVendors.length > 0) {
    const fallbackAverage = scoredCount > 0 ? totalScore / scoredCount : null;
    const currentAverage =
      fallbackAverage !== null ? Math.round(fallbackAverage * 100) : 0;
    portfolioScoreTrend.push(currentAverage);
  }

  const vendorTrend = computeVendorTrend(allVendors, now);
  const findingTrend = computeTrendDirection(openFindings, priorOpenFindings);

  const recentMonths = portfolioScoreTrend.slice(-4);
  const scoreTrend: "up" | "down" | "stable" =
    recentMonths.length >= 2
      ? recentMonths[recentMonths.length - 1]! >
        recentMonths[recentMonths.length - 2]!
        ? "up"
        : recentMonths[recentMonths.length - 1]! <
            recentMonths[recentMonths.length - 2]!
          ? "down"
          : "stable"
      : "stable";

  const assessmentCountGroups = await prisma.assessment.groupBy({
    by: ["vendorId"],
    _count: { _all: true },
  });
  const assessmentCountByVendor = new Map(
    assessmentCountGroups.map((group) => [group.vendorId, group._count._all]),
  );

  const portfolio = allVendors.map((vendor) => {
    const latestAssessment = vendor.assessments[0];
    return {
      id: vendor.id,
      name: vendor.name,
      tier: vendor.tier,
      overallScore: vendor.overallScore,
      overdueCount: vendor._count.assessments,
      assessmentCount: assessmentCountByVendor.get(vendor.id) ?? 0,
      latestAssessmentTitle: latestAssessment?.title ?? null,
      latestAssessmentDate: latestAssessment
        ? new Date(assessmentTimestamp(latestAssessment))
        : null,
      lastAssessedAt: vendor.lastAssessedAt,
    };
  });

  const vendorIdsWithOverdue = portfolio
    .filter((vendor) => vendor.overdueCount > 0)
    .map((vendor) => vendor.id);

  const overdueAssessments =
    vendorIdsWithOverdue.length > 0
      ? await prisma.assessment.findMany({
          where: {
            vendorId: { in: vendorIdsWithOverdue },
            status: { in: ["SENT", "IN_PROGRESS"] },
            dueDate: { lt: todayStart },
          },
          select: { id: true, vendorId: true, dueDate: true },
          orderBy: [{ dueDate: "asc" }, { id: "asc" }],
        })
      : [];

  const mostOverdueByVendor = new Map<
    string,
    { assessmentId: string; dueDate: Date }
  >();
  for (const assessment of overdueAssessments) {
    if (!assessment.dueDate) continue;
    if (!mostOverdueByVendor.has(assessment.vendorId)) {
      mostOverdueByVendor.set(assessment.vendorId, {
        assessmentId: assessment.id,
        dueDate: assessment.dueDate,
      });
    }
  }

  const averageScore = scoredCount > 0 ? totalScore / scoredCount : null;

  const topDeficient = await computeTopDeficientControls(allVendors);

  const vendorsByTier: Record<string, number> = {
    CRITICAL: 0,
    HIGH: 0,
    MEDIUM: 0,
    LOW: 0,
    Unspecified: 0,
  };
  for (const vendor of allVendors) {
    const tier =
      vendor.tier && vendor.tier in vendorsByTier ? vendor.tier : "Unspecified";
    vendorsByTier[tier] += 1;
  }

  return {
    vendors: portfolio,
    vendorCount: allVendors.length,
    averageScore,
    openFindings,
    needsAttention,
    attentionBreakdown,
    scoreDistribution: distribution,
    topDeficientControls: topDeficient,
    riskByTier,
    assessmentStatusCounts,
    vendorsByTier,
    portfolioScoreTrend,
    vendorTrend,
    findingTrend,
    scoreTrend,
    attentionGroups: {
      overdue: portfolio
        .filter((vendor) => vendor.overdueCount > 0)
        .map((vendor) => {
          const mostOverdue = mostOverdueByVendor.get(vendor.id);
          return {
            vendorId: vendor.id,
            vendorName: vendor.name,
            overdueCount: vendor.overdueCount,
            mostOverdueAssessmentId: mostOverdue?.assessmentId ?? null,
            mostOverdueDate: mostOverdue?.dueDate ?? null,
          };
        }),
      belowThreshold: portfolio
        .filter(
          (vendor) =>
            vendor.overallScore !== null &&
            vendor.overallScore < amberThreshold,
        )
        .map((vendor) => ({
          vendorId: vendor.id,
          vendorName: vendor.name,
          score: vendor.overallScore,
        })),
      unreviewed: includeAssessmentAttentionLists
        ? unreviewedAssessments.map((assessment) => ({
            id: assessment.id,
            title: assessment.title,
            vendorId: assessment.vendorId,
            vendorName: assessment.vendor.name,
            submittedAt: assessment.submittedAt,
          }))
        : [],
      clarifications: includeAssessmentAttentionLists
        ? clarificationAssessments.map((assessment) => ({
            id: assessment.id,
            title: assessment.title,
            vendorId: assessment.vendorId,
            vendorName: assessment.vendor.name,
          }))
        : [],
      failedEmails: failedEmails.map((email) => ({
        id: email.id,
        sentTo: email.sentTo,
        subject: email.subject,
        status: email.status,
        sentAt: email.sentAt,
      })),
      amberThreshold,
    },
  };
}

function computeTrendDirection(
  current: number,
  previous: number,
): "up" | "down" | "stable" {
  if (current > previous) return "up";
  if (current < previous) return "down";
  return "stable";
}

function computeVendorTrend(
  vendors: Array<{ createdAt: Date }>,
  now: Date,
): "up" | "down" | "stable" {
  const currentWindowStart = subtractUtcMonthsClamped(now, 6);
  const previousWindowStart = subtractUtcMonthsClamped(now, 12);
  let currentCount = 0;
  let previousCount = 0;
  for (const vendor of vendors) {
    if (vendor.createdAt.getTime() > now.getTime()) {
      continue;
    }
    if (vendor.createdAt.getTime() > currentWindowStart.getTime()) {
      currentCount++;
    } else if (vendor.createdAt.getTime() > previousWindowStart.getTime()) {
      previousCount++;
    }
  }
  return computeTrendDirection(currentCount, previousCount);
}
