import {
  Prisma,
  type FindingStatus,
  type RiskWeight,
} from "../../prisma/generated/prisma/client";

import { prisma } from "@/lib/prisma";
import {
  clampPageToTotal,
  normalisePage,
  normalisePageSize,
} from "@/lib/pagination";
import {
  FINDING_SORTS,
  FINDING_STATUSES,
  type FindingSort,
} from "@/lib/schemas/assessment";
import { RISK_WEIGHTS } from "@/lib/schemas/template";
import { formatResponseValue } from "@/lib/utils";

export function getFinding(id: string) {
  return prisma.finding.findUnique({ where: { id } });
}

// RiskWeight (CRITICAL→LOW) and FindingStatus (OPEN→RISK_ACCEPTED) are declared
// in priority order, and Postgres sorts enums by declaration order, so these
// sorts map directly onto Prisma `orderBy` for DB-level pagination.
function buildFindingOrderBy(
  sort: FindingSort,
): Prisma.FindingOrderByWithRelationInput[] {
  if (sort === "newest") {
    return [{ createdAt: "desc" }, { id: "asc" }];
  }
  if (sort === "severity") {
    return [{ severity: "asc" }, { createdAt: "desc" }, { id: "asc" }];
  }
  // priority: open first, then severity, then newest.
  return [
    { status: "asc" },
    { severity: "asc" },
    { createdAt: "desc" },
    { id: "asc" },
  ];
}

export type RegisterFinding = {
  id: string;
  title: string;
  description: string;
  severity: RiskWeight;
  status: FindingStatus;
  controlCodes: string[];
  resolutionNote: string | null;
  resolvedByName: string | null;
  createdAt: Date;
  resolvedAt: Date | null;
  assessmentId: string;
  assessmentTitle: string;
  vendorId: string;
  vendorName: string;
  expectedAnswer: string | null;
  openDays: number;
};

const FINDINGS_PAGE_SIZE = 20;

export type FindingFilters = {
  status?: string;
  severity?: string;
  vendorId?: string;
  sort?: FindingSort;
  page?: number;
  pageSize?: number;
};

function buildFindingWhere(filters: FindingFilters): Prisma.FindingWhereInput {
  const where: Prisma.FindingWhereInput = {};
  if (
    filters.status &&
    (FINDING_STATUSES as readonly string[]).includes(filters.status)
  ) {
    where.status = filters.status as FindingStatus;
  }
  if (
    filters.severity &&
    (RISK_WEIGHTS as readonly string[]).includes(filters.severity)
  ) {
    where.severity = filters.severity as RiskWeight;
  }
  if (filters.vendorId) {
    where.assessment = { vendorId: filters.vendorId };
  }
  return where;
}

const FINDING_REPORT_SELECT = {
  id: true,
  title: true,
  description: true,
  severity: true,
  status: true,
  controlCodes: true,
  resolutionNote: true,
  createdAt: true,
  resolvedAt: true,
  resolvedBy: { select: { name: true } },
  assessmentId: true,
  assessment: {
    select: {
      title: true,
      vendorId: true,
      vendor: { select: { name: true } },
    },
  },
  response: {
    select: {
      assessmentQuestion: {
        select: { expectedAnswer: true },
      },
    },
  },
} satisfies Prisma.FindingSelect;

type FindingReportRow = Prisma.FindingGetPayload<{
  select: typeof FINDING_REPORT_SELECT;
}>;

function formatFindingExpectedAnswer(
  value: Prisma.JsonValue | null | undefined,
): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  const formatted = formatResponseValue(value).trim();
  return formatted.length > 0 && formatted !== "—" ? formatted : null;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function toRegisterFinding(row: FindingReportRow): RegisterFinding {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    severity: row.severity,
    status: row.status,
    controlCodes: row.controlCodes,
    resolutionNote: row.resolutionNote,
    resolvedByName: row.resolvedBy?.name ?? null,
    createdAt: row.createdAt,
    resolvedAt: row.resolvedAt,
    assessmentId: row.assessmentId,
    assessmentTitle: row.assessment.title,
    vendorId: row.assessment.vendorId,
    vendorName: row.assessment.vendor.name,
    expectedAnswer: formatFindingExpectedAnswer(
      row.response?.assessmentQuestion.expectedAnswer,
    ),
    openDays: Math.max(
      0,
      Math.floor((Date.now() - row.createdAt.getTime()) / DAY_MS),
    ),
  };
}

export async function listAllFindingsForReport(
  filters: FindingFilters = {},
): Promise<RegisterFinding[]> {
  const rows = await prisma.finding.findMany({
    where: buildFindingWhere(filters),
    orderBy: buildFindingOrderBy(
      filters.sort &&
        (FINDING_SORTS as readonly string[]).includes(filters.sort)
        ? filters.sort
        : "priority",
    ),
    select: FINDING_REPORT_SELECT,
  });
  return rows.map(toRegisterFinding);
}

export async function listFindings(filters: FindingFilters = {}): Promise<{
  findings: RegisterFinding[];
  totalCount: number;
  page: number;
  pageSize: number;
}> {
  const where = buildFindingWhere(filters);

  const sort =
    filters.sort && (FINDING_SORTS as readonly string[]).includes(filters.sort)
      ? filters.sort
      : "priority";
  const page = normalisePage(filters.page);
  const pageSize = normalisePageSize(filters.pageSize, FINDINGS_PAGE_SIZE, 100);
  const findPage = (pageNumber: number) =>
    prisma.finding.findMany({
      where,
      orderBy: buildFindingOrderBy(sort),
      take: pageSize,
      skip: (pageNumber - 1) * pageSize,
      select: FINDING_REPORT_SELECT,
    });
  const [initialRows, totalCount] = await Promise.all([
    findPage(page),
    prisma.finding.count({ where }),
  ]);
  let rows = initialRows;
  let currentPage = page;

  if (rows.length === 0 && totalCount > 0) {
    currentPage = clampPageToTotal(page, pageSize, totalCount);
    rows = await findPage(currentPage);
  }

  const findings: RegisterFinding[] = rows.map(toRegisterFinding);

  return {
    findings,
    totalCount,
    page: currentPage,
    pageSize,
  };
}

export type FindingSummary = {
  open: number;
  remediated: number;
  riskAccepted: number;
  openBySeverity: Record<RiskWeight, number>;
};

export async function getFindingSummary(): Promise<FindingSummary> {
  const [statusCounts, openSeverity] = await Promise.all([
    prisma.finding.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.finding.groupBy({
      by: ["severity"],
      where: { status: "OPEN" },
      _count: { _all: true },
    }),
  ]);

  const byStatus = new Map(
    statusCounts.map((row) => [row.status, row._count._all]),
  );
  const openBySeverity: Record<RiskWeight, number> = {
    CRITICAL: 0,
    HIGH: 0,
    MEDIUM: 0,
    LOW: 0,
  };
  for (const row of openSeverity) {
    openBySeverity[row.severity] = row._count._all;
  }

  return {
    open: byStatus.get("OPEN") ?? 0,
    remediated: byStatus.get("REMEDIATED") ?? 0,
    riskAccepted: byStatus.get("RISK_ACCEPTED") ?? 0,
    openBySeverity,
  };
}

export type VendorOpenFindingPreview = {
  id: string;
  title: string;
  severity: RiskWeight;
  status: FindingStatus;
  controlCodes: string[];
  assessmentId: string;
  assessmentTitle: string;
  createdAt: Date;
};

export async function getVendorOpenFindingsPreview(
  vendorId: string,
  limit = 3,
): Promise<{
  openCount: number;
  openBySeverity: Record<RiskWeight, number>;
  findings: VendorOpenFindingPreview[];
}> {
  const where: Prisma.FindingWhereInput = {
    status: "OPEN",
    assessment: { vendorId },
  };
  const [severityGroups, rows] = await Promise.all([
    prisma.finding.groupBy({
      by: ["severity"],
      where,
      _count: { _all: true },
    }),
    prisma.finding.findMany({
      where,
      orderBy: buildFindingOrderBy("priority"),
      take: limit,
      select: {
        id: true,
        title: true,
        severity: true,
        status: true,
        controlCodes: true,
        createdAt: true,
        assessmentId: true,
        assessment: { select: { title: true } },
      },
    }),
  ]);

  const openBySeverity: Record<RiskWeight, number> = {
    CRITICAL: 0,
    HIGH: 0,
    MEDIUM: 0,
    LOW: 0,
  };
  let openCount = 0;
  for (const group of severityGroups) {
    openBySeverity[group.severity] = group._count._all;
    openCount += group._count._all;
  }

  return {
    openCount,
    openBySeverity,
    findings: rows.map((row) => ({
      id: row.id,
      title: row.title,
      severity: row.severity,
      status: row.status,
      controlCodes: row.controlCodes,
      assessmentId: row.assessmentId,
      assessmentTitle: row.assessment.title,
      createdAt: row.createdAt,
    })),
  };
}

export type VendorFinding = {
  id: string;
  title: string;
  severity: RiskWeight;
  status: FindingStatus;
  assessmentId: string;
  assessmentTitle: string;
  createdAt: Date;
  resolvedAt: Date | null;
};

export async function listVendorFindings(
  vendorId: string,
): Promise<VendorFinding[]> {
  const rows = await prisma.finding.findMany({
    where: { assessment: { vendorId } },
    orderBy: buildFindingOrderBy("priority"),
    select: {
      id: true,
      title: true,
      severity: true,
      status: true,
      createdAt: true,
      resolvedAt: true,
      assessmentId: true,
      assessment: { select: { title: true } },
    },
  });

  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    severity: row.severity,
    status: row.status,
    assessmentId: row.assessmentId,
    assessmentTitle: row.assessment.title,
    createdAt: row.createdAt,
    resolvedAt: row.resolvedAt,
  }));
}

export class FindingStatusConflictError extends Error {
  constructor() {
    super("Finding status changed concurrently");
    this.name = "FindingStatusConflictError";
  }
}

export type FindingStatusUpdateOutcome = {
  finding: Awaited<ReturnType<typeof prisma.finding.update>>;
  previousStatus: FindingStatus;
  previousResolutionNote: string | null;
  statusChanged: boolean;
  transitionedToResolved: boolean;
};

type ExistingFindingStatus = {
  status: FindingStatus;
  resolutionNote: string | null;
};

async function updateFindingStatusInTransaction(
  tx: Prisma.TransactionClient,
  params: {
    findingId: string;
    status: FindingStatus;
    resolutionNote?: string;
    resolvedById: string | null;
    expectedStatus?: FindingStatus;
  },
  existingOverride?: ExistingFindingStatus,
): Promise<FindingStatusUpdateOutcome | null> {
  const existing =
    existingOverride ??
    (await tx.finding.findUnique({
      where: { id: params.findingId },
      select: { status: true, resolutionNote: true },
    }));
  if (!existing) {
    return null;
  }
  if (params.expectedStatus && existing.status !== params.expectedStatus) {
    throw new FindingStatusConflictError();
  }

  const update: Prisma.FindingUncheckedUpdateInput = {
    status: params.status,
  };
  if (params.resolutionNote !== undefined) {
    update.resolutionNote = params.resolutionNote.trim() || null;
  }

  if (existing.status === "OPEN" && params.status !== "OPEN") {
    update.resolvedAt = new Date();
    update.resolvedById = params.resolvedById;
  } else if (existing.status !== "OPEN" && params.status === "OPEN") {
    update.resolvedAt = null;
    update.resolvedById = null;
  }

  const updated = await tx.finding.updateMany({
    where: { id: params.findingId, status: existing.status },
    data: update,
  });
  if (updated.count === 0) {
    const stillExists = await tx.finding.findUnique({
      where: { id: params.findingId },
      select: { id: true },
    });
    if (!stillExists) {
      return null;
    }
    throw new FindingStatusConflictError();
  }
  const finding = await tx.finding.findUniqueOrThrow({
    where: { id: params.findingId },
  });
  return {
    finding,
    previousStatus: existing.status,
    previousResolutionNote: existing.resolutionNote,
    statusChanged: existing.status !== params.status,
    transitionedToResolved:
      existing.status === "OPEN" && params.status !== "OPEN",
  };
}

export async function updateFindingStatusWithOutcome(params: {
  findingId: string;
  status: FindingStatus;
  resolutionNote?: string;
  resolvedById: string | null;
  expectedStatus?: FindingStatus;
}): Promise<FindingStatusUpdateOutcome | null> {
  const maxAttempts = params.expectedStatus ? 1 : 3;
  let lastConflict: FindingStatusConflictError | null = null;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      const outcome = await prisma.$transaction(async (tx) => {
        return updateFindingStatusInTransaction(tx, params);
      });
      if (!outcome) {
        return null;
      }
      return outcome;
    } catch (error: unknown) {
      if (!(error instanceof FindingStatusConflictError)) {
        throw error;
      }
      lastConflict = error;
    }
  }
  throw lastConflict ?? new FindingStatusConflictError();
}

export function updateFindingStatus(params: {
  findingId: string;
  status: FindingStatus;
  resolutionNote?: string;
  resolvedById: string | null;
}) {
  return updateFindingStatusWithOutcome(params).then(
    (outcome) => outcome?.finding ?? null,
  );
}

export async function updateFindingStatuses(
  updates: {
    findingId: string;
    status: FindingStatus;
    resolutionNote?: string;
    resolvedById: string | null;
  }[],
): Promise<FindingStatusUpdateOutcome[]> {
  if (updates.length === 0) {
    return [];
  }
  let lastConflict: FindingStatusConflictError | null = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await prisma.$transaction(
        async (tx) => {
          const existingRows = await tx.finding.findMany({
            where: { id: { in: updates.map((update) => update.findingId) } },
            select: { id: true, status: true, resolutionNote: true },
          });
          const existingById = new Map(
            existingRows.map((row) => [
              row.id,
              { status: row.status, resolutionNote: row.resolutionNote },
            ]),
          );
          const resolvedAtNow = new Date();
          const groups = new Map<
            string,
            {
              ids: string[];
              existingStatus: FindingStatus;
              data: Prisma.FindingUncheckedUpdateInput;
            }
          >();
          for (const params of updates) {
            const existing = existingById.get(params.findingId);
            if (!existing) {
              continue;
            }
            const data: Prisma.FindingUncheckedUpdateInput = {
              status: params.status,
            };
            if (params.resolutionNote !== undefined) {
              data.resolutionNote = params.resolutionNote.trim() || null;
            }
            if (existing.status === "OPEN" && params.status !== "OPEN") {
              data.resolvedAt = resolvedAtNow;
              data.resolvedById = params.resolvedById;
            } else if (existing.status !== "OPEN" && params.status === "OPEN") {
              data.resolvedAt = null;
              data.resolvedById = null;
            }
            const groupKey = JSON.stringify([
              existing.status,
              data.status,
              "resolutionNote" in data ? data.resolutionNote : "__omit__",
              "resolvedAt" in data
                ? data.resolvedAt === null
                  ? "__null__"
                  : "__now__"
                : "__omit__",
              "resolvedById" in data
                ? (data.resolvedById ?? "__null__")
                : "__omit__",
            ]);
            const group = groups.get(groupKey) ?? {
              ids: [],
              existingStatus: existing.status,
              data,
            };
            group.ids.push(params.findingId);
            groups.set(groupKey, group);
          }

          const updatedIds: string[] = [];
          for (const group of groups.values()) {
            const updated = await tx.finding.updateMany({
              where: {
                id: { in: group.ids },
                status: group.existingStatus,
              },
              data: group.data,
            });
            if (updated.count !== group.ids.length) {
              throw new FindingStatusConflictError();
            }
            updatedIds.push(...group.ids);
          }
          const updatedRows =
            updatedIds.length > 0
              ? await tx.finding.findMany({
                  where: { id: { in: updatedIds } },
                })
              : [];
          const updatedById = new Map(
            updatedRows.map((finding) => [finding.id, finding]),
          );

          const outcomes: FindingStatusUpdateOutcome[] = [];
          for (const params of updates) {
            const existing = existingById.get(params.findingId);
            const finding = updatedById.get(params.findingId);
            if (!existing || !finding) {
              continue;
            }
            outcomes.push({
              finding,
              previousStatus: existing.status,
              previousResolutionNote: existing.resolutionNote,
              statusChanged: existing.status !== params.status,
              transitionedToResolved:
                existing.status === "OPEN" && params.status !== "OPEN",
            });
          }
          return outcomes;
        },
        { timeout: 15_000 },
      );
    } catch (error: unknown) {
      if (!(error instanceof FindingStatusConflictError)) {
        throw error;
      }
      lastConflict = error;
    }
  }
  throw lastConflict ?? new FindingStatusConflictError();
}

export type VendorFindingsSummary = {
  openCount: number;
  severityDots: string[];
};

export async function getOpenFindingsSummaryByVendor(
  vendorIds: string[],
): Promise<Record<string, VendorFindingsSummary>> {
  const summary: Record<string, VendorFindingsSummary> = {};
  for (const vendorId of vendorIds) {
    summary[vendorId] = { openCount: 0, severityDots: [] };
  }

  if (vendorIds.length === 0) return summary;

  const recentFindings = await prisma.finding.findMany({
    where: {
      status: "OPEN",
      assessment: { vendorId: { in: vendorIds } },
    },
    select: {
      severity: true,
      assessment: { select: { vendorId: true } },
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });

  for (const finding of recentFindings) {
    const vendorId = finding.assessment.vendorId;
    const vendorSummary = summary[vendorId];
    if (vendorSummary) {
      vendorSummary.openCount++;
      if (vendorSummary.severityDots.length < 3) {
        vendorSummary.severityDots.push(finding.severity);
      }
    }
  }

  return summary;
}
