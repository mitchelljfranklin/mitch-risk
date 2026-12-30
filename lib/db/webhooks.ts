import {
  type WebhookEndpoint,
  type WebhookEvent,
  type WebhookPlatform,
} from "../../prisma/generated/prisma/client";

import { isEncryptedPayload } from "@/lib/crypto";
import { prisma } from "@/lib/prisma";
import { encryptWebhookSecret } from "@/lib/webhook-crypto";

export type WebhookEndpointSummary = Pick<
  WebhookEndpoint,
  "id" | "name" | "url" | "enabled" | "events" | "platform" | "createdAt"
>;

export function listEnabledWebhookEndpointsForEvent(event: WebhookEvent) {
  return prisma.webhookEndpoint.findMany({
    where: { enabled: true, events: { has: event } },
  });
}

export function listWebhookEndpoints(): Promise<WebhookEndpointSummary[]> {
  return prisma.webhookEndpoint.findMany({
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: {
      id: true,
      name: true,
      url: true,
      enabled: true,
      events: true,
      platform: true,
      createdAt: true,
    },
  });
}

export function createWebhookEndpoint(data: {
  url: string;
  name: string;
  secret: string;
  events: WebhookEvent[];
  platform: WebhookPlatform;
}): Promise<WebhookEndpoint> {
  return prisma.webhookEndpoint.create({
    data: { ...data, secret: encryptWebhookSecret(data.secret) },
  });
}

export async function encryptLegacyWebhookSecrets(): Promise<number> {
  const rows = await prisma.webhookEndpoint.findMany({
    select: { id: true, secret: true },
  });
  let encrypted = 0;
  for (const row of rows) {
    if (!row.secret || isEncryptedPayload(row.secret)) {
      continue;
    }
    const result = await prisma.webhookEndpoint.updateMany({
      where: { id: row.id, secret: row.secret },
      data: { secret: encryptWebhookSecret(row.secret) },
    });
    if (result.count > 0) {
      encrypted += 1;
    }
  }
  return encrypted;
}

export function deleteWebhookEndpoint(id: string): Promise<WebhookEndpoint> {
  return prisma.webhookEndpoint.delete({ where: { id } });
}

export function toggleWebhookEndpoint(
  id: string,
  enabled: boolean,
): Promise<WebhookEndpoint> {
  return prisma.webhookEndpoint.update({
    where: { id },
    data: { enabled },
  });
}
