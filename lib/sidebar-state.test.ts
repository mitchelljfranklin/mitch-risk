import { describe, expect, it } from "vitest";

import { parseSidebarOpenCookie } from "@/lib/sidebar-state";

describe("parseSidebarOpenCookie", () => {
  it("defaults to open when the cookie is absent or unrecognised", () => {
    expect(parseSidebarOpenCookie(undefined)).toBe(true);
    expect(parseSidebarOpenCookie("")).toBe(true);
    expect(parseSidebarOpenCookie("true")).toBe(true);
    expect(parseSidebarOpenCookie("something-else")).toBe(true);
  });

  it("returns collapsed only for an explicit false value", () => {
    expect(parseSidebarOpenCookie("false")).toBe(false);
  });
});
