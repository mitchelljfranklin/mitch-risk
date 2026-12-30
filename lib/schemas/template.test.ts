import { describe, expect, it } from "vitest";

import {
  expectedAnswerErrorKey,
  expectedAnswerOptionErrorKey,
  normalizeExpectedAnswerForEditor,
  questionSchema,
  templateSchema,
  templateValidationErrorKey,
  validateExpectedAnswer,
} from "@/lib/schemas/template";

describe("expectedAnswerErrorKey", () => {
  it("maps each invalid expected-answer shape to its message key", () => {
    expect(expectedAnswerErrorKey("MULTI_SELECT", "A")).toBe(
      "multiSelectArray",
    );
    expect(expectedAnswerErrorKey("MULTIPLE_CHOICE", 4)).toBe(
      "choiceStringOrArray",
    );
    expect(expectedAnswerErrorKey("NUMERIC", "4")).toBe("numeric");
    expect(expectedAnswerErrorKey("NUMERIC", "")).toBeNull();
    expect(expectedAnswerErrorKey("RATING", "   ")).toBeNull();
    expect(expectedAnswerErrorKey("YES_NO", true)).toBe("yesNoCheckboxString");
    expect(expectedAnswerErrorKey("YES_NO", "YES")).toBeNull();
  });
});

describe("expectedAnswerOptionErrorKey", () => {
  it("requires choice expected answers to exist in the configured options", () => {
    expect(
      expectedAnswerOptionErrorKey("COMBOBOX", ["AWS", "GCP"], "AWS"),
    ).toBeNull();
    expect(
      expectedAnswerOptionErrorKey(
        "MULTI_SELECT",
        ["SOC2", "ISO27001"],
        ["SOC2", "ISO27001"],
      ),
    ).toBeNull();
    expect(
      expectedAnswerOptionErrorKey(
        "MULTIPLE_CHOICE",
        ["A", "B"],
        ["A", "Missing"],
      ),
    ).toBe("optionMissing");
    expect(expectedAnswerOptionErrorKey("COMBOBOX", ["AWS"], "Azure")).toBe(
      "optionMissing",
    );
  });

  it("ignores non-choice question types and blank expected answers", () => {
    expect(expectedAnswerOptionErrorKey("YES_NO", [], "YES")).toBeNull();
    expect(expectedAnswerOptionErrorKey("COMBOBOX", ["AWS"], "")).toBeNull();
    expect(expectedAnswerOptionErrorKey("COMBOBOX", [], null)).toBeNull();
  });

  it("requires at least one option for choice question types", () => {
    for (const type of ["MULTIPLE_CHOICE", "COMBOBOX", "MULTI_SELECT"]) {
      const rejected = questionSchema.safeParse({
        text: "Which option?",
        type,
        riskWeight: "MEDIUM",
        required: true,
        options: [],
      });
      expect(rejected.success).toBe(false);
      if (rejected.success) continue;
      expect(rejected.error.issues[0]?.path).toEqual(["options"]);
      expect(templateValidationErrorKey(rejected.error)).toBe(
        "optionsRequired",
      );

      const accepted = questionSchema.safeParse({
        text: "Which option?",
        type,
        riskWeight: "MEDIUM",
        required: true,
        options: ["Option A", "Option B"],
        expectedAnswer: type === "MULTI_SELECT" ? ["Option A"] : "Option A",
      });
      expect(accepted.success).toBe(true);
    }
  });

  it("accepts an omitted expectedAnswer for MULTI_SELECT questions", () => {
    const accepted = questionSchema.safeParse({
      text: "Which controls apply?",
      type: "MULTI_SELECT",
      riskWeight: "MEDIUM",
      required: true,
      options: ["A", "B"],
    });
    expect(accepted.success).toBe(true);
    expect(accepted.success && accepted.data.expectedAnswer).toBe("");
    const rejected = questionSchema.safeParse({
      text: "Which controls apply?",
      type: "MULTI_SELECT",
      riskWeight: "MEDIUM",
      required: true,
      options: ["A", "B"],
      expectedAnswer: "A",
    });
    expect(rejected.success).toBe(false);
  });

  it("rejects mismatched expected answers through questionSchema", () => {
    const rejected = questionSchema.safeParse({
      text: "Cloud provider?",
      type: "COMBOBOX",
      riskWeight: "MEDIUM",
      required: true,
      options: ["AWS", "GCP"],
      expectedAnswer: "Azure",
    });
    expect(rejected.success).toBe(false);

    const accepted = questionSchema.safeParse({
      text: "Cloud provider?",
      type: "COMBOBOX",
      riskWeight: "MEDIUM",
      required: true,
      options: ["AWS", "GCP"],
      expectedAnswer: "AWS",
    });
    expect(accepted.success).toBe(true);
  });
});

describe("templateValidationErrorKey", () => {
  it("maps template and question issues to their message keys", () => {
    const missingName = templateSchema.safeParse({ name: "", description: "" });
    if (missingName.success) {
      throw new Error("Expected template validation to fail.");
    }
    expect(templateValidationErrorKey(missingName.error)).toBe("nameRequired");

    const tooLongName = templateSchema.safeParse({
      name: "x".repeat(201),
      description: "",
    });
    if (tooLongName.success) {
      throw new Error("Expected template validation to fail.");
    }
    expect(templateValidationErrorKey(tooLongName.error)).toBe("nameTooLong");

    const missingText = questionSchema.safeParse({
      text: "",
      type: "YES_NO",
      riskWeight: "MEDIUM",
    });
    if (missingText.success) {
      throw new Error("Expected question validation to fail.");
    }
    expect(templateValidationErrorKey(missingText.error)).toBe(
      "questionTextRequired",
    );
  });
});

describe("normalizeExpectedAnswerForEditor", () => {
  it("returns an empty string for null or undefined", () => {
    expect(normalizeExpectedAnswerForEditor(null)).toBe("");
    expect(normalizeExpectedAnswerForEditor(undefined)).toBe("");
  });

  it("maps arrays to string arrays", () => {
    expect(normalizeExpectedAnswerForEditor(["A", "B"])).toEqual(["A", "B"]);
    expect(normalizeExpectedAnswerForEditor([1, 2])).toEqual(["1", "2"]);
  });

  it("passes through strings and numbers unchanged", () => {
    expect(normalizeExpectedAnswerForEditor("YES")).toBe("YES");
    expect(normalizeExpectedAnswerForEditor(4)).toBe(4);
  });

  it("stringifies other JSON primitives", () => {
    expect(normalizeExpectedAnswerForEditor(true)).toBe("true");
    expect(normalizeExpectedAnswerForEditor(false)).toBe("false");
  });
});

describe("validateExpectedAnswer", () => {
  it("accepts an array of strings for MULTI_SELECT", () => {
    expect(validateExpectedAnswer("MULTI_SELECT", ["A", "B"])).toBeNull();
  });

  it("rejects a string for MULTI_SELECT", () => {
    expect(validateExpectedAnswer("MULTI_SELECT", "A\nB")).toMatch(
      /array of strings/,
    );
  });

  it("rejects a non-string element for MULTI_SELECT", () => {
    expect(validateExpectedAnswer("MULTI_SELECT", ["A", 1])).toMatch(
      /array of strings/,
    );
  });

  it("accepts a number for NUMERIC and RATING", () => {
    expect(validateExpectedAnswer("NUMERIC", 256)).toBeNull();
    expect(validateExpectedAnswer("RATING", 4)).toBeNull();
  });

  it("rejects a numeric string for NUMERIC and RATING", () => {
    expect(validateExpectedAnswer("NUMERIC", "256")).toMatch(/number/);
    expect(validateExpectedAnswer("RATING", "4")).toMatch(/number/);
  });

  it("accepts a string or array of strings for MULTIPLE_CHOICE and COMBOBOX", () => {
    expect(validateExpectedAnswer("MULTIPLE_CHOICE", "Optimized")).toBeNull();
    expect(
      validateExpectedAnswer("MULTIPLE_CHOICE", ["Optimized", "Perfect"]),
    ).toBeNull();
    expect(validateExpectedAnswer("COMBOBOX", "AWS")).toBeNull();
    expect(validateExpectedAnswer("COMBOBOX", ["AWS", "GCP"])).toBeNull();
  });

  it("rejects a number or non-string array for MULTIPLE_CHOICE and COMBOBOX", () => {
    expect(validateExpectedAnswer("MULTIPLE_CHOICE", 4)).toMatch(/string/);
    expect(validateExpectedAnswer("MULTIPLE_CHOICE", ["Optimized", 1])).toMatch(
      /string/,
    );
    expect(validateExpectedAnswer("COMBOBOX", 4)).toMatch(/string/);
  });

  it("accepts a missing expected answer for any type", () => {
    expect(validateExpectedAnswer("YES_NO", null)).toBeNull();
    expect(validateExpectedAnswer("FREE_TEXT", undefined)).toBeNull();
    expect(validateExpectedAnswer("NUMERIC", "")).toBeNull();
    expect(validateExpectedAnswer("RATING", "   ")).toBeNull();
  });

  it("accepts a string for YES_NO and CHECKBOX", () => {
    expect(validateExpectedAnswer("YES_NO", "YES")).toBeNull();
    expect(validateExpectedAnswer("YES_NO", "NO")).toBeNull();
    expect(validateExpectedAnswer("CHECKBOX", "true")).toBeNull();
    expect(validateExpectedAnswer("CHECKBOX", "false")).toBeNull();
  });

  it("rejects a non-string for YES_NO and CHECKBOX", () => {
    expect(validateExpectedAnswer("YES_NO", true)).toMatch(/string/);
    expect(validateExpectedAnswer("YES_NO", 1)).toMatch(/string/);
    expect(validateExpectedAnswer("CHECKBOX", true)).toMatch(/string/);
    expect(validateExpectedAnswer("CHECKBOX", 1)).toMatch(/string/);
  });

  it("applies no constraint to non-scored types", () => {
    expect(validateExpectedAnswer("FREE_TEXT", "anything")).toBeNull();
    expect(validateExpectedAnswer("DATE", "2024-01-01")).toBeNull();
    expect(validateExpectedAnswer("FILE_UPLOAD", "file.pdf")).toBeNull();
  });
});
