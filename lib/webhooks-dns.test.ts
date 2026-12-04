import { beforeEach, describe, expect, it, vi } from "vitest";

const lookupMock = vi.hoisted(() => vi.fn());

vi.mock("node:dns/promises", () => ({
  lookup: lookupMock,
}));

import { validateWebhookTargetWithDns } from "@/lib/webhooks";

beforeEach(() => {
  lookupMock.mockReset();
});

describe("validateWebhookTargetWithDns", () => {
  it("accepts a hostname whose every resolved address is public", async () => {
    lookupMock.mockResolvedValue([{ address: "8.8.8.8", family: 4 }]);
    await expect(
      validateWebhookTargetWithDns("https://example.com/hook"),
    ).resolves.toEqual({ ok: true });
  });

  it("rejects a hostname that resolves to a private address", async () => {
    lookupMock.mockResolvedValue([{ address: "10.0.0.5", family: 4 }]);
    await expect(
      validateWebhookTargetWithDns("https://example.com/hook"),
    ).resolves.toMatchObject({ ok: false, code: "publicOnly" });
  });

  it("rejects a hostname with any private address in its resolution set", async () => {
    lookupMock.mockResolvedValue([
      { address: "8.8.8.8", family: 4 },
      { address: "192.168.1.10", family: 4 },
    ]);
    await expect(
      validateWebhookTargetWithDns("https://example.com/hook"),
    ).resolves.toMatchObject({ ok: false, code: "publicOnly" });
  });

  it("rejects a hostname that cannot be resolved", async () => {
    lookupMock.mockRejectedValue(new Error("ENOTFOUND"));
    await expect(
      validateWebhookTargetWithDns("https://example.com/hook"),
    ).resolves.toMatchObject({ ok: false, code: "publicOnly" });
  });

  it("does not resolve a literal public IP address", async () => {
    await expect(
      validateWebhookTargetWithDns("https://8.8.8.8/hook"),
    ).resolves.toEqual({ ok: true });
    expect(lookupMock).not.toHaveBeenCalled();
  });
});
