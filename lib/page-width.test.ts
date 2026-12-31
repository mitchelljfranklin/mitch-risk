import { describe, expect, it } from "vitest";

import { resolvePageWidth } from "@/lib/page-width";

describe("page width resolution", () => {
  it("keeps ordinary routes constrained when the setting is constrained", () => {
    expect(resolvePageWidth("constrained", "/profile")).toBe("constrained");
  });

  it("applies the wide minimum to dense routes when constrained", () => {
    expect(resolvePageWidth("constrained", "/vendors/abc")).toBe("wide");
    expect(resolvePageWidth("constrained", "/vendors/abc/edit")).toBe("wide");
    expect(resolvePageWidth("constrained", "/templates/new")).toBe("wide");
    expect(resolvePageWidth("constrained", "/self-assessment/new")).toBe(
      "wide",
    );
    expect(resolvePageWidth("constrained", "/trust-center")).toBe("wide");
  });

  it("does not treat a similarly prefixed route as dense", () => {
    expect(resolvePageWidth("constrained", "/vendors-archive")).toBe(
      "constrained",
    );
  });

  it("honours wide and full globally", () => {
    expect(resolvePageWidth("wide", "/profile")).toBe("wide");
    expect(resolvePageWidth("full", "/profile")).toBe("full");
  });

  it("always makes the admin area full width", () => {
    for (const setting of ["constrained", "wide", "full"] as const) {
      expect(resolvePageWidth(setting, "/admin")).toBe("full");
      expect(resolvePageWidth(setting, "/admin/general")).toBe("full");
      expect(resolvePageWidth(setting, "/admin/appearance")).toBe("full");
      expect(resolvePageWidth(setting, "/admin/roles")).toBe("full");
      expect(resolvePageWidth(setting, "/admin/audit")).toBe("full");
      expect(resolvePageWidth(setting, "/admin/users/extra")).toBe("full");
    }
  });

  it("always makes the dashboard full width", () => {
    expect(resolvePageWidth("constrained", "/dashboard")).toBe("full");
    expect(resolvePageWidth("wide", "/dashboard")).toBe("full");
    expect(resolvePageWidth("full", "/dashboard")).toBe("full");
  });

  it("always makes the portfolio overview full width", () => {
    expect(resolvePageWidth("constrained", "/reports/portfolio")).toBe("full");
    expect(resolvePageWidth("wide", "/reports/portfolio")).toBe("full");
    expect(resolvePageWidth("full", "/reports/portfolio")).toBe("full");
  });
});
