import { z } from "zod";

import { CONDITION_OPERATORS } from "@/lib/portal";

export const QUESTION_TYPES = [
  "YES_NO",
  "MULTIPLE_CHOICE",
  "FREE_TEXT",
  "FILE_UPLOAD",
  "DATE",
  "NUMERIC",
  "COMBOBOX",
  "MULTI_SELECT",
  "RATING",
  "URL",
  "EMAIL",
  "CHECKBOX",
] as const;

export const RISK_WEIGHTS = ["CRITICAL", "HIGH", "MEDIUM", "LOW"] as const;

export const QUESTION_TYPE_LABELS: Record<
  (typeof QUESTION_TYPES)[number],
  string
> = {
  YES_NO: "Yes / No",
  MULTIPLE_CHOICE: "Single choice (pick one)",
  FREE_TEXT: "Free text",
  FILE_UPLOAD: "File upload",
  DATE: "Date",
  NUMERIC: "Numeric",
  COMBOBOX: "Combobox",
  MULTI_SELECT: "Multi‑select (pick many)",
  RATING: "Rating (1‑5)",
  URL: "URL",
  EMAIL: "Email",
  CHECKBOX: "Checkbox (acknowledgment)",
};

export const RISK_WEIGHT_LABELS: Record<(typeof RISK_WEIGHTS)[number], string> =
  {
    CRITICAL: "Critical",
    HIGH: "High",
    MEDIUM: "Medium",
    LOW: "Low",
  };

export const TEMPLATE_NAME_MAX_LENGTH = 200;
export const TEMPLATE_DESCRIPTION_MAX_LENGTH = 10000;
export const SECTION_TITLE_MAX_LENGTH = 200;
export const QUESTION_TEXT_MAX_LENGTH = 2000;
export const QUESTION_HELP_TEXT_MAX_LENGTH = 10000;
export const QUESTION_OPTIONS_MAX_COUNT = 100;
export const QUESTION_OPTION_MAX_LENGTH = 500;
export const QUESTION_EXPECTED_ANSWER_MAX_LENGTH = 2000;
export const QUESTION_EXPECTED_ANSWER_MAX_ITEMS = 100;
export const CONDITIONAL_RULES_MAX_COUNT = 50;
export const CONDITION_VALUE_MAX_LENGTH = 1000;

export const templateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Template name is required")
    .max(TEMPLATE_NAME_MAX_LENGTH, "Template name is too long"),
  description: z
    .string()
    .trim()
    .max(TEMPLATE_DESCRIPTION_MAX_LENGTH, "Description is too long")
    .optional()
    .default(""),
});
export type TemplateInput = z.infer<typeof templateSchema>;

export type TemplateValidationErrorKey =
  | "invalidInput"
  | "nameRequired"
  | "nameTooLong"
  | "questionTextRequired"
  | "optionsRequired";

export function templateValidationErrorKey(
  error: z.ZodError,
): TemplateValidationErrorKey {
  const firstIssue = error.issues[0];
  if (!firstIssue) {
    return "invalidInput";
  }
  if (firstIssue.path[0] === "name") {
    return firstIssue.code === "too_big" ? "nameTooLong" : "nameRequired";
  }
  if (firstIssue.path[0] === "text") {
    return "questionTextRequired";
  }
  if (firstIssue.path[0] === "options") {
    return "optionsRequired";
  }
  return "invalidInput";
}

export const sectionSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Section title is required")
    .max(SECTION_TITLE_MAX_LENGTH, "Section title is too long"),
});
export type SectionInput = z.infer<typeof sectionSchema>;

export const conditionRuleSchema = z.object({
  questionId: z.string().min(1),
  operator: z.enum(CONDITION_OPERATORS),
  value: z
    .string()
    .trim()
    .max(CONDITION_VALUE_MAX_LENGTH, "Condition value is too long")
    .optional()
    .default(""),
});

export const conditionalLogicSchema = z.object({
  match: z.enum(["all", "any"]).default("all"),
  rules: z
    .array(conditionRuleSchema)
    .max(CONDITIONAL_RULES_MAX_COUNT)
    .default([]),
});
export type ConditionalLogicInput = z.infer<typeof conditionalLogicSchema>;

export const questionSchema = z
  .object({
    text: z
      .string()
      .trim()
      .min(1, "Question text is required")
      .max(QUESTION_TEXT_MAX_LENGTH, "Question text is too long"),
    helpText: z
      .string()
      .trim()
      .max(QUESTION_HELP_TEXT_MAX_LENGTH, "Help text is too long")
      .optional()
      .default(""),
    type: z.enum(QUESTION_TYPES),
    riskWeight: z.enum(RISK_WEIGHTS).default("MEDIUM"),
    required: z.boolean().default(true),
    options: z
      .array(
        z
          .string()
          .trim()
          .min(1)
          .max(QUESTION_OPTION_MAX_LENGTH, "Option is too long"),
      )
      .max(QUESTION_OPTIONS_MAX_COUNT)
      .default([]),
    expectedAnswer: z
      .union([
        z
          .string()
          .trim()
          .max(
            QUESTION_EXPECTED_ANSWER_MAX_LENGTH,
            "Expected answer is too long",
          ),
        z.number(),
        z
          .array(z.string().trim().max(QUESTION_OPTION_MAX_LENGTH))
          .max(QUESTION_EXPECTED_ANSWER_MAX_ITEMS),
      ])
      .optional()
      .default(""),
    conditionalLogic: conditionalLogicSchema.default({
      match: "all",
      rules: [],
    }),
    controlIds: z.array(z.string()).default([]),
  })
  .superRefine((data, ctx) => {
    if (
      (data.type === "MULTIPLE_CHOICE" ||
        data.type === "COMBOBOX" ||
        data.type === "MULTI_SELECT") &&
      data.options.length === 0
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["options"],
        message: "Choice questions require at least one option.",
      });
    }
    if (expectedAnswerErrorKey(data.type, data.expectedAnswer)) {
      ctx.addIssue({
        code: "custom",
        path: ["expectedAnswer"],
        message: "Expected answer has an invalid shape for this question type.",
      });
    }
    if (
      expectedAnswerOptionErrorKey(data.type, data.options, data.expectedAnswer)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["expectedAnswer"],
        message: "Expected answer must match one of the configured options.",
      });
    }
  });
export type QuestionInput = z.infer<typeof questionSchema>;

export type QuestionType = (typeof QUESTION_TYPES)[number];

export type ExpectedAnswerErrorKey =
  | "multiSelectArray"
  | "choiceStringOrArray"
  | "numeric"
  | "yesNoCheckboxString";

export function expectedAnswerErrorKey(
  type: QuestionType,
  value: unknown,
): ExpectedAnswerErrorKey | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (type === "MULTI_SELECT") {
    if (typeof value === "string" && value.trim() === "") {
      return null;
    }
    if (
      !Array.isArray(value) ||
      value.some((entry) => typeof entry !== "string")
    ) {
      return "multiSelectArray";
    }
    return null;
  }
  if (type === "MULTIPLE_CHOICE" || type === "COMBOBOX") {
    if (typeof value === "string") {
      return null;
    }
    if (
      Array.isArray(value) &&
      value.every((entry) => typeof entry === "string")
    ) {
      return null;
    }
    return "choiceStringOrArray";
  }
  if (type === "NUMERIC" || type === "RATING") {
    if (typeof value === "string" && value.trim() === "") {
      return null;
    }
    return typeof value === "number" ? null : "numeric";
  }
  if (type === "YES_NO" || type === "CHECKBOX") {
    return typeof value === "string" ? null : "yesNoCheckboxString";
  }
  return null;
}

export function expectedAnswerOptionErrorKey(
  type: QuestionType,
  options: readonly string[],
  value: unknown,
): "optionMissing" | null {
  if (
    type !== "MULTI_SELECT" &&
    type !== "MULTIPLE_CHOICE" &&
    type !== "COMBOBOX"
  ) {
    return null;
  }
  if (value === null || value === undefined || value === "") {
    return null;
  }
  const answers =
    typeof value === "string"
      ? [value]
      : Array.isArray(value)
        ? value.filter((entry): entry is string => typeof entry === "string")
        : [];
  if (answers.length === 0) {
    return null;
  }
  const trimmedOptions = new Set(options.map((option) => option.trim()));
  for (const answer of answers) {
    const trimmedAnswer = answer.trim();
    if (trimmedAnswer.length === 0) {
      continue;
    }
    if (!trimmedOptions.has(trimmedAnswer)) {
      return "optionMissing";
    }
  }
  return null;
}

export function validateExpectedAnswer(
  type: QuestionType,
  value: unknown,
): string | null {
  const errorKey = expectedAnswerErrorKey(type, value);
  switch (errorKey) {
    case "multiSelectArray":
      return "MULTI_SELECT expectedAnswer must be an array of strings.";
    case "choiceStringOrArray":
      return `${type} expectedAnswer must be a string or an array of strings.`;
    case "numeric":
      return "NUMERIC/RATING expectedAnswer must be a number.";
    case "yesNoCheckboxString":
      return `${type} expectedAnswer must be a string.`;
    default:
      return null;
  }
}

export function normalizeExpectedAnswerForEditor(
  value: unknown,
): string | number | string[] {
  if (value === null || value === undefined) {
    return "";
  }
  if (Array.isArray(value)) {
    return value.map((entry) => String(entry));
  }
  if (typeof value === "number" || typeof value === "string") {
    return value;
  }
  return String(value);
}
