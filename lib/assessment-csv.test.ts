import { describe, expect, it } from "vitest";

import { buildAssessmentCsv } from "@/lib/assessment-csv";

describe("buildAssessmentCsv", () => {
  it("exports recurrence labels and formatted next-run dates", () => {
    const csv = buildAssessmentCsv([
      {
        id: "a1",
        title: "Annual review",
        vendorName: "Acme",
        vendorTier: "HIGH",
        status: "COMPLETED",
        progressPercent: 100,
        score: 0.85,
        dueDate: "2026-06-30",
        templateName: "Core",
        templateVersion: 2,
        reviewerName: "Alex",
        recurrence: "ANNUAL",
        nextRunAt: "2027-06-15",
      },
      {
        id: "a2",
        title: "One-off",
        vendorName: "Beta",
        vendorTier: null,
        status: "DRAFT",
        progressPercent: 0,
        score: null,
        dueDate: null,
        templateName: null,
        templateVersion: null,
        reviewerName: null,
        recurrence: null,
        nextRunAt: null,
      },
    ]);

    const [header, firstRow, secondRow] = csv.split("\n");
    expect(header).toBe(
      '"id","title","vendor","vendorTier","status","progressPercent","scorePercent","dueDate","template","templateVersion","reviewer","recurrence","nextRunAt"',
    );
    expect(firstRow).toContain('"Completed","100","85","2026-06-30"');
    expect(firstRow).toContain('"Alex","Annual","2027-06-15"');
    expect(secondRow?.endsWith(',"",""')).toBe(true);
  });
});
