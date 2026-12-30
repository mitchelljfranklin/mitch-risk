import {
  type ContractValue,
  type DataSensitivity,
  type GeographicRisk,
  type Prisma,
  type VendorTier,
} from "../../prisma/generated/prisma/client";

import { prisma } from "@/lib/prisma";
import { assessmentTimestamp } from "@/lib/latest-assessment";
import {
  addUtcMonths,
  startOfUtcQuarter,
  type CompletedScoreSample,
} from "@/lib/dashboard-overview";
import {
  clampPageToTotal,
  normalisePage,
  normalisePageSize,
} from "@/lib/pagination";
import { storage } from "@/lib/storage";
import { type VendorInput, type VendorSort } from "@/lib/schemas/vendor";
import { buildVendorListStats, type VendorListStats } from "@/lib/vendor-stats";

const DEFAULT_PAGE_SIZE = 25;

function vendorOrderBy(
  sort: VendorSort | undefined,
): Prisma.VendorOrderByWithRelationInput[] {
  const primary: Prisma.VendorOrderByWithRelationInput = (() => {
    switch (sort) {
      case "name-desc":
        return { name: "desc" };
      case "score-asc":
        return { overallScore: { sort: "asc", nulls: "last" } };
      case "score-desc":
        return { overallScore: { sort: "desc", nulls: "last" } };
      case "tier":
        return { tier: { sort: "asc", nulls: "last" } };
      case "tier-desc":
        return { tier: { sort: "desc", nulls: "last" } };
      case "last-assessed":
        return { lastAssessedAt: { sort: "desc", nulls: "last" } };
      case "assessments":
        return { assessments: { _count: "desc" } };
      default:
        return { name: "asc" };
    }
  })();
  return [primary, { id: "asc" }];
}

export type VendorListFilters = {
  query?: string;
  tier?: string;
  tag?: string;
  externalId?: string;
  sort?: VendorSort;
  page?: number;
  pageSize?: number;
};

export async function listVendors(filters?: VendorListFilters) {
  const where: Prisma.VendorWhereInput = {};

  if (filters?.query) {
    const term = filters.query;
    where.OR = [
      { name: { contains: term, mode: "insensitive" } },
      { contactEmail: { contains: term, mode: "insensitive" } },
      { externalId: { contains: term, mode: "insensitive" } },
      { tags: { hasSome: [term] } },
    ];
  }

  if (filters?.tier) {
    where.tier = filters.tier as VendorTier;
  }

  if (filters?.tag) {
    where.tags = { has: filters.tag };
  }

  if (filters?.externalId) {
    where.externalId = filters.externalId;
  }

  let page = normalisePage(filters?.page);
  const pageSize = normalisePageSize(
    filters?.pageSize,
    DEFAULT_PAGE_SIZE,
    1000,
  );
  const findPage = (pageNumber: number) =>
    prisma.vendor.findMany({
      where,
      orderBy: vendorOrderBy(filters?.sort),
      take: pageSize,
      skip: (pageNumber - 1) * pageSize,
      include: {
        _count: { select: { assessments: true } },
        owner: { select: { email: true } },
      },
    });

  const [initialVendors, totalCount] = await Promise.all([
    findPage(page),
    prisma.vendor.count({ where }),
  ]);
  let vendors = initialVendors;

  if (vendors.length === 0 && totalCount > 0) {
    page = clampPageToTotal(page, pageSize, totalCount);
    vendors = await findPage(page);
  }

  return { vendors, totalCount, page, pageSize };
}

export async function getVendorListStats(
  now: Date = new Date(),
): Promise<VendorListStats> {
  const currentQuarterStart = startOfUtcQuarter(now);
  const nextQuarterStart = addUtcMonths(currentQuarterStart, 3);
  const [
    totalVendors,
    assessedVendors,
    vendorsAddedThisQuarter,
    completedAssessments,
  ] = await Promise.all([
    prisma.vendor.count(),
    prisma.vendor.count({ where: { lastAssessedAt: { not: null } } }),
    prisma.vendor.count({
      where: {
        createdAt: { gte: currentQuarterStart, lt: nextQuarterStart },
      },
    }),
    prisma.assessment.findMany({
      where: {
        status: { in: ["SUBMITTED", "UNDER_REVIEW", "COMPLETED"] },
        score: { not: null },
      },
      select: {
        id: true,
        vendorId: true,
        score: true,
        submittedAt: true,
        completedAt: true,
        createdAt: true,
      },
    }),
  ]);

  const completedSamples: CompletedScoreSample[] = [];
  for (const assessment of completedAssessments) {
    if (assessment.score === null) continue;
    completedSamples.push({
      assessmentId: assessment.id,
      vendorId: assessment.vendorId,
      score: assessment.score,
      completedAt: new Date(assessmentTimestamp(assessment)),
    });
  }

  return buildVendorListStats({
    totalVendors,
    assessedVendors,
    vendorsAddedThisQuarter,
    completedSamples,
    now,
  });
}

export function listVendorOptions() {
  return prisma.vendor.findMany({
    orderBy: [{ name: "asc" }, { id: "asc" }],
    select: { id: true, name: true },
  });
}

export function getVendorContactDetails(id: string) {
  return prisma.vendor.findUnique({
    where: { id },
    select: { name: true, contactEmail: true },
  });
}

export function listVendorAttachments(vendorId: string) {
  return prisma.attachment.findMany({
    where: { entityType: "Vendor", entityId: vendorId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
}

export function findExistingVendorMatches(
  ids: string[],
  externalIds: string[],
) {
  return Promise.all([
    ids.length > 0
      ? prisma.vendor.findMany({
          where: { id: { in: ids } },
          select: { id: true },
        })
      : Promise.resolve([] as { id: string }[]),
    externalIds.length > 0
      ? prisma.vendor.findMany({
          where: { externalId: { in: externalIds } },
          select: { id: true, externalId: true },
        })
      : Promise.resolve([] as { id: string; externalId: string | null }[]),
  ]);
}

export async function createVendorAttachmentWithLock(params: {
  vendorId: string;
  fileName: string;
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
  displayName?: string;
  notes?: string;
}): Promise<void> {
  await prisma.$transaction(async (tx) => {
    if (!(await lockVendorRow(tx, params.vendorId))) {
      throw new Error("Vendor not found");
    }
    await tx.attachment.create({
      data: {
        entityType: "Vendor",
        entityId: params.vendorId,
        fileName: params.fileName,
        storageKey: params.storageKey,
        mimeType: params.mimeType,
        sizeBytes: params.sizeBytes,
        ...(params.displayName !== undefined
          ? { displayName: params.displayName }
          : {}),
        ...(params.notes !== undefined ? { notes: params.notes } : {}),
      },
    });
  });
}

export function listAllVendorsBasic() {
  return prisma.vendor.findMany({
    orderBy: [{ name: "asc" }, { id: "asc" }],
    select: { id: true, name: true, contactEmail: true, tier: true },
  });
}

export function listVendorDirectory() {
  return prisma.vendor.findMany({
    orderBy: [{ name: "asc" }, { id: "asc" }],
    select: { id: true, name: true, tier: true },
  });
}

export function exportAllVendors() {
  return prisma.vendor.findMany({
    orderBy: [{ name: "asc" }, { id: "asc" }],
    select: {
      id: true,
      name: true,
      externalId: true,
      contactName: true,
      contactEmail: true,
      tier: true,
      website: true,
      notes: true,
      serviceDescription: true,
      dataSensitivity: true,
      contractRenewalDate: true,
      contractValue: true,
      geographicRisk: true,
      tags: true,
      owner: { select: { email: true } },
    },
  });
}

export function getVendor(id: string) {
  return prisma.vendor.findUnique({
    where: { id },
    include: {
      owner: { select: { id: true, name: true } },
      assessments: {
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        include: { template: { select: { name: true, version: true } } },
      },
    },
  });
}

export async function getVendorForPage(
  id: string,
  includeAssessmentData: boolean,
) {
  if (includeAssessmentData) {
    return getVendor(id);
  }
  const vendor = await prisma.vendor.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      contactName: true,
      contactEmail: true,
      tier: true,
      website: true,
      serviceDescription: true,
      externalId: true,
      dataSensitivity: true,
      contractRenewalDate: true,
      contractValue: true,
      geographicRisk: true,
      tags: true,
      owner: { select: { id: true, name: true } },
    },
  });
  if (!vendor) {
    return null;
  }
  type FullVendor = NonNullable<Awaited<ReturnType<typeof getVendor>>>;
  return {
    ...vendor,
    overallScore: null,
    lastAssessedAt: null,
    assessments: [] as FullVendor["assessments"],
  };
}

export function countAssessmentsForVendor(id: string): Promise<number> {
  return prisma.assessment.count({ where: { vendorId: id } });
}

export function countAllVendors(): Promise<number> {
  return prisma.vendor.count();
}

export function getVendorReportBase(id: string) {
  return prisma.vendor.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      externalId: true,
      contactName: true,
      contactEmail: true,
      tier: true,
      overallScore: true,
      lastAssessedAt: true,
      website: true,
      notes: true,
      serviceDescription: true,
      dataSensitivity: true,
      contractRenewalDate: true,
      contractValue: true,
      geographicRisk: true,
      tags: true,
      owner: { select: { id: true, name: true } },
      _count: { select: { assessments: true } },
    },
  });
}

export function getVendorReportAssessments(id: string) {
  return prisma.assessment.findMany({
    where: { vendorId: id },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: {
      id: true,
      title: true,
      status: true,
      score: true,
      submittedAt: true,
      dueDate: true,
      recurrence: true,
      nextRunAt: true,
      template: { select: { name: true, version: true } },
    },
  });
}

export function getVendorName(id: string) {
  return prisma.vendor.findUnique({
    where: { id },
    select: { name: true },
  });
}

export function getVendorAuditSnapshot(id: string) {
  return prisma.vendor.findUnique({
    where: { id },
    select: {
      name: true,
      externalId: true,
      contactName: true,
      contactEmail: true,
      tier: true,
      website: true,
      notes: true,
      serviceDescription: true,
      dataSensitivity: true,
      contractRenewalDate: true,
      contractValue: true,
      geographicRisk: true,
      ownerId: true,
      tags: true,
    },
  });
}

export function getVendorByExternalId(externalId: string) {
  return prisma.vendor.findUnique({
    where: { externalId },
    include: {
      owner: { select: { id: true, name: true } },
      assessments: {
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        include: { template: { select: { name: true, version: true } } },
      },
    },
  });
}

function toTier(value: VendorInput["tier"]): VendorTier | null {
  return value === "" ? null : value;
}

function toVendorData(input: VendorInput): Prisma.VendorUncheckedCreateInput {
  return {
    name: input.name,
    externalId: input.externalId?.trim() || null,
    contactName: input.contactName || null,
    contactEmail: input.contactEmail,
    tier: toTier(input.tier),
    website: input.website || null,
    notes: input.notes || null,
    serviceDescription: input.serviceDescription || null,
    dataSensitivity:
      input.dataSensitivity === "" || !input.dataSensitivity
        ? null
        : (input.dataSensitivity as DataSensitivity),
    contractRenewalDate: input.contractRenewalDate
      ? new Date(input.contractRenewalDate)
      : null,
    contractValue: input.contractValue
      ? (input.contractValue as ContractValue)
      : null,
    geographicRisk: input.geographicRisk
      ? (input.geographicRisk as GeographicRisk)
      : null,
    ownerId: input.ownerId || null,
    tags: input.tags ?? [],
  };
}

export function createVendor(input: VendorInput) {
  return prisma.vendor.create({ data: toVendorData(input) });
}

export function updateVendor(id: string, input: VendorInput) {
  return prisma.vendor.update({ where: { id }, data: toVendorData(input) });
}

export async function lockVendorRow(
  tx: Prisma.TransactionClient,
  vendorId: string,
): Promise<boolean> {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM "vendors" WHERE id = ${vendorId} FOR UPDATE
  `;
  return rows.length > 0;
}

export async function deleteVendor(id: string): Promise<void> {
  const storageKeys = await prisma.$transaction(async (tx) => {
    await lockVendorRow(tx, id);
    await tx.$queryRaw`
      SELECT id FROM "assessments" WHERE "vendorId" = ${id} ORDER BY id FOR UPDATE
    `;
    const keys: string[] = [];
    const evidence = await tx.evidence.findMany({
      where: { assessment: { vendorId: id } },
      select: { storageKey: true },
    });
    for (const item of evidence) {
      keys.push(item.storageKey);
    }

    const vendorAttachments = await tx.attachment.findMany({
      where: { entityType: "Vendor", entityId: id },
      select: { storageKey: true },
    });
    for (const attachment of vendorAttachments) {
      keys.push(attachment.storageKey);
    }
    await tx.attachment.deleteMany({
      where: { entityType: "Vendor", entityId: id },
    });

    const vendorCertifications = await tx.vendorCertification.findMany({
      where: { vendorId: id },
      select: { id: true },
    });
    const certificationIds = vendorCertifications.map(
      (certification) => certification.id,
    );
    if (certificationIds.length > 0) {
      const certificationAttachments = await tx.attachment.findMany({
        where: {
          entityType: "VendorCertification",
          entityId: { in: certificationIds },
        },
        select: { storageKey: true },
      });
      for (const attachment of certificationAttachments) {
        keys.push(attachment.storageKey);
      }
      await tx.attachment.deleteMany({
        where: {
          entityType: "VendorCertification",
          entityId: { in: certificationIds },
        },
      });
    }

    // Responsibility actions cascade with the vendor, but their polymorphic
    // attachments have no FK — without this bucket they would survive as
    // unreclaimable rows and files (the orphan sweep treats every attachment
    // row as referenced).
    const responsibilityActions =
      await tx.customerResponsibilityAction.findMany({
        where: { vendorId: id },
        select: { id: true },
      });
    const responsibilityActionIds = responsibilityActions.map(
      (action) => action.id,
    );
    if (responsibilityActionIds.length > 0) {
      const actionAttachments = await tx.attachment.findMany({
        where: {
          entityType: "CustomerResponsibilityAction",
          entityId: { in: responsibilityActionIds },
        },
        select: { storageKey: true },
      });
      for (const attachment of actionAttachments) {
        keys.push(attachment.storageKey);
      }
      await tx.attachment.deleteMany({
        where: {
          entityType: "CustomerResponsibilityAction",
          entityId: { in: responsibilityActionIds },
        },
      });
    }

    await tx.vendor.delete({ where: { id } });
    return keys;
  });

  for (const storageKey of storageKeys) {
    try {
      await storage.delete(storageKey);
    } catch {
      // Best-effort; orphan-sweep cron cleans any leftovers.
    }
  }
}

export function getVendorForExport(id: string) {
  return prisma.vendor.findUnique({
    where: { id },
    include: {
      owner: { select: { name: true } },
      certifications: {
        orderBy: [{ expiresDate: "asc" }, { id: "asc" }],
        select: {
          name: true,
          issuer: true,
          issuedDate: true,
          expiresDate: true,
          notes: true,
        },
      },
      assessments: {
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: {
          id: true,
          title: true,
          status: true,
          score: true,
          submittedAt: true,
          dueDate: true,
          recurrence: true,
          nextRunAt: true,
          template: { select: { name: true, version: true } },
        },
      },
      responsibilityActions: {
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: {
          controlCode: true,
          controlTitle: true,
          frameworkName: true,
          status: true,
          assignedTo: { select: { name: true } },
          notes: true,
          completedAt: true,
        },
      },
    },
  });
}

// Fixed default name for the internal self-assessment vendor record; it is
// intentionally not localized so the record keeps a stable name across locales.
export const INTERNAL_VENDOR_NAME = "My Organization";
export const INTERNAL_VENDOR_CONTACT_EMAIL = "internal@local.invalid";
const INTERNAL_VENDOR_KEY = "internal";
const LEGACY_INTERNAL_VENDOR_CONTACT_EMAIL = "internal@local";

export function findInternalVendor(): Promise<{ id: string } | null> {
  return prisma.vendor.findUnique({
    where: { internalKey: INTERNAL_VENDOR_KEY },
    select: { id: true },
  });
}

export async function findOrCreateInternalVendor(
  ownerId: string,
): Promise<{ id: string }> {
  const vendor = await prisma.vendor.upsert({
    where: { internalKey: INTERNAL_VENDOR_KEY },
    create: {
      internalKey: INTERNAL_VENDOR_KEY,
      name: INTERNAL_VENDOR_NAME,
      contactEmail: INTERNAL_VENDOR_CONTACT_EMAIL,
      tier: null,
      ownerId,
    },
    update: {},
    select: { id: true, ownerId: true, contactEmail: true },
  });

  if (!vendor.ownerId) {
    await prisma.vendor.updateMany({
      where: { id: vendor.id, ownerId: null },
      data: { ownerId },
    });
  }
  if (vendor.contactEmail === LEGACY_INTERNAL_VENDOR_CONTACT_EMAIL) {
    await prisma.vendor.updateMany({
      where: {
        id: vendor.id,
        contactEmail: LEGACY_INTERNAL_VENDOR_CONTACT_EMAIL,
      },
      data: { contactEmail: INTERNAL_VENDOR_CONTACT_EMAIL },
    });
  }

  return { id: vendor.id };
}
