import { describe, expect, it } from "vitest";

import { resolvePageWidth } from "@/lib/page-width";

describe("page width resolution", () => {
  it("keeps ordinary routes constrained when the setting is constrained", () => {
    expect(resolvePageWidth("constrained", "/admin/general")).toBe(
      "constrained",
    );
    expect(resolvePageWidth("constrained", "/profile")).toBe("constrained");
  });

  it("applies the wide minimum to dense routes when constrained", () => {
    expect(resolvePageWidth("constrained", "/admin/audit")).toBe("wide");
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
    expect(resolvePageWidth("wide", "/admin/general")).toBe("wide");
    expect(resolvePageWidth("full", "/admin/general")).toBe("full");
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
