export type ResponseDiff = {
  answerChanged: boolean;
  complianceChanged: boolean;
  complianceImproved: boolean;
  complianceDegraded: boolean;
};

export function compareRowToneClassName(isChanged: boolean): string {
  return isChanged ? "bg-accent/20" : "even:bg-muted/30";
}

export function isComparisonRowChanged(diff: ResponseDiff | null): boolean {
  return diff?.answerChanged ?? false;
}

export type ComparableQuestion = {
  id: string;
  sourceQuestionId?: string | null;
  sectionTitle: string;
  text: string;
  order: number;
};

export type AlignedQuestionPair<TQuestion extends ComparableQuestion> = {
  key: string;
  left: TQuestion | null;
  right: TQuestion | null;
};

function legacyQuestionKey(
  question: ComparableQuestion,
  includeOrder: boolean,
): string {
  return includeOrder
    ? `${question.sectionTitle}\u0000${question.text}\u0000${question.order}`
    : `${question.sectionTitle}\u0000${question.text}`;
}

function addToQuestionBucket<TQuestion extends ComparableQuestion>(
  buckets: Map<string, TQuestion[]>,
  key: string,
  question: TQuestion,
): void {
  const bucket = buckets.get(key);
  if (bucket) {
    bucket.push(question);
  } else {
    buckets.set(key, [question]);
  }
}

export function alignComparisonQuestions<TQuestion extends ComparableQuestion>(
  leftQuestions: readonly TQuestion[],
  rightQuestions: readonly TQuestion[],
): AlignedQuestionPair<TQuestion>[] {
  const rightBySourceId = new Map<string, TQuestion[]>();
  const rightByExactLegacyKey = new Map<string, TQuestion[]>();
  const rightByLooseLegacyKey = new Map<string, TQuestion[]>();

  for (const question of rightQuestions) {
    if (question.sourceQuestionId) {
      addToQuestionBucket(rightBySourceId, question.sourceQuestionId, question);
    }
    addToQuestionBucket(
      rightByExactLegacyKey,
      legacyQuestionKey(question, true),
      question,
    );
    addToQuestionBucket(
      rightByLooseLegacyKey,
      legacyQuestionKey(question, false),
      question,
    );
  }

  const usedRightIds = new Set<string>();
  function takeUnusedMatch(
    buckets: Map<string, TQuestion[]>,
    key: string,
  ): TQuestion | null {
    const bucket = buckets.get(key);
    if (!bucket) {
      return null;
    }
    for (const question of bucket) {
      if (!usedRightIds.has(question.id)) {
        usedRightIds.add(question.id);
        return question;
      }
    }
    return null;
  }

  const matchByLeftId = new Map<string, TQuestion>();

  for (const leftQuestion of leftQuestions) {
    if (!leftQuestion.sourceQuestionId) {
      continue;
    }
    const match = takeUnusedMatch(
      rightBySourceId,
      leftQuestion.sourceQuestionId,
    );
    if (match) {
      matchByLeftId.set(leftQuestion.id, match);
    }
  }

  for (const leftQuestion of leftQuestions) {
    if (matchByLeftId.has(leftQuestion.id)) {
      continue;
    }
    const match = takeUnusedMatch(
      rightByExactLegacyKey,
      legacyQuestionKey(leftQuestion, true),
    );
    if (match) {
      matchByLeftId.set(leftQuestion.id, match);
    }
  }

  for (const leftQuestion of leftQuestions) {
    if (matchByLeftId.has(leftQuestion.id)) {
      continue;
    }
    const match = takeUnusedMatch(
      rightByLooseLegacyKey,
      legacyQuestionKey(leftQuestion, false),
    );
    if (match) {
      matchByLeftId.set(leftQuestion.id, match);
    }
  }

  const pairs: AlignedQuestionPair<TQuestion>[] = leftQuestions.map(
    (leftQuestion) => {
      const rightQuestion = matchByLeftId.get(leftQuestion.id) ?? null;
      return {
        key: `${leftQuestion.id}:${rightQuestion?.id ?? "none"}`,
        left: leftQuestion,
        right: rightQuestion,
      };
    },
  );

  for (const rightQuestion of rightQuestions) {
    if (usedRightIds.has(rightQuestion.id)) {
      continue;
    }
    pairs.push({
      key: `none:${rightQuestion.id}`,
      left: null,
      right: rightQuestion,
    });
  }

  return pairs;
}

function compareKeys(firstKey: string, secondKey: string): number {
  if (firstKey < secondKey) return -1;
  if (firstKey > secondKey) return 1;
  return 0;
}

function stableValueKey(value: unknown): string {
  if (value === null || value === undefined || value === "") {
    return "empty";
  }
  if (Array.isArray(value)) {
    const keys = value.map(stableValueKey);
    if (value.every((entry) => typeof entry === "string")) {
      keys.sort(compareKeys);
    }
    return `array:[${keys.join(",")}]`;
  }
  if (typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .sort(([firstKey], [secondKey]) => compareKeys(firstKey, secondKey))
      .map(
        ([key, entryValue]) =>
          `${JSON.stringify(key)}:${stableValueKey(entryValue)}`,
      );
    return `object:{${entries.join(",")}}`;
  }
  if (typeof value === "string") {
    return `string:${JSON.stringify(value)}`;
  }
  if (typeof value === "number") {
    return `number:${String(value)}`;
  }
  if (typeof value === "boolean") {
    return `boolean:${String(value)}`;
  }
  return `${typeof value}:${String(value)}`;
}

export type ComparableResponse = {
  value: unknown;
  isCompliant: boolean | null;
  isNotApplicable?: boolean;
};

function comparableAnswerKey(response: ComparableResponse): string {
  return response.isNotApplicable === true
    ? "not-applicable"
    : stableValueKey(response.value);
}

export function comparePairedResponses(params: {
  leftExists: boolean;
  rightExists: boolean;
  left: ComparableResponse;
  right: ComparableResponse;
}): ResponseDiff | null {
  if (!params.leftExists || !params.rightExists) {
    return null;
  }
  return compareResponses(params.left, params.right);
}

export function compareResponses(
  left: ComparableResponse,
  right: ComparableResponse,
): ResponseDiff {
  const leftValue = comparableAnswerKey(left);
  const rightValue = comparableAnswerKey(right);
  const answerChanged = leftValue !== rightValue;

  const leftCompliant = left.isCompliant;
  const rightCompliant = right.isCompliant;
  const complianceChanged = leftCompliant !== rightCompliant;
  const complianceImproved =
    complianceChanged &&
    rightCompliant === true &&
    (leftCompliant === null || leftCompliant === false);
  const complianceDegraded =
    complianceChanged &&
    leftCompliant === true &&
    (rightCompliant === null || rightCompliant === false);

  return {
    answerChanged,
    complianceChanged,
    complianceImproved,
    complianceDegraded,
  };
}
