export const CONDITION_OPERATORS = [
  "equals",
  "notEquals",
  "contains",
  "notContains",
  "gt",
  "lt",
  "gte",
  "lte",
  "answered",
  "notAnswered",
] as const;

export type ConditionOperator = (typeof CONDITION_OPERATORS)[number];

export const CONDITION_OPERATOR_LABELS: Record<ConditionOperator, string> = {
  equals: "equals",
  notEquals: "does not equal",
  contains: "contains",
  notContains: "does not contain",
  gt: "greater than",
  lt: "less than",
  gte: "greater than or equal to",
  lte: "less than or equal to",
  answered: "is answered",
  notAnswered: "is not answered",
};

// Operators that don't need a comparison value.
export const VALUELESS_OPERATORS: ConditionOperator[] = [
  "answered",
  "notAnswered",
];

export const MAX_EVIDENCE_FILES_PER_QUESTION = 10;
export const PORTAL_FILE_RATE_LIMIT_PER_MIN = 240;

export type PortalUploadResult =
  | {
      ok: true;
      evidence: {
        id: string;
        fileName: string;
        assessmentQuestionId: string;
      };
      fileNames: string[];
    }
  | { ok: false; error: string };

export type ConditionRule = {
  questionId: string;
  operator: ConditionOperator;
  value: string;
};

export type PortalConditionalLogic = {
  match: "all" | "any";
  rules: ConditionRule[];
};

export type PortalAnswerValue = {
  value: string | number | boolean | string[] | null;
  isNotApplicable: boolean;
};

export type PortalAnswers = Record<string, PortalAnswerValue>;

export type PortalQuestionSummary = {
  id: string;
  required: boolean;
  conditionalLogic: unknown;
};

function isOperator(value: unknown): value is ConditionOperator {
  return (
    typeof value === "string" &&
    CONDITION_OPERATORS.includes(value as ConditionOperator)
  );
}

export function parseConditionalLogic(
  logic: unknown,
): PortalConditionalLogic | null {
  if (!logic || typeof logic !== "object" || Array.isArray(logic)) {
    return null;
  }
  const record = logic as Record<string, unknown>;

  if (Array.isArray(record.rules)) {
    const rules: ConditionRule[] = [];
    for (const raw of record.rules) {
      if (!raw || typeof raw !== "object") continue;
      const rule = raw as Record<string, unknown>;
      if (typeof rule.questionId !== "string" || rule.questionId.length === 0) {
        continue;
      }
      const operator = isOperator(rule.operator) ? rule.operator : "equals";
      rules.push({
        questionId: rule.questionId,
        operator,
        value: typeof rule.value === "string" ? rule.value : "",
      });
    }
    if (rules.length === 0) return null;
    return { match: record.match === "any" ? "any" : "all", rules };
  }

  // Legacy shape: { questionId, equals }
  if (typeof record.questionId === "string" && record.questionId.length > 0) {
    return {
      match: "all",
      rules: [
        {
          questionId: record.questionId,
          operator: "equals",
          value: typeof record.equals === "string" ? record.equals : "",
        },
      ],
    };
  }

  return null;
}

function normalizeConditionString(value: unknown): string {
  return String(value ?? "")
    .trim()
    .toLowerCase();
}

function arrayAnswerContains(rawValue: unknown[], target: string): boolean {
  const normalizedTarget = normalizeConditionString(target);
  return rawValue.some(
    (entry) => normalizeConditionString(entry) === normalizedTarget,
  );
}

function parseConditionNumber(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed.length === 0) return null;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function evaluateRule(
  rule: ConditionRule,
  controllingAnswer: PortalAnswerValue | undefined,
): boolean {
  if (rule.operator === "answered") return hasAnswer(controllingAnswer);
  if (rule.operator === "notAnswered") return !hasAnswer(controllingAnswer);

  const rawValue = controllingAnswer?.isNotApplicable
    ? undefined
    : controllingAnswer?.value;

  switch (rule.operator) {
    case "equals":
    case "notEquals": {
      // Case-insensitive by design: authors type condition values as free
      // text ("Yes") while the portal emits canonical tokens ("YES") — the
      // intent is unmistakably the same answer.
      const right = normalizeConditionString(rule.value);
      const isEqual = Array.isArray(rawValue)
        ? rawValue.length === 1 &&
          normalizeConditionString(rawValue[0]) === right
        : normalizeConditionString(rawValue) === right;
      return rule.operator === "equals" ? isEqual : !isEqual;
    }
    case "contains":
      if (Array.isArray(rawValue)) {
        return arrayAnswerContains(rawValue, rule.value);
      }
      return normalizeConditionString(rawValue).includes(
        normalizeConditionString(rule.value),
      );
    case "notContains":
      if (Array.isArray(rawValue)) {
        return !arrayAnswerContains(rawValue, rule.value);
      }
      return !normalizeConditionString(rawValue).includes(
        normalizeConditionString(rule.value),
      );
    case "gt":
    case "lt":
    case "gte":
    case "lte": {
      const left = parseConditionNumber(rawValue);
      const right = parseConditionNumber(rule.value);
      if (left === null || right === null) return false;
      if (rule.operator === "gt") return left > right;
      if (rule.operator === "lt") return left < right;
      if (rule.operator === "gte") return left >= right;
      return left <= right;
    }
    default:
      return true;
  }
}

type QuestionVisibilityInput = {
  id: string;
  conditionalLogic?: unknown;
};

const CURRENT_QUESTION_VISIBILITY_ID = "__current_question__";

export function isQuestionVisible(
  conditionalLogic: unknown,
  answers: PortalAnswers,
  questions?: readonly QuestionVisibilityInput[],
): boolean {
  const logic = parseConditionalLogic(conditionalLogic);
  if (!logic || logic.rules.length === 0) {
    return true;
  }
  if (!questions || questions.length === 0) {
    return logic.match === "any"
      ? logic.rules.some((rule) => evaluateRule(rule, answers[rule.questionId]))
      : logic.rules.every((rule) =>
          evaluateRule(rule, answers[rule.questionId]),
        );
  }
  const otherQuestions = questions.filter(
    (question) => question.id !== CURRENT_QUESTION_VISIBILITY_ID,
  );
  const visibility = computeQuestionVisibility(
    [
      ...otherQuestions,
      {
        id: CURRENT_QUESTION_VISIBILITY_ID,
        conditionalLogic,
      },
    ],
    answers,
  );
  return visibility.get(CURRENT_QUESTION_VISIBILITY_ID) ?? true;
}

function findCyclicQuestionIds(
  questionIds: string[],
  adjacency: Map<string, string[]>,
): Set<string> {
  const cycleIds = new Set<string>();
  const visited = new Set<string>();
  const onStack = new Set<string>();
  const path: string[] = [];

  const visit = (questionId: string): void => {
    if (onStack.has(questionId)) {
      const cycleStart = path.indexOf(questionId);
      for (let index = cycleStart; index < path.length; index += 1) {
        cycleIds.add(path[index]);
      }
      return;
    }
    if (visited.has(questionId)) {
      return;
    }
    onStack.add(questionId);
    path.push(questionId);
    for (const controllerId of adjacency.get(questionId) ?? []) {
      visit(controllerId);
    }
    path.pop();
    onStack.delete(questionId);
    visited.add(questionId);
  };

  for (const questionId of questionIds) {
    visit(questionId);
  }
  return cycleIds;
}

export function hasConditionalLogicCycle(
  questions: readonly { id: string; conditionalLogic?: unknown }[],
): boolean {
  const questionIds = questions.map((question) => question.id);
  const knownIds = new Set(questionIds);
  const adjacency = new Map<string, string[]>();
  for (const question of questions) {
    const logic = parseConditionalLogic(question.conditionalLogic);
    const controllers = (logic?.rules ?? [])
      .map((rule) => rule.questionId)
      .filter((questionId) => knownIds.has(questionId));
    adjacency.set(question.id, [...new Set(controllers)]);
  }
  return findCyclicQuestionIds(questionIds, adjacency).size > 0;
}

export function computeQuestionVisibility(
  questions: readonly QuestionVisibilityInput[],
  answers: PortalAnswers,
): Map<string, boolean> {
  const questionsById = new Map(
    questions.map((question) => [question.id, question]),
  );
  const logicById = new Map<string, PortalConditionalLogic | null>();
  const adjacency = new Map<string, string[]>();
  for (const question of questions) {
    const logic = parseConditionalLogic(question.conditionalLogic);
    logicById.set(question.id, logic);
    const controllerIds = new Set<string>();
    for (const rule of logic?.rules ?? []) {
      if (questionsById.has(rule.questionId)) {
        controllerIds.add(rule.questionId);
      }
    }
    adjacency.set(question.id, [...controllerIds]);
  }
  const cycleIds = findCyclicQuestionIds(
    questions.map((question) => question.id),
    adjacency,
  );

  const visibility = new Map<string, boolean>();
  const resolving = new Set<string>();

  const resolveVisibility = (questionId: string): boolean => {
    if (cycleIds.has(questionId)) {
      visibility.set(questionId, false);
      return false;
    }
    const cached = visibility.get(questionId);
    if (cached !== undefined) {
      return cached;
    }
    const question = questionsById.get(questionId);
    if (!question) {
      return true;
    }
    if (resolving.has(questionId)) {
      return false;
    }
    resolving.add(questionId);

    const logic = logicById.get(questionId) ?? null;
    let visible = true;
    if (logic && logic.rules.length > 0) {
      const evaluate = (rule: ConditionRule): boolean => {
        const controller = questionsById.get(rule.questionId);
        if (controller && !resolveVisibility(rule.questionId)) {
          return false;
        }
        return evaluateRule(rule, answers[rule.questionId]);
      };
      visible =
        logic.match === "any"
          ? logic.rules.some(evaluate)
          : logic.rules.every(evaluate);
    }

    resolving.delete(questionId);
    visibility.set(questionId, visible);
    return visible;
  };

  for (const question of questions) {
    resolveVisibility(question.id);
  }
  return visibility;
}

/**
 * Remaps each rule's questionId using the provided old→new id map (used when
 * cloning a template). Returns the remapped JSON or null when there's nothing.
 */
export function remapConditionalLogic(
  logic: unknown,
  idMap: Map<string, string>,
): PortalConditionalLogic | null {
  const parsed = parseConditionalLogic(logic);
  if (!parsed) return null;
  const rules = parsed.rules
    .map((rule) => {
      const mapped = idMap.get(rule.questionId);
      return mapped ? { ...rule, questionId: mapped } : null;
    })
    .filter((rule): rule is ConditionRule => rule !== null);
  if (rules.length === 0) return null;
  return { match: parsed.match, rules };
}

export type ConditionalSummaryTranslator = (
  key: string,
  values?: Record<string, string | number>,
) => string;

export function summarizeConditionalLogic(
  logic: unknown,
  questionText: Map<string, string>,
  translate?: ConditionalSummaryTranslator,
): string | null {
  const parsed = parseConditionalLogic(logic);
  if (!parsed) return null;
  const fallbackQuestion = translate
    ? translate("questionFallback")
    : "a question";
  const shownIf = translate ? translate("shownIf") : "Shown if";
  const andJoiner = translate ? translate("and") : "AND";
  const orJoiner = translate ? translate("or") : "OR";
  const parts = parsed.rules.map((rule) => {
    const label = questionText.get(rule.questionId) ?? fallbackQuestion;
    const short = label.length > 40 ? `${label.slice(0, 40)}…` : label;
    const operatorLabel = translate
      ? translate(`operators.${rule.operator}`)
      : CONDITION_OPERATOR_LABELS[rule.operator];
    return VALUELESS_OPERATORS.includes(rule.operator)
      ? `“${short}” ${operatorLabel}`
      : `“${short}” ${operatorLabel} ${rule.value}`;
  });
  const joiner = parsed.match === "any" ? orJoiner : andJoiner;
  return `${shownIf} ${parts.join(` ${joiner} `)}`;
}

export function toPortalAnswerValue(
  value: unknown,
): PortalAnswerValue["value"] {
  if (value === null || value === undefined) {
    return null;
  }
  if (Array.isArray(value)) {
    return value.map(String);
  }
  if (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  ) {
    return value;
  }
  return String(value);
}

export function computeVisibleQuestionIds(
  questions: readonly QuestionVisibilityInput[],
  responses: readonly {
    assessmentQuestionId: string;
    value: unknown;
    isNotApplicable: boolean;
  }[],
): Set<string> {
  const answers: PortalAnswers = {};
  for (const response of responses) {
    answers[response.assessmentQuestionId] = {
      value: toPortalAnswerValue(response.value),
      isNotApplicable: response.isNotApplicable,
    };
  }
  const visibility = computeQuestionVisibility(questions, answers);
  return new Set(
    questions
      .filter((question) => visibility.get(question.id) !== false)
      .map((question) => question.id),
  );
}

export function portalEvidenceAnswer(
  fileNames: string[],
): Pick<PortalAnswerValue, "value" | "isNotApplicable"> {
  return {
    value: fileNames.length > 0 ? fileNames : null,
    isNotApplicable: false,
  };
}

export function hasAnswer(answer: PortalAnswerValue | undefined): boolean {
  if (!answer) {
    return false;
  }
  if (answer.isNotApplicable) {
    return true;
  }
  const { value } = answer;
  if (value === null || value === undefined) {
    return false;
  }
  if (Array.isArray(value)) {
    return value.length > 0;
  }
  if (typeof value === "string") {
    return value.trim().length > 0;
  }
  return true;
}

export function findMissingRequiredQuestions<T extends PortalQuestionSummary>(
  questions: T[],
  answers: PortalAnswers,
): T[] {
  const visibility = computeQuestionVisibility(questions, answers);
  return questions.filter((question) => {
    if (!question.required) {
      return false;
    }
    if (visibility.get(question.id) === false) {
      return false;
    }
    return !hasAnswer(answers[question.id]);
  });
}

// Vendor-facing review policy: internal reviewer notes are private unless the
// reviewer explicitly requested clarification - that is the one decision
// whose note is meant to be read by the vendor (it drives their rework).
export function isNoteVisibleToVendor(decision: string): boolean {
  return decision === "CLARIFICATION_REQUESTED";
}

// Maximum length of any comment body - enforced identically on the vendor
// portal and for internal reviewers.
export const COMMENT_MAX_LENGTH = 2000;
export const REVIEW_NOTE_MAX_LENGTH = 2000;
