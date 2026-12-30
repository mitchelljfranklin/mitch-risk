import { describe, expect, it } from "vitest";

import {
  redactWebhookUrl,
  webhookEndpointDisplayName,
} from "@/lib/webhook-redaction";

describe("redactWebhookUrl", () => {
  it("keeps only the origin and strips bearer paths, queries, and credentials", () => {
    expect(
      redactWebhookUrl(
        "https://user:password@hooks.example.test:8443/services/T000/B000/secret-token?token=secret#fragment",
      ),
    ).toBe("https://hooks.example.test:8443");
  });

  it("returns a placeholder for malformed URLs", () => {
    expect(redactWebhookUrl("not-a-url")).toBe("[redacted]");
    expect(redactWebhookUrl("")).toBe("[redacted]");
  });
});

describe("webhookEndpointDisplayName", () => {
  it("uses the trimmed endpoint name or a neutral fallback", () => {
    expect(webhookEndpointDisplayName("  Company hook  ")).toBe("Company hook");
    expect(webhookEndpointDisplayName("")).toBe("Unnamed webhook");
    expect(webhookEndpointDisplayName("   ")).toBe("Unnamed webhook");
    expect(webhookEndpointDisplayName(null)).toBe("Unnamed webhook");
  });
});
