import { describe, expect, it } from "vitest";

import {
  ASSESSMENT_STATUS_STYLES,
  FINDING_STATUS_STYLES,
  REVIEW_STATUS_STYLES,
  assessmentSchema,
  assessmentValidationErrorKey,
  isAssessmentOverdue,
} from "@/lib/schemas/assessment";

const past = new Date(Date.now() - 24 * 60 * 60 * 1000);
const future = new Date(Date.now() + 24 * 60 * 60 * 1000);

function validationKeyFor(input: {
  title: string;
  templateId: string;
  dueDate: string;
}): string {
  const result = assessmentSchema.safeParse({
    vendorId: "vendor-1",
    ...input,
    reviewerId: "",
  });
  if (result.success) {
    throw new Error("Expected assessment input to fail validation.");
  }
  return assessmentValidationErrorKey(result.error);
}

describe("assessmentValidationErrorKey", () => {
  it("maps each invalid field to its message key", () => {
    expect(
      validationKeyFor({ title: "   ", templateId: "template-1", dueDate: "" }),
    ).toBe("titleRequired");
    expect(
      validationKeyFor({
        title: "x".repeat(201),
        templateId: "template-1",
        dueDate: "",
      }),
    ).toBe("titleTooLong");
    expect(
      validationKeyFor({ title: "Review", templateId: "", dueDate: "" }),
    ).toBe("templateRequired");
    expect(
      validationKeyFor({
        title: "Review",
        templateId: "template-1",
        dueDate: "not-a-date",
      }),
    ).toBe("invalidDueDate");
  });

  it("requires a vendor", () => {
    const result = assessmentSchema.safeParse({
      vendorId: "",
      title: "Review",
      templateId: "template-1",
      dueDate: "",
      reviewerId: "",
    });
    if (result.success) {
      throw new Error("Expected missing vendor to fail validation.");
    }
    expect(assessmentValidationErrorKey(result.error)).toBe("vendorRequired");
  });
});

describe("status colour styles", () => {
  it("keeps workflow statuses on semantic tokens", () => {
    expect(ASSESSMENT_STATUS_STYLES.DRAFT).toBe(
      "bg-muted text-muted-foreground",
    );
    expect(ASSESSMENT_STATUS_STYLES.SENT).toBe(
      "bg-warning/10 text-warning-text",
    );
    expect(ASSESSMENT_STATUS_STYLES.IN_PROGRESS).toBe(
      "bg-primary/10 text-primary-text",
    );
    expect(ASSESSMENT_STATUS_STYLES.SUBMITTED).toBe(
      "bg-info/10 text-info-text",
    );
    expect(ASSESSMENT_STATUS_STYLES.UNDER_REVIEW).toBe(
      "bg-info/10 text-info-text",
    );
    expect(ASSESSMENT_STATUS_STYLES.COMPLETED).toBe(
      "bg-success/10 text-success-text",
    );
  });

  it("never uses RAG tokens for workflow or finding statuses", () => {
    for (const style of [
      ...Object.values(ASSESSMENT_STATUS_STYLES),
      ...Object.values(REVIEW_STATUS_STYLES),
      ...Object.values(FINDING_STATUS_STYLES),
    ]) {
      expect(style).not.toContain("rag-");
    }
  });

  it("maps review answer statuses consistently", () => {
    expect(REVIEW_STATUS_STYLES.APPROVED).toBe(
      "bg-success/10 text-success-text",
    );
    expect(REVIEW_STATUS_STYLES.CLARIFICATION_REQUESTED).toBe(
      "bg-info/10 text-info-text",
    );
    expect(REVIEW_STATUS_STYLES.PENDING).toBe(
      "bg-warning/10 text-warning-text",
    );
    expect(REVIEW_STATUS_STYLES.UNANSWERED).toBe(
      "bg-muted text-muted-foreground",
    );
    expect(REVIEW_STATUS_STYLES.NOT_APPLICABLE).toBe(
      "bg-muted text-muted-foreground",
    );
  });
});

describe("isAssessmentOverdue", () => {
  it("is true only for past-due SENT/IN_PROGRESS assessments", () => {
    expect(isAssessmentOverdue(past, "SENT")).toBe(true);
    expect(isAssessmentOverdue(past, "IN_PROGRESS")).toBe(true);
  });

  it("is false when there is no due date", () => {
    expect(isAssessmentOverdue(null, "SENT")).toBe(false);
    expect(isAssessmentOverdue(undefined, "IN_PROGRESS")).toBe(false);
  });

  it("is false when the due date is in the future", () => {
    expect(isAssessmentOverdue(future, "SENT")).toBe(false);
  });

  it("is false for statuses that are not awaiting the vendor", () => {
    expect(isAssessmentOverdue(past, "DRAFT")).toBe(false);
    expect(isAssessmentOverdue(past, "SUBMITTED")).toBe(false);
    expect(isAssessmentOverdue(past, "COMPLETED")).toBe(false);
  });

  it("accepts ISO date strings", () => {
    expect(isAssessmentOverdue(past.toISOString(), "SENT")).toBe(true);
  });
});
