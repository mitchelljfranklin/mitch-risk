import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { prisma } from "@/lib/prisma";
import {
  findSentNotificationKeys,
  pruneNotificationLogsBefore,
} from "@/lib/cron/run-jobs";

const PREFIX = "Dedupe regression";
const RECIPIENT = "reviewer@dedupe.test";

async function cleanup() {
  await prisma.notificationLog.deleteMany({
    where: { assessment: { vendor: { name: { startsWith: PREFIX } } } },
  });
  await prisma.vendor.deleteMany({ where: { name: { startsWith: PREFIX } } });
}

beforeAll(cleanup);
afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

let assessmentId: string;

beforeAll(async () => {
  const vendor = await prisma.vendor.create({
    data: { name: `${PREFIX} Vendor`, contactEmail: "vendor@dedupe.test" },
  });
  const assessment = await prisma.assessment.create({
    data: { vendorId: vendor.id, title: `${PREFIX} Assessment` },
  });
  assessmentId = assessment.id;
});

describe("findSentNotificationKeys (integration)", () => {
  it("suppresses a subject-less key even when the stored row has an email subject", async () => {
    await prisma.notificationLog.create({
      data: {
        assessmentId,
        type: "ESCALATION",
        sentTo: RECIPIENT,
        subject: "Overdue: Some Assessment — Some Vendor",
        status: "SENT",
      },
    });

    const sent = await findSentNotificationKeys([
      { assessmentId, type: "ESCALATION", sentTo: RECIPIENT, status: "SENT" },
    ]);

    expect(sent.size).toBe(1);
  });

  it("does not suppress when only a FAILED row exists", async () => {
    await prisma.notificationLog.create({
      data: {
        assessmentId,
        type: "REMINDER",
        sentTo: "other@dedupe.test",
        subject: "Reminder: Some Assessment",
        status: "FAILED",
      },
    });

    const sent = await findSentNotificationKeys([
      {
        assessmentId,
        type: "REMINDER",
        sentTo: "other@dedupe.test",
        status: "SENT",
      },
    ]);

    expect(sent.size).toBe(0);
  });

  it("matches expiry keys on their exact window tag and not other windows", async () => {
    await prisma.notificationLog.create({
      data: {
        assessmentId: null,
        type: "EXPIRY",
        sentTo: RECIPIENT,
        subject: "Expiring soon: Cert for Vendor",
        dedupeKey: `cert:${assessmentId}:2026-01-01:30d`,
        status: "SENT",
      },
    });

    const [matchingWindow, otherWindow] = await findSentNotificationKeys([
      {
        type: "EXPIRY",
        sentTo: RECIPIENT,
        dedupeKey: `cert:${assessmentId}:2026-01-01:30d`,
      },
      {
        type: "EXPIRY",
        sentTo: RECIPIENT,
        dedupeKey: `cert:${assessmentId}:2026-01-01:7d`,
      },
    ]);

    // Identity matters: the matched key must be the 30-day window's own
    // serialisation (notificationKeyOf appends a null status slot), not
    // merely "something came back".
    expect(matchingWindow).toBe(
      JSON.stringify([
        null,
        "EXPIRY",
        RECIPIENT,
        null,
        `cert:${assessmentId}:2026-01-01:30d`,
        null,
      ]),
    );
    expect(otherWindow).toBeUndefined();
  });

  it("suppresses retries of escalation attempts including failed sends", async () => {
    const escalationRecipient = "escalation-failed@dedupe.test";
    await prisma.notificationLog.create({
      data: {
        assessmentId,
        type: "ESCALATION",
        sentTo: escalationRecipient,
        subject: "Overdue: Some Assessment",
        status: "FAILED",
      },
    });

    const sent = await findSentNotificationKeys([
      {
        assessmentId,
        type: "ESCALATION",
        sentTo: escalationRecipient,
      },
    ]);

    expect(sent.size).toBe(1);
    expect(
      sent.has(
        JSON.stringify([
          assessmentId,
          "ESCALATION",
          escalationRecipient,
          null,
          null,
          null,
        ]),
      ),
    ).toBe(true);
  });

  it("suppresses escalation keys persisted in the dedupe table", async () => {
    const dedupeRecipient = "dedupe-table@dedupe.test";
    await prisma.notificationDedupe.create({
      data: {
        assessmentId,
        type: "ESCALATION",
        sentTo: dedupeRecipient,
        dedupeKey: "",
        status: "SENT",
      },
    });

    const sent = await findSentNotificationKeys([
      {
        assessmentId,
        type: "ESCALATION",
        sentTo: dedupeRecipient,
      },
    ]);

    expect(sent.size).toBe(1);
  });

  it("keeps escalation dedupe keys after old email logs are pruned", async () => {
    const retainedRecipient = "retained-dedupe@dedupe.test";
    const oldLog = await prisma.notificationLog.create({
      data: {
        assessmentId,
        type: "ESCALATION",
        sentTo: retainedRecipient,
        subject: "Overdue: Old Escalation",
        status: "SENT",
        sentAt: new Date("2000-01-01T00:00:00.000Z"),
      },
    });
    await prisma.notificationDedupe.create({
      data: {
        assessmentId,
        type: "ESCALATION",
        sentTo: retainedRecipient,
        dedupeKey: "",
        status: "SENT",
      },
    });

    const prunedCount = await pruneNotificationLogsBefore(
      new Date("2000-01-02T00:00:00.000Z"),
    );
    expect(prunedCount).toBeGreaterThanOrEqual(1);
    expect(
      await prisma.notificationLog.findUnique({ where: { id: oldLog.id } }),
    ).toBeNull();

    const sent = await findSentNotificationKeys([
      {
        assessmentId,
        type: "ESCALATION",
        sentTo: retainedRecipient,
      },
    ]);
    expect(sent.size).toBe(1);
  });

  it("matches reminder keys by their offset dedupeKey", async () => {
    await prisma.notificationLog.create({
      data: {
        assessmentId,
        type: "REMINDER",
        sentTo: RECIPIENT,
        subject: "Reminder: Some Assessment",
        dedupeKey: "7d",
        status: "SENT",
      },
    });

    const [sevenDay, oneDay, untagged] = await findSentNotificationKeys([
      {
        assessmentId,
        type: "REMINDER",
        sentTo: RECIPIENT,
        dedupeKey: "7d",
        status: "SENT",
      },
      {
        assessmentId,
        type: "REMINDER",
        sentTo: RECIPIENT,
        dedupeKey: "1d",
        status: "SENT",
      },
      {
        assessmentId,
        type: "REMINDER",
        sentTo: RECIPIENT,
        status: "SENT",
      },
    ]);

    expect(sevenDay).toBe(
      JSON.stringify([assessmentId, "REMINDER", RECIPIENT, null, "7d", "SENT"]),
    );
    expect(oneDay).toBeUndefined();
    expect(untagged).toBeUndefined();
  });
});
