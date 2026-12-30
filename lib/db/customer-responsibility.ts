import {
  type Control,
  type Prisma,
} from "../../prisma/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { getLatestFrameworkWithSharedControls } from "@/lib/db/frameworks";
import { lockVendorRow } from "@/lib/db/vendors";
import { CUSTOMER_RESPONSIBILITY_STATUSES } from "@/lib/schemas/certification";

type ResponsibilityTx = Prisma.TransactionClient;

export type CustomerResponsibilityActionView = {
  id: string;
  vendorId: string;
  certificationId: string | null;
  certificationName: string | null;
  controlCode: string;
  frameworkName: string;
  controlTitle: string;
  status: string;
  assignedToId: string | null;
  assignedToName: string | null;
  notes: string | null;
  completedAt: Date | null;
  createdAt: Date;
};

export async function listActionsByVendor(
  vendorId: string,
): Promise<CustomerResponsibilityActionView[]> {
  const rows = await prisma.customerResponsibilityAction.findMany({
    where: { vendorId },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      vendorId: true,
      certificationId: true,
      certification: { select: { name: true } },
      controlCode: true,
      frameworkName: true,
      controlTitle: true,
      status: true,
      assignedToId: true,
      assignedTo: { select: { name: true } },
      notes: true,
      completedAt: true,
      createdAt: true,
    },
  });
  return rows.map((row) => ({
    id: row.id,
    vendorId: row.vendorId,
    certificationId: row.certificationId,
    certificationName: row.certification?.name ?? null,
    controlCode: row.controlCode,
    frameworkName: row.frameworkName,
    controlTitle: row.controlTitle,
    status: row.status,
    assignedToId: row.assignedToId,
    assignedToName: row.assignedTo?.name ?? null,
    notes: row.notes,
    completedAt: row.completedAt,
    createdAt: row.createdAt,
  }));
}

export async function listSharedControlsForFramework(
  frameworkName: string,
): Promise<{ code: string; title: string }[]> {
  const framework = await getLatestFrameworkWithSharedControls(frameworkName);
  if (!framework) return [];
  return prisma.control.findMany({
    where: {
      frameworkId: framework.id,
      isSharedResponsibility: true,
    },
    orderBy: [{ order: "asc" }, { id: "asc" }],
    select: { code: true, title: true },
  });
}

function listSharedControlsForFrameworkVersion(
  frameworkId: string,
  client: typeof prisma | ResponsibilityTx = prisma,
): Promise<{ code: string; title: string }[]> {
  return client.control.findMany({
    where: {
      frameworkId,
      isSharedResponsibility: true,
    },
    orderBy: [{ order: "asc" }, { id: "asc" }],
    select: { code: true, title: true },
  });
}

export async function listCertificationsForVendor(
  vendorId: string,
): Promise<{ id: string; name: string }[]> {
  return prisma.vendorCertification.findMany({
    where: { vendorId },
    select: { id: true, name: true },
    orderBy: [{ expiresDate: "desc" }, { id: "desc" }],
  });
}

export type UpsertActionInput = {
  controlCode: string;
  frameworkName: string;
  controlTitle: string;
};

export async function applySharedResponsibilityActions(
  vendorId: string,
  certificationId: string,
  frameworkName: string | null | undefined,
  tx: ResponsibilityTx = prisma,
): Promise<string[]> {
  if (!frameworkName) {
    return [];
  }

  const framework = await getLatestFrameworkWithSharedControls(
    frameworkName,
    tx,
  );
  if (!framework) {
    return [];
  }
  const sharedControls = await listSharedControlsForFrameworkVersion(
    framework.id,
    tx,
  );
  if (sharedControls.length > 0) {
    await upsertActionsForCertification(
      vendorId,
      certificationId,
      sharedControls.map((control) => ({
        controlCode: control.code,
        frameworkName,
        controlTitle: control.title,
      })),
      tx,
    );
  }

  const desiredControlCodes = new Set(
    sharedControls.map((control) => control.code),
  );
  const staleActions = await tx.customerResponsibilityAction.findMany({
    where: {
      vendorId,
      certificationId,
      ...(desiredControlCodes.size > 0
        ? { controlCode: { notIn: [...desiredControlCodes] } }
        : {}),
    },
    select: { id: true },
  });
  const staleActionIds = staleActions.map((action) => action.id);
  if (staleActionIds.length === 0) {
    return [];
  }
  const staleAttachments = await tx.attachment.findMany({
    where: {
      entityType: "CustomerResponsibilityAction",
      entityId: { in: staleActionIds },
    },
    select: { storageKey: true },
  });
  await tx.attachment.deleteMany({
    where: {
      entityType: "CustomerResponsibilityAction",
      entityId: { in: staleActionIds },
    },
  });
  await tx.customerResponsibilityAction.deleteMany({
    where: { id: { in: staleActionIds } },
  });
  return staleAttachments.map((attachment) => attachment.storageKey);
}

export type ToggleSharedResponsibilityResult = {
  control: Control & { framework: { name: string } };
  removedAttachmentKeys: string[];
  affectedVendorIds: string[];
};

export async function setControlSharedResponsibilityAndReconcile(
  controlId: string,
  isShared: boolean,
): Promise<ToggleSharedResponsibilityResult> {
  return prisma.$transaction(async (tx) => {
    const control = await tx.control.update({
      where: { id: controlId },
      data: { isSharedResponsibility: isShared },
      include: { framework: { select: { name: true } } },
    });
    const frameworkName = control.framework.name;
    const latestFramework = await getLatestFrameworkWithSharedControls(
      frameworkName,
      tx,
    );
    if (!latestFramework || latestFramework.id !== control.frameworkId) {
      return { control, removedAttachmentKeys: [], affectedVendorIds: [] };
    }

    const findLinkedCertifications = () =>
      tx.vendorCertification.findMany({
        where: {
          OR: [
            { frameworkName },
            { responsibilityActions: { some: { frameworkName } } },
          ],
        },
        select: { id: true, vendorId: true, frameworkName: true },
        orderBy: [{ vendorId: "asc" }, { id: "asc" }],
      });
    const initialLinks = await findLinkedCertifications();
    for (const vendorId of [
      ...new Set(initialLinks.map((link) => link.vendorId)),
    ].sort()) {
      await lockVendorRow(tx, vendorId);
    }
    const linkedCertifications = await findLinkedCertifications();
    const removedAttachmentKeys: string[] = [];
    const affectedVendorIds: string[] = [];
    for (const certification of linkedCertifications) {
      if (certification.frameworkName === null) {
        await tx.vendorCertification.update({
          where: { id: certification.id },
          data: { frameworkName },
        });
      }
      const removedKeys = await applySharedResponsibilityActions(
        certification.vendorId,
        certification.id,
        frameworkName,
        tx,
      );
      removedAttachmentKeys.push(...removedKeys);
      affectedVendorIds.push(certification.vendorId);
    }
    return {
      control,
      removedAttachmentKeys,
      affectedVendorIds: [...new Set(affectedVendorIds)],
    };
  });
}

export async function upsertActionsForCertification(
  vendorId: string,
  certificationId: string,
  actions: UpsertActionInput[],
  tx: ResponsibilityTx = prisma,
): Promise<number> {
  let created = 0;

  for (const action of actions) {
    const [certScopedAction, orphanedAction] = await Promise.all([
      tx.customerResponsibilityAction.findUnique({
        where: {
          vendorId_certificationId_controlCode: {
            vendorId,
            certificationId,
            controlCode: action.controlCode,
          },
        },
        select: { id: true, notes: true },
      }),
      tx.customerResponsibilityAction.findFirst({
        where: {
          vendorId,
          certificationId: null,
          frameworkName: action.frameworkName,
          controlCode: action.controlCode,
        },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: { id: true, notes: true },
      }),
    ]);

    if (certScopedAction) {
      await tx.customerResponsibilityAction.update({
        where: { id: certScopedAction.id },
        data: {
          frameworkName: action.frameworkName,
          controlTitle: action.controlTitle,
          ...(!certScopedAction.notes && orphanedAction?.notes
            ? { notes: orphanedAction.notes }
            : {}),
        },
      });
      if (orphanedAction) {
        await tx.attachment.updateMany({
          where: {
            entityType: "CustomerResponsibilityAction",
            entityId: orphanedAction.id,
          },
          data: { entityId: certScopedAction.id },
        });
        await tx.customerResponsibilityAction.delete({
          where: { id: orphanedAction.id },
        });
      }
      created++;
      continue;
    }

    if (orphanedAction) {
      await tx.customerResponsibilityAction.update({
        where: { id: orphanedAction.id },
        data: {
          certificationId,
          frameworkName: action.frameworkName,
          controlTitle: action.controlTitle,
        },
      });
      created++;
      continue;
    }

    await tx.customerResponsibilityAction.create({
      data: {
        vendorId,
        certificationId,
        controlCode: action.controlCode,
        frameworkName: action.frameworkName,
        controlTitle: action.controlTitle,
        status: "PENDING",
      },
    });
    created++;
  }

  return created;
}

export type UpdateActionInput = {
  status?: string;
  assignedToId?: string | null;
  notes?: string | null;
  completedAt?: Date | null;
};

export async function updateAction(
  actionId: string,
  data: UpdateActionInput,
  tx: ResponsibilityTx = prisma,
): Promise<void> {
  await tx.customerResponsibilityAction.update({
    where: { id: actionId },
    data: data as Parameters<
      typeof tx.customerResponsibilityAction.update
    >[0]["data"],
  });
}

export async function updateResponsibilityActionWithAttachment(params: {
  actionId: string;
  vendorId: string;
  data: UpdateActionInput;
  attachment?: {
    fileName: string;
    storageKey: string;
    mimeType: string;
    sizeBytes: number;
  };
}): Promise<void> {
  await prisma.$transaction(async (tx) => {
    if (params.attachment && !(await lockVendorRow(tx, params.vendorId))) {
      throw new Error("Vendor not found");
    }
    if (Object.keys(params.data).length > 0) {
      await updateAction(params.actionId, params.data, tx);
    }
    if (params.attachment) {
      await tx.attachment.create({
        data: {
          entityType: "CustomerResponsibilityAction",
          entityId: params.actionId,
          fileName: params.attachment.fileName,
          displayName: params.attachment.fileName,
          storageKey: params.attachment.storageKey,
          mimeType: params.attachment.mimeType,
          sizeBytes: params.attachment.sizeBytes,
        },
      });
      await tx.customerResponsibilityAction.updateMany({
        where: { id: params.actionId },
        data: { updatedAt: new Date() },
      });
    }
  });
}

export async function removeResponsibilityActionAttachment(params: {
  attachmentId: string;
  vendorId: string;
}) {
  return prisma.$transaction(async (tx) => {
    const attachment = await tx.attachment.findUnique({
      where: { id: params.attachmentId },
    });
    if (
      !attachment ||
      attachment.entityType !== "CustomerResponsibilityAction"
    ) {
      return null;
    }
    const action = await tx.customerResponsibilityAction.findUnique({
      where: { id: attachment.entityId },
      select: { vendorId: true },
    });
    if (!action || action.vendorId !== params.vendorId) {
      return null;
    }
    await tx.attachment.delete({ where: { id: attachment.id } });
    await tx.customerResponsibilityAction.updateMany({
      where: { id: attachment.entityId },
      data: { updatedAt: new Date() },
    });
    return attachment;
  });
}

export function getActionForAudit(id: string) {
  return prisma.customerResponsibilityAction.findUnique({
    where: { id },
    select: {
      vendorId: true,
      status: true,
      assignedToId: true,
      notes: true,
      completedAt: true,
    },
  });
}

export type CustomerResponsibilityCompliance = {
  total: number;
  completed: number;
  effectiveCompleted: number;
  inProgress: number;
  pending: number;
  notApplicable: number;
  percent: number;
};

export async function getCustomerResponsibilityCompliance(
  vendorId: string,
): Promise<CustomerResponsibilityCompliance | null> {
  const actions = await prisma.customerResponsibilityAction.findMany({
    where: { vendorId },
    select: { status: true },
  });

  if (actions.length === 0) {
    return null;
  }

  const counts = {
    total: actions.length,
    completed: 0,
    inProgress: 0,
    pending: 0,
    notApplicable: 0,
  };

  for (const action of actions) {
    switch (action.status) {
      case "COMPLETED":
        counts.completed++;
        break;
      case "IN_PROGRESS":
        counts.inProgress++;
        break;
      case "PENDING":
        counts.pending++;
        break;
      case "NOT_APPLICABLE":
        counts.notApplicable++;
        break;
    }
  }

  const effectiveCompleted = counts.completed + counts.notApplicable;

  return {
    ...counts,
    effectiveCompleted,
    percent:
      counts.total > 0
        ? Math.round((effectiveCompleted / counts.total) * 100)
        : 0,
  };
}

export type ResponsibilityStatusSummary = {
  total: number;
  pending: number;
  inProgress: number;
  completed: number;
  notApplicable: number;
};

export async function getResponsibilityStatusSummary(): Promise<ResponsibilityStatusSummary> {
  const groups = await prisma.customerResponsibilityAction.groupBy({
    by: ["status"],
    _count: { _all: true },
  });
  const summary: ResponsibilityStatusSummary = {
    total: 0,
    pending: 0,
    inProgress: 0,
    completed: 0,
    notApplicable: 0,
  };
  for (const group of groups) {
    summary.total += group._count._all;
    if (group.status === "PENDING") summary.pending = group._count._all;
    if (group.status === "IN_PROGRESS") summary.inProgress = group._count._all;
    if (group.status === "COMPLETED") summary.completed = group._count._all;
    if (group.status === "NOT_APPLICABLE")
      summary.notApplicable = group._count._all;
  }
  return summary;
}

export type PortfolioResponsibilitySummary = {
  totalVendors: number;
  totalActions: number;
  completedActions: number;
  percent: number;
};

export async function getPortfolioResponsibilitySummary(): Promise<PortfolioResponsibilitySummary | null> {
  const actions = await prisma.customerResponsibilityAction.findMany({
    select: { vendorId: true, status: true },
  });

  if (actions.length === 0) {
    return null;
  }

  const vendorIds = new Set<string>();
  let completed = 0;

  for (const action of actions) {
    vendorIds.add(action.vendorId);
    if (action.status === "COMPLETED" || action.status === "NOT_APPLICABLE") {
      completed++;
    }
  }

  return {
    totalVendors: vendorIds.size,
    totalActions: actions.length,
    completedActions: completed,
    percent: Math.round((completed / actions.length) * 100),
  };
}

export type ResponsibilityActionWithVendor = {
  id: string;
  vendorId: string;
  vendorName: string;
  frameworkName: string;
  controlCode: string;
  controlTitle: string;
  status: string;
  assignedToName: string | null;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
  evidenceCount: number;
};

export async function listAllResponsibilityActions(
  vendorId?: string,
  status?: string,
): Promise<ResponsibilityActionWithVendor[]> {
  const validStatus =
    status &&
    (CUSTOMER_RESPONSIBILITY_STATUSES as readonly string[]).includes(status)
      ? (status as (typeof CUSTOMER_RESPONSIBILITY_STATUSES)[number])
      : undefined;
  const rows = await prisma.customerResponsibilityAction.findMany({
    where: {
      ...(vendorId ? { vendorId } : {}),
      ...(validStatus ? { status: validStatus } : {}),
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      vendorId: true,
      vendor: { select: { name: true } },
      frameworkName: true,
      controlCode: true,
      controlTitle: true,
      status: true,
      assignedTo: { select: { name: true } },
      notes: true,
      createdAt: true,
      updatedAt: true,
    },
  });
  const actionIds = rows.map((row) => row.id);
  const attachmentCounts =
    actionIds.length > 0
      ? await prisma.attachment.groupBy({
          by: ["entityId"],
          where: {
            entityType: "CustomerResponsibilityAction",
            entityId: { in: actionIds },
          },
          _count: { _all: true },
        })
      : [];
  const attachmentCountByAction = new Map(
    attachmentCounts.map((group) => [group.entityId, group._count._all]),
  );
  return rows.map((row) => ({
    id: row.id,
    vendorId: row.vendorId,
    vendorName: row.vendor.name,
    frameworkName: row.frameworkName,
    controlCode: row.controlCode,
    controlTitle: row.controlTitle,
    status: row.status,
    assignedToName: row.assignedTo?.name ?? null,
    notes: row.notes,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    evidenceCount: attachmentCountByAction.get(row.id) ?? 0,
  }));
}
