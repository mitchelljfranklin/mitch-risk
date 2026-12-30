import { describe, expect, it } from "vitest";

import {
  computeQuestionVisibility,
  computeVisibleQuestionIds,
  findMissingRequiredQuestions,
  hasAnswer,
  isNoteVisibleToVendor,
  isQuestionVisible,
  parseConditionalLogic,
  portalEvidenceAnswer,
  remapConditionalLogic,
  summarizeConditionalLogic,
  type PortalAnswers,
} from "@/lib/portal";

describe("computeVisibleQuestionIds", () => {
  it("derives visible ids from stored response values", () => {
    const questions = [
      { id: "q1", conditionalLogic: null },
      {
        id: "q2",
        conditionalLogic: {
          match: "all",
          rules: [{ questionId: "q1", operator: "equals", value: "YES" }],
        },
      },
    ];
    const visible = computeVisibleQuestionIds(questions, [
      {
        assessmentQuestionId: "q1",
        value: "NO",
        isNotApplicable: false,
      },
      {
        assessmentQuestionId: "q2",
        value: "stale answer",
        isNotApplicable: false,
      },
    ]);
    expect([...visible]).toEqual(["q1"]);
  });
});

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

  it("evaluates array equals/contains operators consistently and case-insensitively", () => {
    const answers: PortalAnswers = {
      tools: { value: ["AWS", "GCP"], isNotApplicable: false },
      single: { value: ["Azure"], isNotApplicable: false },
      empty: { value: [], isNotApplicable: false },
    };
    const rule = (questionId: string, operator: string, value: string) => ({
      match: "all",
      rules: [{ questionId, operator, value }],
    });

    expect(isQuestionVisible(rule("tools", "contains", "aws"), answers)).toBe(
      true,
    );
    expect(isQuestionVisible(rule("tools", "contains", " gcp "), answers)).toBe(
      true,
    );
    expect(isQuestionVisible(rule("tools", "contains", "azure"), answers)).toBe(
      false,
    );
    expect(
      isQuestionVisible(rule("tools", "notContains", "azure"), answers),
    ).toBe(true);
    expect(
      isQuestionVisible(rule("tools", "notContains", "GCP"), answers),
    ).toBe(false);

    expect(
      isQuestionVisible(rule("single", "equals", " azure "), answers),
    ).toBe(true);
    expect(
      isQuestionVisible(rule("single", "notEquals", "azure"), answers),
    ).toBe(false);
    expect(isQuestionVisible(rule("tools", "equals", "AWS"), answers)).toBe(
      false,
    );
    expect(isQuestionVisible(rule("tools", "notEquals", "AWS"), answers)).toBe(
      true,
    );
    expect(isQuestionVisible(rule("empty", "equals", ""), answers)).toBe(false);
    expect(isQuestionVisible(rule("empty", "notEquals", "AWS"), answers)).toBe(
      true,
    );
  });

  it("does not treat blank, null, or non-numeric answers as zero in numeric rules", () => {
    const rule = (operator: string, value: string) => ({
      match: "all",
      rules: [{ questionId: "count", operator, value }],
    });
    const blankAnswers: (undefined | PortalAnswers["count"])[] = [
      undefined,
      { value: null, isNotApplicable: false },
      { value: "", isNotApplicable: false },
      { value: "   ", isNotApplicable: false },
      { value: ["5"], isNotApplicable: false },
    ];
    for (const answer of blankAnswers) {
      const answers: PortalAnswers =
        answer === undefined ? {} : { count: answer };
      expect(isQuestionVisible(rule("gte", "0"), answers)).toBe(false);
      expect(isQuestionVisible(rule("lt", "100"), answers)).toBe(false);
    }

    const zeroAnswer: PortalAnswers = {
      count: { value: 0, isNotApplicable: false },
    };
    expect(isQuestionVisible(rule("gte", "0"), zeroAnswer)).toBe(true);
    expect(isQuestionVisible(rule("lt", "100"), zeroAnswer)).toBe(true);

    const numericAnswer: PortalAnswers = {
      count: { value: 5, isNotApplicable: false },
    };
    expect(isQuestionVisible(rule("gte", "  "), numericAnswer)).toBe(false);
    expect(isQuestionVisible(rule("lte", ""), numericAnswer)).toBe(false);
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

  it("hides questions whose controlling question is itself hidden despite a stale answer", () => {
    const questions = [
      { id: "q1", required: true, conditionalLogic: null },
      {
        id: "q2",
        required: true,
        conditionalLogic: {
          match: "all",
          rules: [{ questionId: "q1", operator: "equals", value: "YES" }],
        },
      },
      {
        id: "q3",
        required: true,
        conditionalLogic: {
          match: "all",
          rules: [{ questionId: "q2", operator: "equals", value: "YES" }],
        },
      },
    ];
    const staleAnswers: PortalAnswers = {
      q1: { value: "NO", isNotApplicable: false },
      q2: { value: "YES", isNotApplicable: false },
      q3: { value: null, isNotApplicable: false },
    };
    const visibility = computeQuestionVisibility(questions, staleAnswers);
    expect(visibility.get("q1")).toBe(true);
    expect(visibility.get("q2")).toBe(false);
    expect(visibility.get("q3")).toBe(false);
    expect(
      isQuestionVisible(questions[2].conditionalLogic, staleAnswers, questions),
    ).toBe(false);
    expect(findMissingRequiredQuestions(questions, staleAnswers)).toEqual([]);

    const visibleAnswers: PortalAnswers = {
      q1: { value: "YES", isNotApplicable: false },
      q2: { value: "YES", isNotApplicable: false },
      q3: { value: null, isNotApplicable: false },
    };
    expect(
      findMissingRequiredQuestions(questions, visibleAnswers).map(
        (question) => question.id,
      ),
    ).toEqual(["q3"]);
  });

  it("hides dependents of a hidden controller for negative rules too", () => {
    const questions = [
      { id: "q1", required: true, conditionalLogic: null },
      {
        id: "q2",
        required: false,
        conditionalLogic: {
          match: "all",
          rules: [{ questionId: "q1", operator: "equals", value: "YES" }],
        },
      },
      {
        id: "not-answered-child",
        required: true,
        conditionalLogic: {
          match: "all",
          rules: [{ questionId: "q2", operator: "notAnswered", value: "" }],
        },
      },
      {
        id: "not-equals-child",
        required: true,
        conditionalLogic: {
          match: "all",
          rules: [{ questionId: "q2", operator: "notEquals", value: "YES" }],
        },
      },
    ];
    const answers: PortalAnswers = {
      q1: { value: "NO", isNotApplicable: false },
      q2: { value: "YES", isNotApplicable: false },
    };
    const visibility = computeQuestionVisibility(questions, answers);
    expect(visibility.get("q2")).toBe(false);
    expect(visibility.get("not-answered-child")).toBe(false);
    expect(visibility.get("not-equals-child")).toBe(false);
    expect(findMissingRequiredQuestions(questions, answers)).toEqual([]);
  });

  it("ignores stale controller values when the controller is marked not applicable", () => {
    const questions = [
      { id: "q1", required: true, conditionalLogic: null },
      {
        id: "q2",
        required: true,
        conditionalLogic: {
          match: "all",
          rules: [{ questionId: "q1", operator: "equals", value: "YES" }],
        },
      },
    ];
    const answers: PortalAnswers = {
      q1: { value: "YES", isNotApplicable: true },
      q2: { value: null, isNotApplicable: false },
    };
    const visibility = computeQuestionVisibility(questions, answers);
    expect(visibility.get("q2")).toBe(false);
    expect(findMissingRequiredQuestions(questions, answers)).toEqual([]);
    expect(
      isQuestionVisible(questions[1].conditionalLogic, answers, questions),
    ).toBe(false);
  });

  it("terminates safely and hides cycles deterministically regardless of order", () => {
    const questionA = {
      id: "q1",
      required: true,
      conditionalLogic: {
        match: "any" as const,
        rules: [
          { questionId: "q2", operator: "equals" as const, value: "YES" },
          { questionId: "x", operator: "equals" as const, value: "YES" },
        ],
      },
    };
    const questionB = {
      id: "q2",
      required: true,
      conditionalLogic: {
        match: "all" as const,
        rules: [
          { questionId: "q1", operator: "equals" as const, value: "YES" },
        ],
      },
    };
    const independent = {
      id: "x",
      required: false,
      conditionalLogic: null,
    };
    const answers: PortalAnswers = {
      q1: { value: "YES", isNotApplicable: false },
      q2: { value: "YES", isNotApplicable: false },
      x: { value: "YES", isNotApplicable: false },
    };

    const forward = computeQuestionVisibility(
      [questionA, questionB, independent],
      answers,
    );
    expect(forward.get("q1")).toBe(false);
    expect(forward.get("q2")).toBe(false);
    expect(forward.get("x")).toBe(true);

    const reverse = computeQuestionVisibility(
      [questionB, questionA, independent],
      answers,
    );
    expect(reverse.get("q1")).toBe(false);
    expect(reverse.get("q2")).toBe(false);
    expect(reverse.get("x")).toBe(true);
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

describe("portalEvidenceAnswer", () => {
  it("clears not-applicable when evidence remains", () => {
    expect(portalEvidenceAnswer(["policy.pdf"])).toEqual({
      value: ["policy.pdf"],
      isNotApplicable: false,
    });
  });

  it("clears not-applicable and the value when no evidence remains", () => {
    expect(portalEvidenceAnswer([])).toEqual({
      value: null,
      isNotApplicable: false,
    });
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
