import { describe, expect, it } from "vitest";

import nextConfig from "../next.config";
import { securityHeaderConfigEntries } from "@/lib/security-headers";

describe("next.config.ts", () => {
  it("disables the X-Powered-By response header", () => {
    expect(nextConfig.poweredByHeader).toBe(false);
  });

  it("configures baseline security headers for API routes", async () => {
    if (!nextConfig.headers) {
      throw new Error("headers config missing");
    }
    const headerEntries = await nextConfig.headers();
    expect(headerEntries).toEqual([
      {
        source: "/api/:path*",
        headers: securityHeaderConfigEntries(),
      },
    ]);
  });
});
