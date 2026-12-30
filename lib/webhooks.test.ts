import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const findManyMock = vi.fn();
const fetchPinnedHttpsMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/prisma", () => ({
  prisma: {
    webhookEndpoint: {
      findMany: (...args: unknown[]) => findManyMock(...args),
    },
  },
}));

vi.mock("@/lib/public-fetch", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/public-fetch")>();
  return {
    ...actual,
    fetchPinnedHttps: fetchPinnedHttpsMock,
  };
});

import { encryptWebhookSecret } from "@/lib/webhook-crypto";
import {
  canManageWebhookData,
  dispatchWebhook,
  validateWebhookTarget,
  WEBHOOK_EVENT_VALUES,
  WEBHOOK_PLATFORM_VALUES,
} from "@/lib/webhooks";

type CapturedRequest = {
  url: string;
  headers: Record<string, string>;
  body: string;
};

let fetchCalls: CapturedRequest[];

beforeEach(() => {
  fetchCalls = [];
  fetchPinnedHttpsMock.mockReset();
  fetchPinnedHttpsMock.mockImplementation(
    async (
      target: { url: URL },
      options: {
        method?: string;
        headers?: Record<string, string>;
        body?: string;
      },
    ) => {
      fetchCalls.push({
        url: target.url.href,
        headers: options.headers ?? {},
        body: String(options.body ?? ""),
      });
      return {
        ok: true,
        status: 200,
        headers: new Headers(),
        body: Buffer.alloc(0),
      };
    },
  );
  findManyMock.mockReset();
});

function enableEndpoints(
  endpoints: { platform: string; secret?: string; url?: string }[],
) {
  findManyMock.mockResolvedValue(
    endpoints.map((endpoint, index) => ({
      id: `wh-${index}`,
      name: "",
      url: endpoint.url ?? `https://hooks.example.test/${index}`,
      secret: encryptWebhookSecret(endpoint.secret ?? "shared-secret-123"),
      events: ["ASSESSMENT_SUBMITTED"],
      enabled: true,
      platform: endpoint.platform,
    })),
  );
}

describe("canManageWebhookData", () => {
  it("requires both vendor and assessment read access", () => {
    expect(canManageWebhookData(["vendors:view"])).toBe(false);
    expect(canManageWebhookData(["assessments:view"])).toBe(false);
    expect(canManageWebhookData(["vendors:view", "assessments:view"])).toBe(
      true,
    );
  });
});

describe("validateWebhookTarget", () => {
  it("accepts public HTTPS URLs", () => {
    expect(validateWebhookTarget("https://hooks.example.test/x")).toEqual({
      ok: true,
    });
  });

  it("rejects non-HTTPS schemes", () => {
    const result = validateWebhookTarget("http://hooks.example.test/x");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toMatch(/HTTPS/i);
  });

  it.each([
    "https://localhost/hook",
    "https://localhost./hook",
    "https://127.0.0.1/hook",
    "http://10.1.2.3/hook",
    "https://192.168.0.5/hook",
    "https://172.16.4.4/hook",
    "https://172.31.255.1/hook",
    "https://169.254.169.254/latest/meta-data",
    "https://[::1]/hook",
    "https://[::ffff:127.0.0.1]/hook",
    "https://[::ffff:192.168.1.1]/hook",
    "https://100.64.0.1/hook",
    "https://192.0.2.1/hook",
    "https://224.0.0.1/hook",
    "https://fd00::1/hook",
    "https://fe80::1/hook",
    "https://my-service.internal/hook",
  ])("blocks internal target %s", (url) => {
    expect(validateWebhookTarget(url).ok).toBe(false);
  });

  it("rejects malformed URLs", () => {
    expect(validateWebhookTarget("not-a-url").ok).toBe(false);
  });

  it("keeps the runtime enum lists in sync with the schema enums", () => {
    expect(WEBHOOK_EVENT_VALUES).toHaveLength(5);
    expect(WEBHOOK_PLATFORM_VALUES).toHaveLength(4);
  });
});

describe("dispatchWebhook", () => {
  const payload = {
    assessmentTitle: "Annual review",
    vendorName: null as unknown,
  };

  beforeEach(() => {
    payload.vendorName = null;
  });

  it("signs GENERIC payloads with the shared secret and ships the event envelope", async () => {
    enableEndpoints([{ platform: "GENERIC", secret: "shared-secret-123" }]);
    await dispatchWebhook("ASSESSMENT_SUBMITTED", payload);

    expect(fetchCalls).toHaveLength(1);
    const request = fetchCalls[0]!;
    const expectedDigest = createHmac("sha256", "shared-secret-123")
      .update(request.body)
      .digest("hex");
    expect(request.headers["X-MitchRisk-Signature"]).toBe(
      `sha256=${expectedDigest}`,
    );
    expect(request.headers["X-MitchRisk-Event"]).toBe("ASSESSMENT_SUBMITTED");

    const body = JSON.parse(request.body) as {
      event: string;
      timestamp: string;
      data: Record<string, unknown>;
    };
    expect(body.event).toBe("ASSESSMENT_SUBMITTED");
    expect(body.timestamp).toBeTruthy();
    expect(body.data.assessmentTitle).toBe("Annual review");
  });

  it("signs with legacy plaintext secrets for backwards compatibility", async () => {
    findManyMock.mockResolvedValue([
      {
        id: "wh-legacy",
        name: "",
        url: "https://hooks.example.test/legacy",
        secret: "legacy-plaintext-secret",
        events: ["ASSESSMENT_SUBMITTED"],
        enabled: true,
        platform: "GENERIC",
      },
    ]);
    await dispatchWebhook("ASSESSMENT_SUBMITTED", payload);

    expect(fetchCalls).toHaveLength(1);
    const expectedDigest = createHmac("sha256", "legacy-plaintext-secret")
      .update(fetchCalls[0]!.body)
      .digest("hex");
    expect(fetchCalls[0]!.headers["X-MitchRisk-Signature"]).toBe(
      `sha256=${expectedDigest}`,
    );
  });

  it("skips generic delivery when the stored secret cannot be decrypted", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    findManyMock.mockResolvedValue([
      {
        id: "wh-bad",
        name: "",
        url: "https://hooks.example.test/bad",
        secret:
          encryptWebhookSecret("secret").split(":").slice(0, 2).join(":") +
          ":AAAA",
        events: ["ASSESSMENT_SUBMITTED"],
        enabled: true,
        platform: "GENERIC",
      },
    ]);
    try {
      const result = await dispatchWebhook("ASSESSMENT_SUBMITTED", payload);
      expect(fetchCalls).toHaveLength(0);
      expect(result).toEqual({
        attempted: 1,
        delivered: 0,
        failed: 1,
        firstError: "webhook signing secret could not be decrypted",
      });
      expect(consoleError).toHaveBeenCalledWith(
        expect.stringContaining("unreadable signing secret"),
      );
    } finally {
      consoleError.mockRestore();
    }
  });

  it("never sends signature headers to chat platforms", async () => {
    enableEndpoints([{ platform: "SLACK" }]);
    await dispatchWebhook("ASSESSMENT_SUBMITTED", payload);

    expect(fetchCalls[0]!.headers["X-MitchRisk-Signature"]).toBeUndefined();
    const body = JSON.parse(fetchCalls[0]!.body) as { blocks: unknown[] };
    expect(Array.isArray(body.blocks)).toBe(true);
    // Nulls are filtered and camelCase keys become human labels.
    const serialised = fetchCalls[0]!.body;
    expect(serialised).toContain("Assessment Title");
    expect(serialised).not.toContain("vendorName");
  });

  it("formats Microsoft Teams adaptive cards and Discord embeds", async () => {
    enableEndpoints([{ platform: "MICROSOFT_TEAMS" }, { platform: "DISCORD" }]);
    await dispatchWebhook("FINDING_RESOLVED", { findingTitle: "Patch VPN" });

    const teams = JSON.parse(fetchCalls[0]!.body) as {
      attachments: [{ content: { type: string; body: { type: string }[] } }];
    };
    expect(teams.attachments[0].content.type).toBe("AdaptiveCard");

    const discord = JSON.parse(fetchCalls[1]!.body) as {
      embeds: [{ title: string; fields: { name: string }[] }];
    };
    expect(discord.embeds[0].title).toContain("Finding resolved");
    expect(discord.embeds[0].fields[0].name).toBe("Finding Title");
  });

  it("redacts bearer tokens from webhook failure logs", async () => {
    const secretToken = "super-secret-webhook-token";
    enableEndpoints([
      {
        platform: "GENERIC",
        url: `https://hooks.example.test/services/T000/B000/${secretToken}?token=${secretToken}`,
      },
    ]);
    fetchPinnedHttpsMock.mockResolvedValue({ ok: false, reason: "network" });
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    const consoleWarn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const result = await dispatchWebhook("ASSESSMENT_SUBMITTED", payload);
      expect(result).toEqual({
        attempted: 1,
        delivered: 0,
        failed: 1,
        firstError: "webhook transport failed (network)",
      });
      expect(result.firstError).not.toContain(secretToken);

      const loggedMessages = [
        ...consoleError.mock.calls.flat(),
        ...consoleWarn.mock.calls.flat(),
      ].map(String);
      expect(loggedMessages.length).toBeGreaterThan(0);
      for (const message of loggedMessages) {
        expect(message).toContain("https://hooks.example.test");
        expect(message).not.toContain(secretToken);
        expect(message).not.toContain("/services/");
      }
    } finally {
      consoleError.mockRestore();
      consoleWarn.mockRestore();
    }
  });

  it("continues to later endpoints when an earlier delivery fails", async () => {
    enableEndpoints([
      { platform: "GENERIC", url: "https://first.example.test/hook" },
      { platform: "GENERIC", url: "https://second.example.test/hook" },
    ]);

    fetchPinnedHttpsMock.mockImplementation(async (target: { url: URL }) => {
      if (target.url.href.includes("first")) {
        return { ok: false, reason: "network" };
      }
      fetchCalls.push({
        url: target.url.href,
        headers: {},
        body: "",
      });
      return {
        ok: true,
        status: 200,
        headers: new Headers(),
        body: Buffer.alloc(0),
      };
    });

    const result = await dispatchWebhook("ASSESSMENT_SUBMITTED", payload);

    expect(fetchCalls.map((call) => call.url)).toEqual([
      "https://second.example.test/hook",
    ]);
    expect(result).toEqual({
      attempted: 2,
      delivered: 1,
      failed: 1,
      firstError: "webhook transport failed (network)",
    });
  });

  it("reports non-2xx deliveries as failures with their HTTP status", async () => {
    enableEndpoints([{ platform: "SLACK" }]);
    fetchPinnedHttpsMock.mockResolvedValue({
      ok: true,
      status: 503,
      headers: new Headers(),
      body: Buffer.alloc(0),
    });

    const result = await dispatchWebhook("ASSESSMENT_SUBMITTED", payload);

    expect(result).toEqual({
      attempted: 1,
      delivered: 0,
      failed: 1,
      firstError: "webhook delivery returned HTTP 503",
    });
  });
});
