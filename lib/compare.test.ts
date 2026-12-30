import { describe, expect, it } from "vitest";

import {
  alignComparisonQuestions,
  comparePairedResponses,
  compareResponses,
  compareRowToneClassName,
  isComparisonRowChanged,
  type ComparableQuestion,
  type ResponseDiff,
} from "@/lib/compare";
import { formatResponseValue } from "@/lib/utils";

// The transition matrix below locks the asymmetry that makes the vendor
// comparison view correct: null -> true is an improvement (an unscored
// question became compliant), true -> null is a degradation (a compliant
// answer lost its compliance verdict), and the value encoding maps
// null/undefined values onto the empty-string token.
type TransitionCase = {
  name: string;
  left: { value: unknown; isCompliant: boolean | null };
  right: { value: unknown; isCompliant: boolean | null };
  expected: Pick<
    ResponseDiff,
    | "answerChanged"
    | "complianceChanged"
    | "complianceImproved"
    | "complianceDegraded"
  >;
};

const cases: TransitionCase[] = [
  {
    name: "null -> true is an improvement",
    left: { value: "old", isCompliant: null },
    right: { value: "new", isCompliant: true },
    expected: {
      answerChanged: true,
      complianceChanged: true,
      complianceImproved: true,
      complianceDegraded: false,
    },
  },
  {
    name: "true -> null is a degradation",
    left: { value: "YES", isCompliant: true },
    right: { value: "YES", isCompliant: null },
    expected: {
      answerChanged: false,
      complianceChanged: true,
      complianceImproved: false,
      complianceDegraded: true,
    },
  },
  {
    name: "null -> false changes compliance without improving or degrading",
    left: { value: "x", isCompliant: null },
    right: { value: "y", isCompliant: false },
    expected: {
      answerChanged: true,
      complianceChanged: true,
      complianceImproved: false,
      complianceDegraded: false,
    },
  },
  {
    name: "false -> true is an improvement",
    left: { value: "NO", isCompliant: false },
    right: { value: "YES", isCompliant: true },
    expected: {
      answerChanged: true,
      complianceChanged: true,
      complianceImproved: true,
      complianceDegraded: false,
    },
  },
  {
    name: "true stays true with unchanged answers",
    left: { value: "YES", isCompliant: true },
    right: { value: "YES", isCompliant: true },
    expected: {
      answerChanged: false,
      complianceChanged: false,
      complianceImproved: false,
      complianceDegraded: false,
    },
  },
  {
    name: "answer-only change keeps compliance flags down",
    left: { value: "one", isCompliant: false },
    right: { value: "two", isCompliant: false },
    expected: {
      answerChanged: true,
      complianceChanged: false,
      complianceImproved: false,
      complianceDegraded: false,
    },
  },
  {
    name: "undefined and null both coerce to empty string",
    left: { value: undefined, isCompliant: false },
    right: { value: null, isCompliant: false },
    expected: {
      answerChanged: false,
      complianceChanged: false,
      complianceImproved: false,
      complianceDegraded: false,
    },
  },
];

describe("compareResponses", () => {
  it.each(cases)("$name", ({ left, right, expected }) => {
    expect(compareResponses(left, right)).toEqual(expected);
  });

  it("returns no diff for one-sided question alignments", () => {
    const response = { value: "YES", isCompliant: true };
    expect(
      comparePairedResponses({
        leftExists: true,
        rightExists: false,
        left: response,
        right: response,
      }),
    ).toBeNull();
    expect(
      comparePairedResponses({
        leftExists: false,
        rightExists: true,
        left: response,
        right: response,
      }),
    ).toBeNull();
    expect(
      comparePairedResponses({
        leftExists: true,
        rightExists: true,
        left: response,
        right: response,
      }),
    ).toMatchObject({ answerChanged: false, complianceChanged: false });
  });

  it("treats Not Applicable state as part of the compared answer", () => {
    expect(
      compareResponses(
        { value: null, isCompliant: null, isNotApplicable: true },
        { value: null, isCompliant: null, isNotApplicable: false },
      ).answerChanged,
    ).toBe(true);
    expect(
      compareResponses(
        { value: "YES", isCompliant: null, isNotApplicable: true },
        { value: "YES", isCompliant: null, isNotApplicable: false },
      ).answerChanged,
    ).toBe(true);
    expect(
      compareResponses(
        { value: "stale", isCompliant: null, isNotApplicable: true },
        { value: "other", isCompliant: null, isNotApplicable: true },
      ).answerChanged,
    ).toBe(false);
    expect(
      compareResponses(
        { value: "YES", isCompliant: true, isNotApplicable: false },
        { value: "YES", isCompliant: true, isNotApplicable: false },
      ).answerChanged,
    ).toBe(false);
  });

  it("treats string-array selections as order-insensitive sets", () => {
    expect(
      compareResponses(
        { value: ["A", "B"], isCompliant: true },
        { value: ["B", "A"], isCompliant: true },
      ).answerChanged,
    ).toBe(false);
    expect(
      compareResponses(
        { value: ["A", "A"], isCompliant: true },
        { value: ["A"], isCompliant: true },
      ).answerChanged,
    ).toBe(true);
  });

  it("distinguishes structured values that share a string form", () => {
    expect(
      compareResponses(
        { value: ["a,b"], isCompliant: true },
        { value: ["a", "b"], isCompliant: true },
      ).answerChanged,
    ).toBe(true);
    expect(
      compareResponses(
        { value: ["a", "b"], isCompliant: true },
        { value: "a,b", isCompliant: true },
      ).answerChanged,
    ).toBe(true);
    expect(
      compareResponses(
        { value: { first: 1, second: 2 }, isCompliant: true },
        { value: { second: 2, first: 1 }, isCompliant: true },
      ).answerChanged,
    ).toBe(false);
    expect(
      compareResponses(
        { value: { first: 1 }, isCompliant: true },
        { value: { second: 2 }, isCompliant: true },
      ).answerChanged,
    ).toBe(true);
  });

  it("keeps null/undefined equivalent to empty string but distinct from containers and types", () => {
    expect(
      compareResponses(
        { value: null, isCompliant: true },
        { value: "", isCompliant: true },
      ).answerChanged,
    ).toBe(false);
    expect(
      compareResponses(
        { value: undefined, isCompliant: true },
        { value: null, isCompliant: true },
      ).answerChanged,
    ).toBe(false);
    expect(
      compareResponses(
        { value: [], isCompliant: true },
        { value: [null], isCompliant: true },
      ).answerChanged,
    ).toBe(true);
    expect(
      compareResponses(
        { value: [[]], isCompliant: true },
        { value: [[null]], isCompliant: true },
      ).answerChanged,
    ).toBe(true);
    expect(
      compareResponses(
        { value: 0, isCompliant: true },
        { value: "0", isCompliant: true },
      ).answerChanged,
    ).toBe(true);
    expect(
      compareResponses(
        { value: true, isCompliant: true },
        { value: "true", isCompliant: true },
      ).answerChanged,
    ).toBe(true);
    expect(
      compareResponses(
        { value: { nested: ["a", null] }, isCompliant: true },
        { value: { nested: ["a"] }, isCompliant: true },
      ).answerChanged,
    ).toBe(true);
  });
});

describe("compareRowToneClassName", () => {
  it("gives changed rows the change tint without zebra striping", () => {
    const className = compareRowToneClassName(true);
    expect(className).toBe("bg-accent/20");
    expect(className).not.toContain("even:");
  });

  it("gives unchanged rows zebra striping", () => {
    expect(compareRowToneClassName(false)).toBe("even:bg-muted/30");
  });

  it("decides highlighting from the canonical comparison diff", () => {
    const left = { value: 1, isCompliant: true };
    const right = { value: "1", isCompliant: true };
    expect(formatResponseValue(left.value)).toBe(
      formatResponseValue(right.value),
    );
    const diff = compareResponses(left, right);
    expect(diff.answerChanged).toBe(true);
    expect(isComparisonRowChanged(diff)).toBe(true);
    expect(
      isComparisonRowChanged({
        answerChanged: false,
        complianceChanged: true,
        complianceImproved: false,
        complianceDegraded: false,
      }),
    ).toBe(false);
    expect(isComparisonRowChanged(null)).toBe(false);
  });
});

function comparisonQuestion(
  overrides: Partial<ComparableQuestion> & Pick<ComparableQuestion, "id">,
): ComparableQuestion {
  return {
    sourceQuestionId: null,
    sectionTitle: "Access",
    text: "Question?",
    order: 0,
    ...overrides,
  };
}

describe("alignComparisonQuestions", () => {
  it("pairs questions by sourceQuestionId across different snapshot ids", () => {
    const pairs = alignComparisonQuestions(
      [
        comparisonQuestion({
          id: "left-1",
          sourceQuestionId: "template-1",
          text: "MFA?",
        }),
      ],
      [
        comparisonQuestion({
          id: "right-1",
          sourceQuestionId: "template-1",
          text: "MFA?",
        }),
      ],
    );

    expect(pairs).toEqual([
      {
        key: "left-1:right-1",
        left: expect.objectContaining({ id: "left-1" }),
        right: expect.objectContaining({ id: "right-1" }),
      },
    ]);
  });

  it("falls back to section/text/order then section/text for legacy snapshots", () => {
    const pairs = alignComparisonQuestions(
      [
        comparisonQuestion({
          id: "left-exact",
          text: "Exact match?",
          order: 0,
        }),
        comparisonQuestion({
          id: "left-loose",
          text: "Reordered match?",
          order: 1,
        }),
      ],
      [
        comparisonQuestion({
          id: "right-exact",
          text: "Exact match?",
          order: 0,
        }),
        comparisonQuestion({
          id: "right-loose",
          text: "Reordered match?",
          order: 4,
        }),
      ],
    );

    expect(pairs.map((pair) => [pair.left?.id, pair.right?.id])).toEqual([
      ["left-exact", "right-exact"],
      ["left-loose", "right-loose"],
    ]);
  });

  it("pairs duplicate legacy questions one-to-one in order", () => {
    const pairs = alignComparisonQuestions(
      [
        comparisonQuestion({ id: "left-1", text: "Duplicate?", order: 0 }),
        comparisonQuestion({ id: "left-2", text: "Duplicate?", order: 1 }),
      ],
      [
        comparisonQuestion({ id: "right-1", text: "Duplicate?", order: 0 }),
        comparisonQuestion({ id: "right-2", text: "Duplicate?", order: 1 }),
      ],
    );

    expect(pairs.map((pair) => [pair.left?.id, pair.right?.id])).toEqual([
      ["left-1", "right-1"],
      ["left-2", "right-2"],
    ]);
  });

  it("gives sourceQuestionId matching priority over legacy fallback", () => {
    const pairs = alignComparisonQuestions(
      [
        comparisonQuestion({
          id: "left-a",
          sourceQuestionId: "t1",
          text: "X",
          order: 0,
        }),
        comparisonQuestion({
          id: "left-b",
          sourceQuestionId: "t2",
          text: "Y",
          order: 1,
        }),
      ],
      [
        comparisonQuestion({
          id: "right-2",
          sourceQuestionId: "t2",
          text: "X",
          order: 0,
        }),
        comparisonQuestion({
          id: "right-3",
          sourceQuestionId: "t3",
          text: "Y",
          order: 1,
        }),
      ],
    );

    expect(
      pairs.map((pair) => [pair.left?.id ?? null, pair.right?.id ?? null]),
    ).toEqual([
      ["left-a", null],
      ["left-b", "right-2"],
      [null, "right-3"],
    ]);
  });

  it("gives exact legacy order matching priority over loose text fallback", () => {
    const pairs = alignComparisonQuestions(
      [
        comparisonQuestion({ id: "left-1", text: "X", order: 5 }),
        comparisonQuestion({ id: "left-2", text: "X", order: 0 }),
      ],
      [
        comparisonQuestion({ id: "right-1", text: "X", order: 0 }),
        comparisonQuestion({ id: "right-2", text: "X", order: 1 }),
      ],
    );

    expect(pairs.map((pair) => [pair.left?.id, pair.right?.id])).toEqual([
      ["left-1", "right-2"],
      ["left-2", "right-1"],
    ]);
  });

  it("aligns a mixed legacy snapshot with a source-id snapshot", () => {
    const pairs = alignComparisonQuestions(
      [
        comparisonQuestion({
          id: "left-1",
          sourceQuestionId: null,
          text: "Legacy question?",
          order: 0,
        }),
      ],
      [
        comparisonQuestion({
          id: "right-1",
          sourceQuestionId: "template-1",
          text: "Legacy question?",
          order: 0,
        }),
      ],
    );

    expect(pairs).toEqual([
      {
        key: "left-1:right-1",
        left: expect.objectContaining({ id: "left-1" }),
        right: expect.objectContaining({ id: "right-1" }),
      },
    ]);
  });

  it("appends unmatched questions from both sides", () => {
    const pairs = alignComparisonQuestions(
      [comparisonQuestion({ id: "left-only", text: "Only left?" })],
      [comparisonQuestion({ id: "right-only", text: "Only right?" })],
    );

    expect(pairs).toEqual([
      {
        key: "left-only:none",
        left: expect.objectContaining({ id: "left-only" }),
        right: null,
      },
      {
        key: "none:right-only",
        left: null,
        right: expect.objectContaining({ id: "right-only" }),
      },
    ]);
  });
});
