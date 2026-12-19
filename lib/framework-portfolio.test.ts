import { describe, expect, it } from "vitest";

import {
  aggregateFrameworkPortfolioCompliance,
  selectLatestAssessmentPerVendor,
} from "@/lib/framework-portfolio";

describe("aggregateFrameworkPortfolioCompliance", () => {
  const frameworks = [
    { id: "f1", name: "ISO 27001", version: "2022" },
    { id: "f2", name: "Empty Framework", version: "1" },
  ];
  const controls = [
    {
      id: "c1",
      frameworkId: "f1",
      code: "A.1",
      title: "Control one",
      domain: "Domain A",
    },
    {
      id: "c2",
      frameworkId: "f1",
      code: "A.2",
      title: "Control two",
      domain: "Domain A",
    },
    {
      id: "c3",
      frameworkId: "f1",
      code: "B.1",
      title: "Unmapped control",
      domain: "Domain B",
    },
  ];
  const mappedControlIds = new Set(["c1", "c2"]);

  it("aggregates vendor compliance, ignores N/A, and reports gaps", () => {
    const summaries = aggregateFrameworkPortfolioCompliance(
      frameworks,
      controls,
      mappedControlIds,
      [
        {
          vendorId: "v1",
          questions: [
            {
              controlIds: ["c1"],
              response: { isCompliant: true, isNotApplicable: false },
            },
            {
              controlIds: ["c2"],
              response: { isCompliant: false, isNotApplicable: false },
            },
            {
              controlIds: ["c3"],
              response: { isCompliant: true, isNotApplicable: true },
            },
          ],
        },
        {
          vendorId: "v2",
          questions: [
            {
              controlIds: ["c1"],
              response: { isCompliant: false, isNotApplicable: false },
            },
            {
              controlIds: ["c2"],
              response: { isCompliant: true, isNotApplicable: false },
            },
          ],
        },
      ],
    );

    expect(summaries).toHaveLength(2);
    const iso = summaries[0]!;
    expect(iso.totalControlCount).toBe(3);
    expect(iso.mappedControlCount).toBe(2);
    expect(iso.gapControlCount).toBe(1);
    expect(iso.assessedControlCount).toBe(2);
    expect(iso.compliantCount).toBe(2);
    expect(iso.nonCompliantCount).toBe(2);
    expect(iso.ratio).toBeCloseTo(0.5);
    expect(iso.domains.map((domain) => domain.domain)).toEqual([
      "Domain A",
      "Domain B",
    ]);
    const domainA = iso.domains[0]!;
    expect(domainA.controlCount).toBe(2);
    expect(domainA.assessedControlCount).toBe(2);
    expect(domainA.ratio).toBeCloseTo(0.5);
    const unmapped = domainA.controls.find((control) => control.id === "c2");
    expect(unmapped?.mapped).toBe(true);
    const domainB = iso.domains[1]!;
    expect(domainB.gapControlCount).toBe(1);
    expect(domainB.ratio).toBeNull();
    expect(domainB.controls[0]?.assessedVendorCount).toBe(0);

    expect(summaries[1]?.totalControlCount).toBe(0);
    expect(summaries[1]?.ratio).toBeNull();
  });

  it("treats a non-compliant response as dominant for the same vendor and control", () => {
    const summaries = aggregateFrameworkPortfolioCompliance(
      [frameworks[0]!],
      [controls[0]!],
      mappedControlIds,
      [
        {
          vendorId: "v1",
          questions: [
            {
              controlIds: ["c1"],
              response: { isCompliant: true, isNotApplicable: false },
            },
            {
              controlIds: ["c1"],
              response: { isCompliant: false, isNotApplicable: false },
            },
            {
              controlIds: ["c1"],
              response: { isCompliant: true, isNotApplicable: false },
            },
          ],
        },
      ],
    );

    const control = summaries[0]?.domains[0]?.controls[0];
    expect(control?.compliantVendorCount).toBe(0);
    expect(control?.nonCompliantVendorCount).toBe(1);
    expect(control?.ratio).toBe(0);
  });

  it("ignores historical responses for controls that are not currently mapped", () => {
    const summaries = aggregateFrameworkPortfolioCompliance(
      [frameworks[0]!],
      [controls[2]!],
      new Set(),
      [
        {
          vendorId: "v1",
          questions: [
            {
              controlIds: ["c3"],
              response: { isCompliant: true, isNotApplicable: false },
            },
          ],
        },
      ],
    );
    const control = summaries[0]?.domains[0]?.controls[0];
    expect(control?.mapped).toBe(false);
    expect(control?.assessedVendorCount).toBe(0);
    expect(control?.ratio).toBeNull();
    expect(summaries[0]?.ratio).toBeNull();
  });

  it("selects the latest assessment by submission time rather than creation time", () => {
    const assessments = [
      {
        id: "a1",
        vendorId: "v1",
        createdAt: new Date("2026-01-01T00:00:00Z"),
        submittedAt: new Date("2026-03-01T00:00:00Z"),
      },
      {
        id: "a2",
        vendorId: "v1",
        createdAt: new Date("2026-02-01T00:00:00Z"),
        submittedAt: new Date("2026-02-15T00:00:00Z"),
      },
      {
        id: "a3",
        vendorId: "v2",
        createdAt: new Date("2026-01-10T00:00:00Z"),
      },
    ];
    const latest = selectLatestAssessmentPerVendor(assessments);
    expect(latest.map((entry) => entry.id).sort()).toEqual(["a1", "a3"]);
  });

  it("falls back to completedAt then createdAt and breaks ties deterministically", () => {
    const assessments = [
      {
        id: "a1",
        vendorId: "v1",
        createdAt: new Date("2026-01-01T00:00:00Z"),
        completedAt: new Date("2026-04-01T00:00:00Z"),
      },
      {
        id: "a2",
        vendorId: "v1",
        createdAt: new Date("2026-05-01T00:00:00Z"),
        completedAt: new Date("2026-04-01T00:00:00Z"),
      },
      {
        id: "a3",
        vendorId: "v2",
        createdAt: new Date("2026-02-01T00:00:00Z"),
      },
    ];
    const latest = selectLatestAssessmentPerVendor(assessments);
    expect(latest.find((entry) => entry.vendorId === "v1")?.id).toBe("a2");
    expect(latest.find((entry) => entry.vendorId === "v2")?.id).toBe("a3");
  });
});
