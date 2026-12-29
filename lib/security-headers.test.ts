import { describe, expect, it } from "vitest";

import {
  BASELINE_SECURITY_HEADERS,
  securityHeaderConfigEntries,
} from "@/lib/security-headers";

describe("baseline security headers", () => {
  it("defines the hardened baseline header set", () => {
    expect(BASELINE_SECURITY_HEADERS).toEqual({
      "x-frame-options": "DENY",
      "referrer-policy": "strict-origin-when-cross-origin",
      "x-content-type-options": "nosniff",
      "permissions-policy":
        "camera=(), microphone=(), geolocation=(), browsing-topics=()",
    });
  });

  it("converts the baseline into Next config header entries", () => {
    expect(securityHeaderConfigEntries()).toEqual([
      { key: "x-frame-options", value: "DENY" },
      {
        key: "referrer-policy",
        value: "strict-origin-when-cross-origin",
      },
      { key: "x-content-type-options", value: "nosniff" },
      {
        key: "permissions-policy",
        value: "camera=(), microphone=(), geolocation=(), browsing-topics=()",
      },
    ]);
  });
});
