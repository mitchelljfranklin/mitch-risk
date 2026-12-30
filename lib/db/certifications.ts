import { type Prisma } from "../../prisma/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { type CertificationInput } from "@/lib/schemas/certification";
import { applySharedResponsibilityActions } from "@/lib/db/customer-responsibility";
import { lockVendorRow } from "@/lib/db/vendors";

function toData(input: CertificationInput) {
  return {
    name: input.name,
    issuer: input.issuer || null,
    issuedDate: input.issuedDate ? new Date(input.issuedDate) : null,
    expiresDate: new Date(input.expiresDate),
    notes: input.notes || null,
  };
}

export function listVendorCertifications(vendorId: string) {
  return prisma.vendorCertification.findMany({
    where: { vendorId },
    orderBy: { expiresDate: "asc" },
  });
}

export function getCertification(id: string) {
  return prisma.vendorCertification.findUnique({ where: { id } });
}

export function createCertification(
  vendorId: string,
  input: CertificationInput,
  client: Prisma.TransactionClient = prisma,
) {
  return client.vendorCertification.create({
    data: { vendorId, ...toData(input) },
  });
}

export function updateCertification(
  id: string,
  input: CertificationInput,
  client: Prisma.TransactionClient = prisma,
) {
  return client.vendorCertification.update({
    where: { id },
    data: toData(input),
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
}> {
  return prisma.$transaction(async (tx) => {
    if (!(await lockVendorRow(tx, params.vendorId))) {
      throw new Error("Vendor not found");
    }
    let id = params.certificationId;
    let created = false;
    if (id) {
      await updateCertification(id, params.input, tx);
    } else {
      const certification = await createCertification(
        params.vendorId,
        params.input,
        tx,
      );
      id = certification.id;
      created = true;
    }
    const removedAttachmentKeys = await applySharedResponsibilityActions(
      params.vendorId,
      id,
      params.frameworkName,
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
    return { id, created, removedAttachmentKeys };
  });
}

export async function deleteCertification(id: string): Promise<string[]> {
  const initial = await prisma.vendorCertification.findUnique({
    where: { id },
    select: { vendorId: true },
  });
  if (!initial) return [];
  return prisma.$transaction(async (tx) => {
    if (!(await lockVendorRow(tx, initial.vendorId))) return [];
    const certification = await tx.vendorCertification.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!certification) return [];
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

export function listAttachments(entityType: string, entityId: string) {
  return prisma.attachment.findMany({
    where: { entityType, entityId },
    orderBy: { createdAt: "asc" },
  });
}

export async function listAttachmentsForEntities(
  entityType: string,
  entityIds: string[],
) {
  if (entityIds.length === 0) return [];
  return prisma.attachment.findMany({
    where: { entityType, entityId: { in: entityIds } },
    orderBy: { createdAt: "asc" },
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
