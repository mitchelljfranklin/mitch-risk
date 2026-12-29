import { randomUUID } from "node:crypto";

import { afterAll, describe, expect, it } from "vitest";

import { decryptSecret, isEncryptedPayload } from "@/lib/crypto";
import {
  createWebhookEndpoint,
  encryptLegacyWebhookSecrets,
} from "@/lib/db/webhooks";
import { prisma } from "@/lib/prisma";

const PREFIX = `Webhook Secret Encryption ${randomUUID()}`;

afterAll(async () => {
  await prisma.webhookEndpoint.deleteMany({
    where: { name: { startsWith: PREFIX } },
  });
  await prisma.$disconnect();
});

describe("webhook secret encryption", () => {
  it("encrypts newly created endpoint secrets at rest", async () => {
    const created = await createWebhookEndpoint({
      name: `${PREFIX} New`,
      url: "https://hooks.example.test/new",
      secret: "new-plaintext-secret",
      events: ["ASSESSMENT_SUBMITTED"],
      platform: "GENERIC",
    });
    const stored = await prisma.webhookEndpoint.findUniqueOrThrow({
      where: { id: created.id },
      select: { secret: true },
    });
    expect(stored.secret).not.toBe("new-plaintext-secret");
    expect(isEncryptedPayload(stored.secret)).toBe(true);
    expect(decryptSecret(stored.secret)).toBe("new-plaintext-secret");
  });

  it("encrypts legacy plaintext secrets once", async () => {
    const legacy = await prisma.webhookEndpoint.create({
      data: {
        name: `${PREFIX} Legacy`,
        url: "https://hooks.example.test/legacy",
        secret: "legacy-plaintext-secret",
        events: ["ASSESSMENT_SUBMITTED"],
        platform: "GENERIC",
      },
    });
    const encryptedCount = await encryptLegacyWebhookSecrets();
    expect(encryptedCount).toBeGreaterThanOrEqual(1);

    const stored = await prisma.webhookEndpoint.findUniqueOrThrow({
      where: { id: legacy.id },
      select: { secret: true },
    });
    expect(stored.secret).not.toBe("legacy-plaintext-secret");
    expect(isEncryptedPayload(stored.secret)).toBe(true);
    expect(decryptSecret(stored.secret)).toBe("legacy-plaintext-secret");

    const secondRun = await encryptLegacyWebhookSecrets();
    expect(secondRun).toBe(0);
  });
});
