import { describe, expect, it } from "vitest";

import {
  trustCenterBadgeSchema,
  trustCenterSubprocessorSchema,
} from "@/lib/schemas/trust-center";

describe("trust center URL schemas", () => {
  it("accepts empty, whitespace-only, and upper-case HTTPS URLs", () => {
    expect(
      trustCenterBadgeSchema.parse({ title: "Badge", externalUrl: "" })
        .externalUrl,
    ).toBe("");
    expect(
      trustCenterBadgeSchema.parse({ title: "Badge", externalUrl: "   " })
        .externalUrl,
    ).toBe("");
    expect(
      trustCenterBadgeSchema.parse({
        title: "Badge",
        externalUrl: "  HTTPS://example.test/report  ",
      }).externalUrl,
    ).toBe("HTTPS://example.test/report");
    expect(
      trustCenterSubprocessorSchema.parse({
        name: "Subprocessor",
        websiteUrl: "http://example.test",
      }).websiteUrl,
    ).toBe("http://example.test");
  });

  it("rejects non-http schemes and overlong URLs", () => {
    for (const badUrl of [
      "javascript:alert(1)",
      "ftp://example.test",
      "data:text/html,hi",
      "https://example.test/" + "a".repeat(2049),
    ]) {
      expect(
        trustCenterBadgeSchema.safeParse({
          title: "Badge",
          externalUrl: badUrl,
        }).success,
      ).toBe(false);
      expect(
        trustCenterSubprocessorSchema.safeParse({
          name: "Subprocessor",
          websiteUrl: badUrl,
        }).success,
      ).toBe(false);
    }
  });
});
