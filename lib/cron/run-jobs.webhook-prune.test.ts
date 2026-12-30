import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findActiveAssessments: vi.fn(),
  deleteTriggers: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    assessment: { findMany: mocks.findActiveAssessments },
    webhookTrigger: { deleteMany: mocks.deleteTriggers },
  },
}));

import { pruneWebhookTriggersBefore } from "@/lib/cron/run-jobs";

describe("pruneWebhookTriggersBefore", () => {
  beforeEach(() => {
    mocks.findActiveAssessments.mockReset();
    mocks.deleteTriggers.mockReset();
    mocks.deleteTriggers.mockResolvedValue({ count: 1 });
  });

  it("deletes old overdue triggers when there are no active assessments", async () => {
    const cutoff = new Date("2026-01-01T00:00:00.000Z");
    mocks.findActiveAssessments.mockResolvedValueOnce([]);

    await expect(pruneWebhookTriggersBefore(cutoff)).resolves.toBe(1);
    expect(mocks.deleteTriggers).toHaveBeenCalledWith({
      where: { createdAt: { lt: cutoff } },
    });
  });

  it("retains active overdue triggers while pruning inactive and non-overdue ones", async () => {
    const cutoff = new Date("2026-01-01T00:00:00.000Z");
    mocks.findActiveAssessments.mockResolvedValueOnce([{ id: "a1" }]);

    await pruneWebhookTriggersBefore(cutoff);
    expect(mocks.deleteTriggers).toHaveBeenCalledWith({
      where: {
        createdAt: { lt: cutoff },
        OR: [
          { event: { not: "ASSESSMENT_OVERDUE" } },
          { entityId: { notIn: ["a1"] } },
        ],
      },
    });
  });
});
