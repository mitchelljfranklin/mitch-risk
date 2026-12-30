import { describe, expect, it } from "vitest";

import { certificationStatus } from "@/lib/schemas/certification";

describe("certificationStatus", () => {
  const now = new Date("2026-09-10T18:00:00.000Z");

  it("treats the expiry date as valid until the end of its UTC day", () => {
    expect(certificationStatus("2026-09-10", now)).toBe("expiring");
    expect(certificationStatus("2026-09-09", now)).toBe("expired");
  });

  it("marks certifications expiring within 30 UTC calendar days", () => {
    expect(certificationStatus("2026-10-10", now)).toBe("expiring");
    expect(certificationStatus("2026-10-11", now)).toBe("valid");
  });
});
