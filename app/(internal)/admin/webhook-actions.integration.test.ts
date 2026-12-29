import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const testState = vi.hoisted(() => ({
  userId: "",
}));

vi.mock("@/lib/auth", () => ({
  requirePermission: vi.fn(async () => ({
    id: testState.userId,
    permissions: ["webhooks:manage", "vendors:view", "assessments:view"],
  })),
  getCurrentUser: vi.fn(async () => null),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
}));

import {
  createWebhookAction,
  deleteWebhookAction,
} from "@/app/(internal)/admin/actions";
import { listAuditLogs } from "@/lib/db/audit";
import { prisma } from "@/lib/prisma";

const suffix = randomUUID();
const createdRoleName = `Webhook Audit Test Role ${suffix}`;
const createdUserEmail = `webhook-audit-${suffix}@example.test`;
const createdEndpointIds: string[] = [];

beforeAll(async () => {
  const role = await prisma.role.create({
    data: { name: createdRoleName, permissions: [] },
  });
  const user = await prisma.user.create({
    data: {
      name: "Webhook Audit Test User",
      email: createdUserEmail,
      passwordHash: "not-used",
      roleId: role.id,
    },
  });
  testState.userId = user.id;
});

afterAll(async () => {
  await prisma.auditLog.deleteMany({
    where: {
      OR: [
        { userId: testState.userId },
        { entityType: "Webhook", entityId: { in: createdEndpointIds } },
      ],
    },
  });
  await prisma.webhookEndpoint.deleteMany({
    where: { id: { in: createdEndpointIds } },
  });
  await prisma.user.deleteMany({ where: { email: createdUserEmail } });
  await prisma.role.deleteMany({ where: { name: createdRoleName } });
  await prisma.$disconnect();
});

describe("webhook action audit records", () => {
  it("stores neutral display names instead of bearer URLs", async () => {
    const secretToken = `secret-${suffix}`;
    const url = `https://hooks.example.test/services/T000/B000/${secretToken}?token=${secretToken}`;
    const createForm = new FormData();
    createForm.set("url", url);
    createForm.set("name", "");
    createForm.set("platform", "GENERIC");
    createForm.append("events", "ASSESSMENT_SUBMITTED");

    const createResult = await createWebhookAction(undefined, createForm);
    expect(createResult?.ok).toBe(true);

    const endpoint = await prisma.webhookEndpoint.findFirstOrThrow({
      where: { url },
    });
    createdEndpointIds.push(endpoint.id);

    const createAudit = await prisma.auditLog.findFirstOrThrow({
      where: { action: "CREATE_WEBHOOK", entityId: endpoint.id },
    });
    expect(createAudit.entityName).toBe("Unnamed webhook");
    expect(JSON.stringify(createAudit)).not.toContain(secretToken);

    const listed = await listAuditLogs({
      action: "CREATE_WEBHOOK",
      pageSize: 100,
    });
    const listedEntry = listed.entries.find(
      (entry) => entry.id === createAudit.id,
    );
    expect(listedEntry?.entityName).toBe("Unnamed webhook");

    const deleteForm = new FormData();
    deleteForm.set("webhookId", endpoint.id);
    await deleteWebhookAction(deleteForm);

    expect(
      await prisma.webhookEndpoint.findUnique({ where: { id: endpoint.id } }),
    ).toBeNull();
    const deleteAudit = await prisma.auditLog.findFirstOrThrow({
      where: { action: "DELETE_WEBHOOK", entityId: endpoint.id },
    });
    expect(deleteAudit.entityName).toBe("Unnamed webhook");
    expect(JSON.stringify(deleteAudit)).not.toContain(secretToken);
  });
});
