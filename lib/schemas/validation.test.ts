import { describe, expect, it } from "vitest";

import {
  certificationSchema,
  CUSTOMER_RESPONSIBILITY_NOTES_MAX_LENGTH,
  customerResponsibilityNotesSchema,
} from "@/lib/schemas/certification";
import { portalAnswerSchema, saveProgressSchema } from "@/lib/schemas/portal";
import {
  questionSchema,
  sectionSchema,
  templateSchema,
} from "@/lib/schemas/template";
import { vendorSchema } from "@/lib/schemas/vendor";
import { findingStatusUpdateSchema } from "@/lib/schemas/findings";

describe("input bounds and trimming", () => {
  it("bounds portal answer strings, arrays, and payload count", () => {
    expect(
      portalAnswerSchema.safeParse({
        assessmentQuestionId: "q1",
        value: "a".repeat(50000),
      }).success,
    ).toBe(true);
    expect(
      portalAnswerSchema.safeParse({
        assessmentQuestionId: "q1",
        value: "a".repeat(50001),
      }).success,
    ).toBe(false);
    expect(
      portalAnswerSchema.safeParse({
        assessmentQuestionId: "q1",
        value: Array.from({ length: 201 }, () => "option"),
      }).success,
    ).toBe(false);
    expect(
      portalAnswerSchema.safeParse({
        assessmentQuestionId: "q1",
        value: ["x".repeat(501)],
      }).success,
    ).toBe(false);
    expect(
      saveProgressSchema.safeParse({
        answers: Array.from({ length: 1001 }, (_, index) => ({
          assessmentQuestionId: `q${index}`,
          value: "YES",
        })),
      }).success,
    ).toBe(false);
  });

  it("bounds vendor fields, tags, and finding resolution notes", () => {
    expect(
      vendorSchema.safeParse({
        name: "A".repeat(201),
        contactEmail: "vendor@example.test",
      }).success,
    ).toBe(false);
    expect(
      vendorSchema.safeParse({
        name: "Acme",
        contactEmail: "vendor@example.test",
        notes: "n".repeat(5001),
      }).success,
    ).toBe(false);
    expect(
      vendorSchema.safeParse({
        name: "Acme",
        contactEmail: "vendor@example.test",
        tags: Array.from({ length: 51 }, () => "tag"),
      }).success,
    ).toBe(false);
    expect(
      vendorSchema.safeParse({
        name: "Acme",
        contactEmail: "vendor@example.test",
        tags: ["x".repeat(101)],
      }).success,
    ).toBe(false);
    expect(
      findingStatusUpdateSchema.safeParse({
        status: "REMEDIATED",
        resolutionNote: "n".repeat(2001),
      }).success,
    ).toBe(false);
    expect(
      findingStatusUpdateSchema.safeParse({
        status: "REMEDIATED",
        resolutionNote: "n".repeat(2000),
      }).success,
    ).toBe(true);
  });

  it("rejects whitespace-only and trims names and question fields", () => {
    const vendor = vendorSchema.safeParse({
      name: "  Acme  ",
      contactEmail: "vendor@example.test",
    });
    expect(vendor.success && vendor.data.name).toBe("Acme");
    expect(
      vendorSchema.safeParse({
        name: "   ",
        contactEmail: "vendor@example.test",
      }).success,
    ).toBe(false);

    const certification = certificationSchema.safeParse({
      name: "  SOC 2  ",
      expiresDate: "2030-01-01",
    });
    expect(certification.success && certification.data.name).toBe("SOC 2");
    expect(
      certificationSchema.safeParse({
        name: "   ",
        expiresDate: "2030-01-01",
      }).success,
    ).toBe(false);

    expect(templateSchema.safeParse({ name: "   " }).success).toBe(false);
    expect(sectionSchema.safeParse({ title: "   " }).success).toBe(false);
    const question = questionSchema.safeParse({
      text: "  MFA enforced?  ",
      type: "MULTIPLE_CHOICE",
      options: [" Yes ", "No"],
    });
    expect(question.success && question.data.text).toBe("MFA enforced?");
    expect(question.success && question.data.options).toEqual(["Yes", "No"]);
    expect(
      questionSchema.safeParse({
        text: "MFA enforced?",
        type: "MULTIPLE_CHOICE",
        options: ["   "],
      }).success,
    ).toBe(false);
  });

  it("bounds internal text fields", () => {
    expect(
      certificationSchema.safeParse({
        name: "x".repeat(201),
        expiresDate: "2030-01-01",
      }).success,
    ).toBe(false);
    expect(
      certificationSchema.safeParse({
        name: "SOC 2",
        expiresDate: "2030-01-01",
        notes: "x".repeat(5001),
      }).success,
    ).toBe(false);
    expect(
      templateSchema.safeParse({
        name: "x".repeat(201),
        description: "",
      }).success,
    ).toBe(false);
    expect(sectionSchema.safeParse({ title: "x".repeat(201) }).success).toBe(
      false,
    );
    expect(
      questionSchema.safeParse({
        text: "x".repeat(2001),
        type: "FREE_TEXT",
      }).success,
    ).toBe(false);
    expect(
      questionSchema.safeParse({
        text: "Pick one",
        type: "MULTIPLE_CHOICE",
        options: ["x".repeat(501)],
      }).success,
    ).toBe(false);
    expect(
      customerResponsibilityNotesSchema.safeParse(
        "x".repeat(CUSTOMER_RESPONSIBILITY_NOTES_MAX_LENGTH),
      ).success,
    ).toBe(true);
    expect(
      customerResponsibilityNotesSchema.safeParse(
        "x".repeat(CUSTOMER_RESPONSIBILITY_NOTES_MAX_LENGTH + 1),
      ).success,
    ).toBe(false);
  });
});
