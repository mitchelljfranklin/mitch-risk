import { describe, expect, it } from "vitest";

import { groupResponsibilityActions } from "@/lib/customer-responsibility-grouping";

const action = (
  overrides: Partial<{
    id: string;
    certificationId: string | null;
    certificationName: string | null;
    frameworkName: string;
  }> = {},
) => ({
  id: "action-1",
  certificationId: null as string | null,
  certificationName: null as string | null,
  frameworkName: "ISO 27001",
  ...overrides,
});

describe("groupResponsibilityActions", () => {
  it("groups linked actions by certification and uses the certification name", () => {
    const groups = groupResponsibilityActions([
      action({
        id: "a1",
        certificationId: "cert-1",
        certificationName: "Acme SOC 2",
        frameworkName: "SOC 2",
      }),
      action({
        id: "a2",
        certificationId: "cert-1",
        certificationName: "Acme SOC 2",
        frameworkName: "ISO 27001",
      }),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.certificationName).toBe("Acme SOC 2");
    expect(groups[0]?.key).toBe("certification:cert-1");
    expect(groups[0]?.actions.map((entry) => entry.id)).toEqual(["a1", "a2"]);
  });

  it("separates unlinked actions by framework instead of merging them", () => {
    const groups = groupResponsibilityActions([
      action({ id: "a1", frameworkName: "ISO 27001" }),
      action({ id: "a2", frameworkName: "SOC 2" }),
      action({ id: "a3", frameworkName: "ISO 27001" }),
    ]);
    expect(groups.map((group) => group.certificationName)).toEqual([
      "ISO 27001",
      "SOC 2",
    ]);
    expect(groups[0]?.actions.map((entry) => entry.id)).toEqual(["a1", "a3"]);
    expect(groups[0]?.key).toBe("framework:ISO 27001");
  });
});
