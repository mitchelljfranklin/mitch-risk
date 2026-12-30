import { afterEach, describe, expect, it, vi } from "vitest";

import {
  buildBackParam,
  buildFilterQueryString,
  filterQueryDiffers,
  replaceFilterQuery,
  resolveBackHref,
  resolveTab,
} from "@/lib/nav";

describe("buildBackParam", () => {
  it("encodes a full return path with only the given keys", () => {
    const param = buildBackParam(
      "/vendors",
      { query: "aws", tier: "HIGH", sort: "name", page: "2", ignored: "x" },
      ["query", "tier", "sort", "page"],
    );
    expect(param).toBe(
      `?back=${encodeURIComponent("/vendors?query=aws&tier=HIGH&sort=name&page=2")}`,
    );
  });

  it("omits empty values and returns the bare path when no filters", () => {
    const param = buildBackParam("/assessments", { query: "" }, ["query"]);
    expect(param).toBe(`?back=${encodeURIComponent("/assessments")}`);
  });

  it("round-trips through a single decode", () => {
    const param = buildBackParam(
      "/risk-register",
      { status: "OPEN", vendorId: "v1" },
      ["status", "vendorId"],
    );
    const decoded = decodeURIComponent(param.slice("?back=".length));
    expect(decoded).toBe("/risk-register?status=OPEN&vendorId=v1");
  });
});

describe("resolveBackHref", () => {
  it("returns the back value when it matches the prefix", () => {
    expect(resolveBackHref("/vendors?query=aws", "/vendors", "/vendors")).toBe(
      "/vendors?query=aws",
    );
  });

  it("returns the exact prefix when back equals it", () => {
    expect(resolveBackHref("/vendors", "/vendors", "/vendors")).toBe(
      "/vendors",
    );
  });

  it("returns the fallback for a foreign source", () => {
    expect(
      resolveBackHref("/risk-register?status=OPEN", "/vendors", "/vendors"),
    ).toBe("/vendors");
    expect(
      resolveBackHref("/assessments?vendorId=v1", "/vendors", "/vendors"),
    ).toBe("/vendors");
  });

  it("does not accept a prefix that shares a boundary (e.g. /vendors-evil)", () => {
    expect(resolveBackHref("/vendors-evil", "/vendors", "/vendors")).toBe(
      "/vendors",
    );
  });

  it("returns the fallback for an undefined back", () => {
    expect(resolveBackHref(undefined, "/vendors", "/vendors")).toBe("/vendors");
  });
});

describe("resolveTab", () => {
  const allowed = ["overview", "compliance", "findings", "assessments"];

  it("returns a valid raw tab", () => {
    expect(resolveTab("compliance", allowed, "overview")).toBe("compliance");
  });

  it("falls back for an invalid tab", () => {
    expect(resolveTab("bogus", allowed, "overview")).toBe("overview");
  });

  it("falls back for a null tab", () => {
    expect(resolveTab(null, allowed, "overview")).toBe("overview");
  });
});

describe("buildFilterQueryString", () => {
  it("keeps only set values and joins them", () => {
    expect(
      buildFilterQueryString({
        action: "LOGIN",
        userId: undefined,
        fromDate: "",
        toDate: "2026-08-01",
      }),
    ).toBe("action=LOGIN&toDate=2026-08-01");
  });

  it("returns an empty string when nothing is set", () => {
    expect(buildFilterQueryString({ status: undefined, recipient: "" })).toBe(
      "",
    );
  });

  it("encodes values that need it", () => {
    expect(buildFilterQueryString({ recipient: "a@b.com" })).toBe(
      `recipient=${encodeURIComponent("a@b.com")}`,
    );
  });
});

describe("filterQueryDiffers", () => {
  it("detects parsed values that differ from raw query values", () => {
    expect(
      filterQueryDiffers(
        {
          fromDate: "2026-02-31",
          toDate: "2026-03-01",
          auditPageSize: "37",
          auditPage: "2",
          unrelated: "keep",
        },
        {
          fromDate: "",
          toDate: "2026-03-01",
          auditPageSize: undefined,
          auditPage: "2",
        },
      ),
    ).toBe(true);
  });

  it("treats null, undefined, and empty values as equivalent", () => {
    expect(
      filterQueryDiffers(
        { action: null, fromDate: undefined, toDate: "" },
        { action: "", fromDate: undefined, toDate: "" },
      ),
    ).toBe(false);
  });

  it("detects whitespace or default values that should be omitted", () => {
    expect(
      filterQueryDiffers(
        { recipient: "  ops@example.test  ", emailLogPageSize: "10" },
        { recipient: "ops@example.test", emailLogPageSize: undefined },
      ),
    ).toBe(true);
  });
});

describe("replaceFilterQuery", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function mockWindow(search: string, pathname = "/assessments") {
    const replaceState = vi.fn();
    vi.stubGlobal("window", {
      location: { search, pathname },
      history: { replaceState },
    });
    return replaceState;
  }

  it("sets values, deletes empty ones and removes listed params", () => {
    const replaceState = mockWindow("?query=old&keep=1&overdue=1&status=OPEN");
    replaceFilterQuery(
      { query: "new", status: "", sort: undefined },
      { page: 2, remove: ["overdue"] },
    );

    expect(replaceState).toHaveBeenCalledWith(
      null,
      "",
      "/assessments?query=new&keep=1&page=2",
    );
  });

  it("drops the default page and honours a custom page param", () => {
    const replaceState = mockWindow("?auditPage=4", "/admin/audit");
    replaceFilterQuery(
      { action: "LOGIN" },
      { page: 1, pageParam: "auditPage" },
    );
    expect(replaceState).toHaveBeenLastCalledWith(
      null,
      "",
      "/admin/audit?action=LOGIN",
    );

    replaceFilterQuery(
      { action: "LOGIN" },
      { page: 3, pageParam: "auditPage" },
    );
    expect(replaceState).toHaveBeenLastCalledWith(
      null,
      "",
      "/admin/audit?auditPage=3&action=LOGIN",
    );
  });

  it("writes a bare pathname when all filters are empty", () => {
    const replaceState = mockWindow("?status=OPEN");
    replaceFilterQuery({ status: "" });
    expect(replaceState).toHaveBeenCalledWith(null, "", "/assessments");
  });
});
