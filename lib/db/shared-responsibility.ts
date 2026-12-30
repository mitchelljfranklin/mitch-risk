import { type Prisma } from "../../prisma/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { lockVendorRow } from "@/lib/db/vendors";

export type ResponsibilityTx = Prisma.TransactionClient;

const FRAMEWORK_NAME_LOCK_NAMESPACE = 1919246445;
const RESPONSIBILITY_ATTACHMENT_ENTITY_TYPE = "CustomerResponsibilityAction";
export const RESPONSIBILITY_RECONCILIATION_TIMEOUT_MS = 60_000;

export async function lockFrameworkName(
  tx: Prisma.TransactionClient,
  frameworkName: string,
): Promise<void> {
  const normalizedName = frameworkName.trim().toLowerCase();
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(${FRAMEWORK_NAME_LOCK_NAMESPACE}, hashtext(${normalizedName}))::text`;
}

export async function lockLinkedVendorSnapshots<T extends { vendorId: string }>(
  tx: ResponsibilityTx,
  loadSnapshot: () => Promise<T[]>,
): Promise<T[]> {
  const lockedVendorIds = new Set<string>();
  let snapshot = await loadSnapshot();
  for (;;) {
    const missingVendorIds = [
      ...new Set(snapshot.map((entry) => entry.vendorId)),
    ]
      .filter((vendorId) => !lockedVendorIds.has(vendorId))
      .sort();
    if (missingVendorIds.length === 0) {
      return snapshot;
    }
    for (const vendorId of missingVendorIds) {
      await lockVendorRow(tx, vendorId);
      lockedVendorIds.add(vendorId);
    }
    snapshot = await loadSnapshot();
  }
}

export function listSharedControlsForFrameworkVersion(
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

export async function deleteResponsibilityActionsWithAttachments(
  tx: ResponsibilityTx,
  actionIds: string[],
): Promise<string[]> {
  if (actionIds.length === 0) {
    return [];
  }
  const attachments = await tx.attachment.findMany({
    where: {
      entityType: RESPONSIBILITY_ATTACHMENT_ENTITY_TYPE,
      entityId: { in: actionIds },
    },
    select: { storageKey: true },
  });
  await tx.attachment.deleteMany({
    where: {
      entityType: RESPONSIBILITY_ATTACHMENT_ENTITY_TYPE,
      entityId: { in: actionIds },
    },
  });
  await tx.customerResponsibilityAction.deleteMany({
    where: { id: { in: actionIds } },
  });
  return attachments.map((attachment) => attachment.storageKey);
}

export type UpsertActionInput = {
  controlCode: string;
  frameworkName: string;
  controlTitle: string;
};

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
            entityType: RESPONSIBILITY_ATTACHMENT_ENTITY_TYPE,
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

export async function reconcileSharedResponsibilityActions(
  vendorId: string,
  certificationId: string,
  frameworkName: string,
  frameworkId: string | null,
  tx: ResponsibilityTx,
): Promise<string[]> {
  const sharedControls = frameworkId
    ? await listSharedControlsForFrameworkVersion(frameworkId, tx)
    : [];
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
  return deleteResponsibilityActionsWithAttachments(
    tx,
    staleActions.map((action) => action.id),
  );
}
