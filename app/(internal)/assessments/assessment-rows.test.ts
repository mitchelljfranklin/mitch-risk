import { describe, expect, it } from "vitest";

import { toAssessmentRows } from "./assessment-rows";

describe("toAssessmentRows", () => {
  it("maps list rows and reads progress from the lookup", () => {
    const rows = toAssessmentRows(
      [
        {
          id: "assessment-1",
          title: "Security review",
          status: "SENT",
          score: 82,
          dueDate: new Date("2026-01-05T00:00:00.000Z"),
          vendorId: "vendor-1",
          vendor: { name: "Acme", tier: "HIGH" },
          template: { name: "Core", version: 3 },
          _count: { questions: 12 },
        },
        {
          id: "assessment-2",
          title: "Draft review",
          status: "DRAFT",
          score: null,
          dueDate: null,
          vendorId: "vendor-2",
          vendor: { name: "Globex", tier: null },
          template: null,
          _count: { questions: 2 },
        },
      ],
      new Map([["assessment-1", { percent: 40 }]]),
    );

    expect(rows[0]).toEqual({
      id: "assessment-1",
      title: "Security review",
      status: "SENT",
      progress: 40,
      score: 82,
      dueDate: "2026-01-05T00:00:00.000Z",
      vendorId: "vendor-1",
      vendorName: "Acme",
      vendorTier: "HIGH",
      templateName: "Core",
      templateVersion: 3,
      questionCount: 12,
    });
    expect(rows[1]).toEqual({
      id: "assessment-2",
      title: "Draft review",
      status: "DRAFT",
      progress: 0,
      score: null,
      dueDate: null,
      vendorId: "vendor-2",
      vendorName: "Globex",
      vendorTier: null,
      templateName: null,
      templateVersion: null,
      questionCount: 2,
    });
  });

  it("hides the vendor tier when the caller lacks vendors:view", () => {
    const rows = toAssessmentRows(
      [
        {
          id: "assessment-1",
          title: "Security review",
          status: "SENT",
          score: 82,
          dueDate: new Date("2026-01-05T00:00:00.000Z"),
          vendorId: "vendor-1",
          vendor: { name: "Acme", tier: "HIGH" },
          template: null,
          _count: { questions: 1 },
        },
      ],
      new Map(),
      { includeVendorTier: false },
    );
    expect(rows[0].vendorTier).toBeNull();
  });
});
