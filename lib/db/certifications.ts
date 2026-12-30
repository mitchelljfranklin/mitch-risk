import { type Prisma } from "../../prisma/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { type CertificationInput } from "@/lib/schemas/certification";
import { applySharedResponsibilityActions } from "@/lib/db/customer-responsibility";
import { getLatestFrameworkWithSharedControls } from "@/lib/db/frameworks";
import { lockFrameworkName } from "@/lib/db/shared-responsibility";
import { lockVendorRow } from "@/lib/db/vendors";

function toData(input: CertificationInput, frameworkName?: string | null) {
  return {
    name: input.name,
    issuer: input.issuer || null,
    issuedDate: input.issuedDate ? new Date(input.issuedDate) : null,
    expiresDate: new Date(input.expiresDate),
    notes: input.notes || null,
    ...(frameworkName !== undefined ? { frameworkName } : {}),
  };
}

export function listVendorCertifications(vendorId: string) {
  return prisma.vendorCertification.findMany({
    where: { vendorId },
    orderBy: [{ expiresDate: "asc" }, { id: "asc" }],
  });
}

export async function getCertification(id: string) {
  const certification = await prisma.vendorCertification.findUnique({
    where: { id },
    include: {
      responsibilityActions: {
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        take: 1,
        select: { frameworkName: true },
      },
    },
  });
  if (!certification) {
    return null;
  }
  const { responsibilityActions, ...details } = certification;
  return {
    ...details,
    frameworkName:
      details.frameworkName ?? responsibilityActions[0]?.frameworkName ?? null,
  };
}

export function createCertification(
  vendorId: string,
  input: CertificationInput,
  client: Prisma.TransactionClient = prisma,
  frameworkName?: string | null,
) {
  const resolvedFrameworkName =
    frameworkName !== undefined
      ? frameworkName
      : input.frameworkName?.trim() || null;
  return client.vendorCertification.create({
    data: { vendorId, ...toData(input, resolvedFrameworkName) },
  });
}

export function updateCertification(
  id: string,
  input: CertificationInput,
  client: Prisma.TransactionClient = prisma,
  frameworkName?: string | null,
) {
  const resolvedFrameworkName =
    frameworkName !== undefined
      ? frameworkName
      : input.frameworkName !== undefined
        ? input.frameworkName.trim() || null
        : undefined;
  return client.vendorCertification.update({
    where: { id },
    data: toData(input, resolvedFrameworkName),
  });
}

export type CertificationAttachmentInput = {
  fileName: string;
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
};

export async function saveCertificationWithAttachment(params: {
  vendorId: string;
  certificationId?: string;
  input: CertificationInput;
  frameworkName?: string;
  attachment?: CertificationAttachmentInput;
}): Promise<{
  id: string;
  created: boolean;
  removedAttachmentKeys: string[];
  frameworkName: string | null;
}> {
  const requestedFrameworkName = params.frameworkName?.trim() || null;
  return prisma.$transaction(async (tx) => {
    if (requestedFrameworkName) {
      await lockFrameworkName(tx, requestedFrameworkName);
    }
    if (!(await lockVendorRow(tx, params.vendorId))) {
      throw new Error("Vendor not found");
    }
    const selectedFramework = requestedFrameworkName
      ? await getLatestFrameworkWithSharedControls(requestedFrameworkName, tx)
      : null;
    const selectedFrameworkName = selectedFramework
      ? requestedFrameworkName
      : null;
    let id = params.certificationId;
    let created = false;
    if (id) {
      const existing = await tx.vendorCertification.findUnique({
        where: { id },
        select: {
          frameworkName: true,
          responsibilityActions: {
            orderBy: [{ createdAt: "asc" }, { id: "asc" }],
            take: 1,
            select: { frameworkName: true },
          },
        },
      });
      const existingFrameworkName =
        existing?.frameworkName ??
        existing?.responsibilityActions[0]?.frameworkName ??
        null;
      await updateCertification(
        id,
        params.input,
        tx,
        selectedFrameworkName ?? existingFrameworkName,
      );
    } else {
      const certification = await createCertification(
        params.vendorId,
        params.input,
        tx,
        selectedFrameworkName,
      );
      id = certification.id;
      created = true;
    }
    const removedAttachmentKeys = await applySharedResponsibilityActions(
      params.vendorId,
      id,
      selectedFrameworkName,
      tx,
    );
    if (params.attachment) {
      await tx.attachment.create({
        data: {
          entityType: "VendorCertification",
          entityId: id,
          ...params.attachment,
        },
      });
    }
    const savedCertification = await tx.vendorCertification.findUnique({
      where: { id },
      select: { frameworkName: true },
    });
    const frameworkAction = await tx.customerResponsibilityAction.findFirst({
      where: { certificationId: id },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { frameworkName: true },
    });
    return {
      id,
      created,
      removedAttachmentKeys,
      frameworkName:
        savedCertification?.frameworkName ??
        frameworkAction?.frameworkName ??
        null,
    };
  });
}

export async function createCertificationWithAttachmentAndLock(params: {
  vendorId: string;
  data: {
    name: string;
    issuer?: string;
    expiresDate: Date;
    notes?: string;
    frameworkName?: string;
  };
  attachment: {
    fileName: string;
    storageKey: string;
    mimeType: string;
    sizeBytes: number;
    displayName: string;
  };
}) {
  return prisma.$transaction(async (tx) => {
    if (params.data.frameworkName?.trim()) {
      await lockFrameworkName(tx, params.data.frameworkName);
    }
    if (!(await lockVendorRow(tx, params.vendorId))) {
      throw new Error("Vendor not found");
    }
    const created = await tx.vendorCertification.create({
      data: {
        vendorId: params.vendorId,
        name: params.data.name,
        issuer: params.data.issuer,
        expiresDate: params.data.expiresDate,
        notes: params.data.notes,
        frameworkName: params.data.frameworkName ?? null,
      },
    });
    await applySharedResponsibilityActions(
      params.vendorId,
      created.id,
      params.data.frameworkName,
      tx,
    );
    await tx.attachment.create({
      data: {
        entityType: "VendorCertification",
        entityId: created.id,
        fileName: params.attachment.fileName,
        storageKey: params.attachment.storageKey,
        mimeType: params.attachment.mimeType,
        sizeBytes: params.attachment.sizeBytes,
        displayName: params.attachment.displayName,
      },
    });
    return created;
  });
}

export async function deleteCertification(
  id: string,
): Promise<string[] | null> {
  const initial = await prisma.vendorCertification.findUnique({
    where: { id },
    select: { vendorId: true },
  });
  if (!initial) return null;
  return prisma.$transaction(async (tx) => {
    if (!(await lockVendorRow(tx, initial.vendorId))) return null;
    const certification = await tx.vendorCertification.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!certification) return null;
    const actions = await tx.customerResponsibilityAction.findMany({
      where: { certificationId: id },
      select: { id: true },
    });
    const actionIds = actions.map((action) => action.id);
    const certificationAttachments = await tx.attachment.findMany({
      where: { entityType: "VendorCertification", entityId: id },
      select: { storageKey: true },
    });
    await tx.attachment.deleteMany({
      where: { entityType: "VendorCertification", entityId: id },
    });
    const attachments =
      actionIds.length > 0
        ? await tx.attachment.findMany({
            where: {
              entityType: "CustomerResponsibilityAction",
              entityId: { in: actionIds },
            },
            select: { storageKey: true },
          })
        : [];
    if (actionIds.length > 0) {
      await tx.attachment.deleteMany({
        where: {
          entityType: "CustomerResponsibilityAction",
          entityId: { in: actionIds },
        },
      });
      await tx.customerResponsibilityAction.deleteMany({
        where: { id: { in: actionIds } },
      });
    }
    await tx.vendorCertification.delete({ where: { id } });
    return [...certificationAttachments, ...attachments].map(
      (attachment) => attachment.storageKey,
    );
  });
}

export function getAttachment(id: string) {
  return prisma.attachment.findUnique({ where: { id } });
}

export async function deleteAttachment(id: string): Promise<boolean> {
  const result = await prisma.attachment.deleteMany({ where: { id } });
  return result.count > 0;
}

export function listAttachments(entityType: string, entityId: string) {
  return prisma.attachment.findMany({
    where: { entityType, entityId },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
}

export async function listAttachmentsForEntities(
  entityType: string,
  entityIds: string[],
) {
  if (entityIds.length === 0) return [];
  return prisma.attachment.findMany({
    where: { entityType, entityId: { in: entityIds } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
}

export function createAttachment(input: Prisma.AttachmentCreateInput) {
  return prisma.attachment.create({ data: input });
}

export function deleteAttachmentsForEntity(
  entityType: string,
  entityId: string,
) {
  return prisma.attachment.deleteMany({
    where: { entityType, entityId },
  });
}

export type ExpiringCertification = {
  id: string;
  name: string;
  expiresDate: Date;
  vendorId: string;
  vendorName: string;
  ownerEmail: string | null;
  ownerName: string | null;
};

export async function listCertificationsExpiringOn(
  start: Date,
  end: Date,
): Promise<ExpiringCertification[]> {
  const rows = await prisma.vendorCertification.findMany({
    where: { expiresDate: { gte: start, lte: end } },
    select: {
      id: true,
      name: true,
      expiresDate: true,
      vendorId: true,
      vendor: {
        select: {
          name: true,
          owner: { select: { email: true, name: true } },
        },
      },
    },
  });
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    expiresDate: row.expiresDate,
    vendorId: row.vendorId,
    vendorName: row.vendor.name,
    ownerEmail: row.vendor.owner?.email ?? null,
    ownerName: row.vendor.owner?.name ?? null,
  }));
}
