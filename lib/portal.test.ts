import { describe, expect, it } from "vitest";

import {
  findMissingRequiredQuestions,
  hasAnswer,
  isNoteVisibleToVendor,
  isQuestionVisible,
  parseConditionalLogic,
  remapConditionalLogic,
  summarizeConditionalLogic,
  type PortalAnswers,
} from "@/lib/portal";

describe("isQuestionVisible", () => {
  it("shows questions with no conditional logic", () => {
    expect(isQuestionVisible(null, {})).toBe(true);
    expect(isQuestionVisible(undefined, {})).toBe(true);
  });

  it("supports the legacy { questionId, equals } shape", () => {
    const logic = { questionId: "q1", equals: "YES" };
    expect(
      isQuestionVisible(logic, {
        q1: { value: "YES", isNotApplicable: false },
      }),
    ).toBe(true);
    expect(
      isQuestionVisible(logic, { q1: { value: "NO", isNotApplicable: false } }),
    ).toBe(false);
    expect(isQuestionVisible(logic, {})).toBe(false);
  });

  it("evaluates comparison operators", () => {
    const answers: PortalAnswers = {
      count: { value: 150, isNotApplicable: false },
      tools: { value: ["AWS", "GCP"], isNotApplicable: false },
      notes: { value: "We use TOTP", isNotApplicable: false },
    };
    const rule = (questionId: string, operator: string, value: string) => ({
      match: "all",
      rules: [{ questionId, operator, value }],
    });

    expect(isQuestionVisible(rule("count", "gte", "100"), answers)).toBe(true);
    expect(isQuestionVisible(rule("count", "lt", "100"), answers)).toBe(false);
    expect(isQuestionVisible(rule("tools", "contains", "GCP"), answers)).toBe(
      true,
    );
    expect(
      isQuestionVisible(rule("tools", "notContains", "Azure"), answers),
    ).toBe(true);
    expect(isQuestionVisible(rule("notes", "contains", "totp"), answers)).toBe(
      true,
    );
    expect(isQuestionVisible(rule("count", "answered", ""), answers)).toBe(
      true,
    );
    expect(isQuestionVisible(rule("missing", "notAnswered", ""), answers)).toBe(
      true,
    );
  });

  it("combines multiple rules with all/any", () => {
    const answers: PortalAnswers = {
      a: { value: "YES", isNotApplicable: false },
      b: { value: "NO", isNotApplicable: false },
    };
    const rules = [
      { questionId: "a", operator: "equals", value: "YES" },
      { questionId: "b", operator: "equals", value: "YES" },
    ];
    expect(isQuestionVisible({ match: "all", rules }, answers)).toBe(false);
    expect(isQuestionVisible({ match: "any", rules }, answers)).toBe(true);
  });

  it("matches equals/notEquals case-insensitively (authored 'Yes' vs portal 'YES')", () => {
    const answers: PortalAnswers = {
      gate: { value: "YES", isNotApplicable: false },
    };
    expect(
      isQuestionVisible(
        {
          match: "all",
          rules: [{ questionId: "gate", operator: "equals", value: "Yes" }],
        },
        answers,
      ),
    ).toBe(true);
    expect(
      isQuestionVisible(
        {
          match: "all",
          rules: [{ questionId: "gate", operator: "equals", value: "yes" }],
        },
        answers,
      ),
    ).toBe(true);
    expect(
      isQuestionVisible(
        {
          match: "all",
          rules: [{ questionId: "gate", operator: "notEquals", value: "no" }],
        },
        answers,
      ),
    ).toBe(true);
  });
});

describe("parseConditionalLogic / remapConditionalLogic", () => {
  it("normalizes the legacy shape into rules", () => {
    const parsed = parseConditionalLogic({ questionId: "q1", equals: "YES" });
    expect(parsed).toEqual({
      match: "all",
      rules: [{ questionId: "q1", operator: "equals", value: "YES" }],
    });
  });

  it("remaps every rule's questionId", () => {
    const idMap = new Map([
      ["q1", "new1"],
      ["q2", "new2"],
    ]);
    const remapped = remapConditionalLogic(
      {
        match: "any",
        rules: [
          { questionId: "q1", operator: "equals", value: "YES" },
          { questionId: "q2", operator: "answered", value: "" },
        ],
      },
      idMap,
    );
    expect(remapped?.rules.map((rule) => rule.questionId)).toEqual([
      "new1",
      "new2",
    ]);
  });
});

describe("hasAnswer", () => {
  it("treats Not Applicable as answered", () => {
    expect(hasAnswer({ value: null, isNotApplicable: true })).toBe(true);
  });

  it("requires a non-empty value otherwise", () => {
    expect(hasAnswer(undefined)).toBe(false);
    expect(hasAnswer({ value: "", isNotApplicable: false })).toBe(false);
    expect(hasAnswer({ value: "  ", isNotApplicable: false })).toBe(false);
    expect(hasAnswer({ value: null, isNotApplicable: false })).toBe(false);
    expect(hasAnswer({ value: "YES", isNotApplicable: false })).toBe(true);
    expect(hasAnswer({ value: 0, isNotApplicable: false })).toBe(true);
  });
});

describe("findMissingRequiredQuestions", () => {
  const questions = [
    { id: "q1", required: true, conditionalLogic: null },
    {
      id: "q2",
      required: true,
      conditionalLogic: { questionId: "q1", equals: "YES" },
    },
    { id: "q3", required: false, conditionalLogic: null },
  ];

  it("flags only unanswered required visible questions", () => {
    const answers: PortalAnswers = {
      q1: { value: "YES", isNotApplicable: false },
    };
    const missing = findMissingRequiredQuestions(questions, answers);
    expect(missing.map((question) => question.id)).toEqual(["q2"]);
  });

  it("ignores hidden conditional questions", () => {
    const answers: PortalAnswers = {
      q1: { value: "NO", isNotApplicable: false },
    };
    expect(findMissingRequiredQuestions(questions, answers)).toEqual([]);
  });
});

describe("isNoteVisibleToVendor", () => {
  it("publishes only clarification-requested notes", () => {
    expect(isNoteVisibleToVendor("CLARIFICATION_REQUESTED")).toBe(true);
    expect(isNoteVisibleToVendor("APPROVED")).toBe(false);
    expect(isNoteVisibleToVendor("")).toBe(false);
  });
});

describe("summarizeConditionalLogic", () => {
  const questionText = new Map([["q1", "Do you enforce MFA?"]]);
  const logic = {
    match: "all",
    rules: [{ questionId: "q1", operator: "equals", value: "YES" }],
  };

  it("summarises rules in English by default", () => {
    expect(summarizeConditionalLogic(logic, questionText)).toBe(
      "Shown if “Do you enforce MFA?” equals YES",
    );
  });

  it("uses an injected translator for the summary", () => {
    const translate = (key: string) => {
      const labels: Record<string, string> = {
        questionFallback: "una pregunta",
        shownIf: "Se muestra si",
        and: "Y",
        or: "O",
        "operators.equals": "es igual a",
      };
      return labels[key] ?? key;
    };
    expect(summarizeConditionalLogic(logic, questionText, translate)).toBe(
      "Se muestra si “Do you enforce MFA?” es igual a YES",
    );
  });
});
