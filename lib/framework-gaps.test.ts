import { describe, expect, it } from "vitest";

import { computeFrameworkGaps } from "@/lib/framework-gaps";

const frameworks = [
  { id: "f1", name: "Framework One", version: "2026" },
  { id: "f2", name: "Framework Two", version: "" },
];

const controls = [
  {
    id: "c1",
    frameworkId: "f1",
    code: "A.1",
    title: "First control",
    domain: "Access",
  },
  {
    id: "c2",
    frameworkId: "f1",
    code: "A.2",
    title: "Second control",
    domain: "Access",
  },
  {
    id: "c3",
    frameworkId: "f2",
    code: "B.1",
    title: "Third control",
    domain: "People",
  },
];

describe("computeFrameworkGaps", () => {
  it("groups controls by framework and reports mapped totals", () => {
    const gaps = computeFrameworkGaps(
      frameworks,
      controls,
      new Set(["c1", "c3"]),
    );

    expect(gaps).toEqual([
      {
        frameworkId: "f1",
        frameworkName: "Framework One",
        frameworkVersion: "2026",
        total: 2,
        mapped: 1,
        unmapped: [controls[1]],
      },
      {
        frameworkId: "f2",
        frameworkName: "Framework Two",
        frameworkVersion: "",
        total: 1,
        mapped: 1,
        unmapped: [],
      },
    ]);
  });

  it("returns an empty gap for a framework without controls", () => {
    const gaps = computeFrameworkGaps(
      [{ id: "empty", name: "Empty", version: "" }],
      controls,
      new Set(),
    );

    expect(gaps).toEqual([
      {
        frameworkId: "empty",
        frameworkName: "Empty",
        frameworkVersion: "",
        total: 0,
        mapped: 0,
        unmapped: [],
      },
    ]);
  });
});
