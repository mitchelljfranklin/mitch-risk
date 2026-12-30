"use client";

import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import {
  type ChangeEvent,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { MarkdownContent } from "@/components/markdown-content";
import { ProgressBar } from "@/components/progress-bar";
import { SectionCard } from "@/components/section-card";
import {
  removePortalEvidenceAction,
  saveProgressAction,
  submitPortalAction,
  vendorAddCommentAction,
  type SaveProgressResult,
} from "@/lib/actions/portal";
import {
  COMMENT_MAX_LENGTH,
  computeQuestionVisibility,
  findMissingRequiredQuestions,
  hasAnswer,
  type PortalAnswers,
  type PortalAnswerValue,
  portalEvidenceAnswer,
  type PortalUploadResult,
} from "@/lib/portal";
import { createPortalSaveRevisionTracker } from "@/lib/portal-save-revision";
import { createSerialTaskQueue } from "@/lib/serial-task-queue";
import { getUploadExtension } from "@/lib/upload-filename";

type PortalQuestion = {
  id: string;
  sectionTitle: string;
  text: string;
  helpText: string | null;
  type: string;
  required: boolean;
  options: string[];
  conditionalLogic: unknown;
};

type PortalInitialAnswer = {
  assessmentQuestionId: string;
  value: string | number | boolean | string[] | null;
  isNotApplicable: boolean;
};

type PortalEvidence = {
  id: string;
  fileName: string;
  assessmentQuestionId: string | null;
};

type PortalComment = {
  id: string;
  assessmentQuestionId: string | null;
  authorType: string;
  authorName: string;
  body: string;
  createdAt: Date;
};

type PortalReview = {
  decision: string;
  note: string | null;
};

type PortalQuestionnaireProps = {
  token: string;
  title: string;
  vendorName: string;
  tokenExpiresAt: string | null;
  initialSaveRevision: number;
  questions: PortalQuestion[];
  initialAnswers: PortalInitialAnswer[];
  initialEvidence: PortalEvidence[];
  reviewByQuestionId?: Record<string, PortalReview>;
  initialComments?: PortalComment[];
  maxUploadMb?: number;
  allowedExtensions?: string[];
};

type EvidenceMap = Record<string, { id: string; fileName: string }[]>;

const AUTOSAVE_DELAY_MS = 800;

function questionLabelId(questionId: string) {
  return `question-${questionId}-label`;
}

function questionHelpId(questionId: string) {
  return `question-${questionId}-help`;
}

function buildInitialAnswers(initial: PortalInitialAnswer[]): PortalAnswers {
  const answers: PortalAnswers = {};
  for (const item of initial) {
    answers[item.assessmentQuestionId] = {
      value: item.value,
      isNotApplicable: item.isNotApplicable,
    };
  }
  return answers;
}

function buildInitialEvidence(initial: PortalEvidence[]): EvidenceMap {
  const evidenceByQuestion: EvidenceMap = {};
  for (const item of initial) {
    if (!item.assessmentQuestionId) {
      continue;
    }
    const filesForQuestion =
      evidenceByQuestion[item.assessmentQuestionId] ?? [];
    filesForQuestion.push({ id: item.id, fileName: item.fileName });
    evidenceByQuestion[item.assessmentQuestionId] = filesForQuestion;
  }
  return evidenceByQuestion;
}

type VisibleSection = { title: string; questions: PortalQuestion[] };

// Ordered sections containing only questions whose conditional logic passes
// for the given answers — the basis for both rendering and step navigation.
function groupVisibleSections(
  questions: PortalQuestion[],
  answers: PortalAnswers,
): VisibleSection[] {
  const visibility = computeQuestionVisibility(questions, answers);
  const questionsBySection = new Map<string, PortalQuestion[]>();
  for (const question of questions) {
    if (visibility.get(question.id) === false) {
      continue;
    }
    const questionsForSection =
      questionsBySection.get(question.sectionTitle) ?? [];
    questionsForSection.push(question);
    questionsBySection.set(question.sectionTitle, questionsForSection);
  }
  return [...questionsBySection.entries()].map(([title, sectionQuestions]) => ({
    title,
    questions: sectionQuestions,
  }));
}

function isAnswered(answer: PortalAnswerValue | undefined): boolean {
  return hasAnswer(answer);
}

export function PortalQuestionnaire({
  token,
  title,
  vendorName,
  tokenExpiresAt,
  initialSaveRevision,
  questions,
  initialAnswers,
  initialEvidence,
  reviewByQuestionId = {},
  initialComments = [],
  maxUploadMb = 20,
  allowedExtensions = ["pdf", "docx", "xlsx"],
}: PortalQuestionnaireProps) {
  const router = useRouter();
  const translations = useTranslations("Portal.questionnaire");
  const uploadTranslations = useTranslations("Portal.upload");
  const dateFormatter = useFormatter();
  const [answers, setAnswers] = useState<PortalAnswers>(() =>
    buildInitialAnswers(initialAnswers),
  );
  const [evidence, setEvidence] = useState<EvidenceMap>(() =>
    buildInitialEvidence(initialEvidence),
  );
  const [saveStatus, setSaveStatus] = useState<
    "idle" | "saving" | "saved" | "error" | "conflict"
  >("idle");
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadingQuestion, setUploadingQuestion] = useState<string | null>(
    null,
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const isFirstRender = useRef(true);

  // --- step navigation (multi-section questionnaires only) ---
  // Resume at the first section that still has an unanswered required
  // question; a fully-completed load lands on the first section.
  const [sectionCursor, setSectionCursor] = useState<number>(() => {
    const answersAtLoad = buildInitialAnswers(initialAnswers);
    const groups = groupVisibleSections(questions, answersAtLoad);
    if (groups.length <= 1) {
      return 0;
    }
    const firstIncomplete = groups.findIndex((group) =>
      group.questions.some(
        (question) =>
          question.required && !isAnswered(answersAtLoad[question.id]),
      ),
    );
    return firstIncomplete === -1 ? 0 : firstIncomplete;
  });
  const [showReview, setShowReview] = useState(false);
  const [continueWarned, setContinueWarned] = useState(false);
  const [highlightedQuestionId, setHighlightedQuestionId] = useState<
    string | null
  >(null);

  const [comments, setComments] = useState<PortalComment[]>(initialComments);
  const [commentText, setCommentText] = useState<Record<string, string>>({});
  const [commentError, setCommentError] = useState<
    Record<string, string | undefined>
  >({});
  const [sendingComment, setSendingComment] = useState(false);
  const [expiry, setExpiry] = useState<
    { kind: "expired" } | { kind: "hours" | "minutes"; value: number } | null
  >(null);
  const [isLinkExpired, setIsLinkExpired] = useState(false);

  async function handleVendorComment(questionId: string) {
    const body = commentText[questionId]?.trim();
    if (!body) {
      return;
    }
    setSendingComment(true);
    setCommentError((previous) => ({ ...previous, [questionId]: undefined }));
    try {
      const result = await vendorAddCommentAction(token, questionId, body);
      if (!result.ok) {
        setCommentError((previous) => ({
          ...previous,
          [questionId]: translations("commentFailed"),
        }));
        return;
      }
      setComments((previous) => [
        ...previous,
        {
          id: `local-${Date.now()}`,
          assessmentQuestionId: questionId,
          authorType: "VENDOR",
          authorName: translations("vendorAuthor"),
          body,
          createdAt: new Date(),
        },
      ]);
      setCommentText((previous) => ({ ...previous, [questionId]: "" }));
    } catch {
      setCommentError((previous) => ({
        ...previous,
        [questionId]: translations("commentFailed"),
      }));
    } finally {
      setSendingComment(false);
    }
  }

  async function handleRemoveEvidence(evidenceId: string, questionId: string) {
    setUploadError(null);
    const result = await removePortalEvidenceAction(evidenceId, token);
    if (!result.ok) {
      setUploadError(uploadTranslations("failed"));
      return;
    }
    setEvidence((current) => ({
      ...current,
      [questionId]: (current[questionId] ?? []).filter(
        (file) => file.id !== evidenceId,
      ),
    }));
    setAnswer(questionId, portalEvidenceAnswer(result.fileNames));
    router.refresh();
  }

  const answersRef = useRef(answers);
  const [saveRevisionTracker] = useState(() =>
    createPortalSaveRevisionTracker(initialSaveRevision),
  );
  const [enqueueSave] = useState(createSerialTaskQueue);
  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);
  useEffect(() => {
    saveRevisionTracker.syncFromServer(initialSaveRevision);
  }, [initialSaveRevision, saveRevisionTracker]);

  type PortalSaveOutcome =
    | { ok: true }
    | {
        ok: false;
        reason: Exclude<SaveProgressResult, { ok: true }>["reason"] | "network";
      };

  function performSave(): Promise<PortalSaveOutcome> {
    return enqueueSave(async (): Promise<PortalSaveOutcome> => {
      if (saveRevisionTracker.isConflicted()) {
        setSaveStatus("conflict");
        return { ok: false, reason: "stale" };
      }
      setSaveStatus("saving");
      if (isLinkExpired) {
        // Nothing can be persisted on an expired link — surface it instead of
        // silently failing on every keystroke.
        setSaveStatus("error");
        return { ok: false, reason: "linkInvalid" };
      }
      const payload = Object.entries(answersRef.current).map(
        ([assessmentQuestionId, answer]) => ({
          assessmentQuestionId,
          value: answer.value,
          isNotApplicable: answer.isNotApplicable,
        }),
      );
      const revision = saveRevisionTracker.nextRevision();
      if (revision === null) {
        setSaveStatus("conflict");
        return { ok: false, reason: "stale" };
      }
      try {
        const result = await saveProgressAction(token, payload, revision);
        if (result.ok) {
          setSaveStatus("saved");
          setLastSavedAt(new Date());
          return { ok: true };
        }
        if (result.reason === "stale") {
          saveRevisionTracker.markStale(revision);
          setSaveStatus("conflict");
        } else {
          setSaveStatus("error");
        }
        return { ok: false, reason: result.reason };
      } catch {
        setSaveStatus("error");
        return { ok: false, reason: "network" };
      }
    });
  }

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    const handle = window.setTimeout(() => {
      void performSave();
    }, AUTOSAVE_DELAY_MS);

    return () => window.clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answers, token]);

  // Token expiry countdown — updates every minute.
  useEffect(() => {
    if (!tokenExpiresAt) return;
    function update() {
      const remaining = new Date(tokenExpiresAt!).getTime() - Date.now();
      if (remaining <= 0) {
        setExpiry({ kind: "expired" });
        setIsLinkExpired(true);
        return;
      }
      setIsLinkExpired(false);
      const hours = Math.floor(remaining / (1000 * 60 * 60));
      const minutes = Math.floor((remaining % (1000 * 60 * 60)) / (1000 * 60));
      if (hours > 24) {
        setExpiry(null);
        return;
      }
      if (hours > 0) {
        setExpiry({ kind: "hours", value: hours });
      } else {
        setExpiry({ kind: "minutes", value: minutes });
      }
    }
    update();
    const interval = setInterval(update, 60_000);
    return () => clearInterval(interval);
  }, [tokenExpiresAt]);

  // Sections containing only currently-visible questions — the step list for
  // multi-section questionnaires. Hidden questions drop out automatically, so
  // fully-gated sections disappear from navigation.
  const steppedSections = useMemo(
    () => groupVisibleSections(questions, answers),
    [questions, answers],
  );
  const isStepped = steppedSections.length > 1;

  function setAnswer(questionId: string, partial: Partial<PortalAnswerValue>) {
    setAnswers((current) => {
      const existing = current[questionId] ?? {
        value: null,
        isNotApplicable: false,
      };
      return { ...current, [questionId]: { ...existing, ...partial } };
    });
    if (highlightedQuestionId) {
      setHighlightedQuestionId(null);
    }
  }

  async function handleFileUpload(
    questionId: string,
    event: ChangeEvent<HTMLInputElement>,
  ) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) {
      return;
    }
    setUploadError(null);

    const extension = getUploadExtension(file.name);
    if (!allowedExtensions.includes(extension)) {
      setUploadError(uploadTranslations("badType", { ext: extension }));
      input.value = "";
      return;
    }
    if (file.size > maxUploadMb * 1024 * 1024) {
      setUploadError(uploadTranslations("tooLarge", { max: maxUploadMb }));
      input.value = "";
      return;
    }

    setUploadingQuestion(questionId);
    const formData = new FormData();
    formData.set("assessmentQuestionId", questionId);
    formData.set("file", file);

    try {
      const response = await fetch(
        `/api/portal/${encodeURIComponent(token)}/evidence`,
        {
          method: "POST",
          body: formData,
        },
      );
      const result = (await response.json()) as PortalUploadResult;
      if (result.ok) {
        setEvidence((current) => ({
          ...current,
          [questionId]: [
            ...(current[questionId] ?? []),
            { id: result.evidence.id, fileName: result.evidence.fileName },
          ],
        }));
        setAnswer(questionId, portalEvidenceAnswer(result.fileNames));
        router.refresh();
      } else {
        setUploadError(result.error);
      }
    } catch {
      setUploadError(uploadTranslations("failed"));
    } finally {
      setUploadingQuestion(null);
      input.value = "";
    }
  }

  async function handleSubmit() {
    setIsSubmitting(true);
    setSubmitError(null);
    let saveCompleted = false;
    let didSubmit = false;

    try {
      const saved = await performSave();
      if (!saved.ok) {
        if (saved.reason === "rateLimited") {
          setSubmitError(translations("rateLimited"));
        } else if (saved.reason === "linkInvalid") {
          setSubmitError(translations("linkInvalid"));
        } else if (saved.reason === "locked") {
          setSubmitError(translations("locked"));
        } else if (saved.reason === "stale") {
          setSubmitError(translations("conflict"));
        } else {
          setSubmitError(translations("saveError"));
        }
        return;
      }
      saveCompleted = true;

      const result = await submitPortalAction(token);
      if (result.ok) {
        didSubmit = true;
        router.refresh();
        return;
      }

      if (result.reason === "missingRequired") {
        setSubmitError(
          translations("missingRequired", { count: result.missing }),
        );
        // Jump to the section containing the first missing answer and highlight
        // it so the vendor never has to hunt.
        const firstMissingId = result.missingQuestionIds[0];
        if (!firstMissingId) {
          return;
        }
        const ownerIndex = steppedSections.findIndex((group) =>
          group.questions.some((question) => question.id === firstMissingId),
        );
        if (ownerIndex !== -1) {
          setSectionCursor(ownerIndex);
          setShowReview(false);
          setContinueWarned(false);
        }
        setHighlightedQuestionId(firstMissingId);
        return;
      }
      if (result.reason === "rateLimited") {
        setSubmitError(translations("rateLimited"));
        return;
      }
      if (result.reason === "locked") {
        setSubmitError(translations("locked"));
        return;
      }
      setSubmitError(translations("linkInvalid"));
    } catch {
      setSubmitError(
        translations(saveCompleted ? "submitFailed" : "saveError"),
      );
    } finally {
      if (!didSubmit) {
        setIsSubmitting(false);
      }
    }
  }

  function renderInput(question: PortalQuestion) {
    const answer = answers[question.id] ?? {
      value: null,
      isNotApplicable: false,
    };
    const disabled = answer.isNotApplicable;
    const { value } = answer;
    const labelId = questionLabelId(question.id);
    const helpId = question.helpText ? questionHelpId(question.id) : undefined;
    const required = question.required || undefined;

    if (question.type === "YES_NO") {
      return (
        <RadioGroup
          value={typeof value === "string" ? value : ""}
          onValueChange={(nextValue) =>
            setAnswer(question.id, { value: nextValue })
          }
          disabled={disabled}
          aria-labelledby={labelId}
          aria-describedby={helpId}
          aria-required={required}
          className="flex gap-4"
        >
          <div className="flex items-center gap-2">
            <RadioGroupItem value="YES" id={`${question.id}-yes`} />
            <Label htmlFor={`${question.id}-yes`}>{translations("yes")}</Label>
          </div>
          <div className="flex items-center gap-2">
            <RadioGroupItem value="NO" id={`${question.id}-no`} />
            <Label htmlFor={`${question.id}-no`}>{translations("no")}</Label>
          </div>
        </RadioGroup>
      );
    }

    if (question.type === "MULTIPLE_CHOICE") {
      return (
        <RadioGroup
          value={typeof value === "string" ? value : ""}
          onValueChange={(nextValue) =>
            setAnswer(question.id, { value: nextValue })
          }
          disabled={disabled}
          aria-labelledby={labelId}
          aria-describedby={helpId}
          aria-required={required}
        >
          {question.options.map((option) => (
            <div key={option} className="flex items-center gap-2">
              <RadioGroupItem value={option} id={`${question.id}-${option}`} />
              <Label htmlFor={`${question.id}-${option}`}>{option}</Label>
            </div>
          ))}
        </RadioGroup>
      );
    }

    if (question.type === "FREE_TEXT") {
      return (
        <Textarea
          disabled={disabled}
          value={typeof value === "string" ? value : ""}
          onChange={(event) =>
            setAnswer(question.id, { value: event.target.value })
          }
          aria-labelledby={labelId}
          aria-describedby={helpId}
          aria-required={required}
        />
      );
    }

    if (question.type === "NUMERIC") {
      return (
        <Input
          type="number"
          className="max-w-xs"
          disabled={disabled}
          value={value === null || value === undefined ? "" : String(value)}
          onChange={(event) =>
            setAnswer(question.id, {
              value:
                event.target.value === "" ? null : Number(event.target.value),
            })
          }
          aria-labelledby={labelId}
          aria-describedby={helpId}
          aria-required={required}
        />
      );
    }

    if (question.type === "DATE") {
      return (
        <Input
          type="date"
          className="max-w-xs"
          disabled={disabled}
          value={typeof value === "string" ? value : ""}
          onChange={(event) =>
            setAnswer(question.id, { value: event.target.value })
          }
          aria-labelledby={labelId}
          aria-describedby={helpId}
          aria-required={required}
        />
      );
    }

    if (question.type === "FILE_UPLOAD") {
      const isUploading = uploadingQuestion === question.id;
      const accept = allowedExtensions
        .map((extension) => `.${extension}`)
        .join(",");
      return (
        <div className="flex flex-col gap-2">
          <Input
            type="file"
            accept={accept}
            disabled={disabled || isUploading}
            onChange={(event) => handleFileUpload(question.id, event)}
            aria-labelledby={labelId}
            aria-describedby={helpId}
            aria-required={required}
          />
          <p className="text-muted-foreground text-xs">
            {translations("maxUpload", {
              maxUploadMb,
              extensions: allowedExtensions.join(", "),
            })}
            {isUploading ? translations("uploading") : null}
          </p>
          {(evidence[question.id] ?? []).map((file) => (
            <span
              key={file.id}
              className="text-muted-foreground flex items-center gap-2 text-xs"
            >
              {translations("uploaded", { fileName: file.fileName })}
              <button
                type="button"
                className="text-destructive hover:underline"
                onClick={() => handleRemoveEvidence(file.id, question.id)}
              >
                {translations("remove")}
              </button>
            </span>
          ))}
        </div>
      );
    }

    if (question.type === "COMBOBOX") {
      return (
        <Select
          value={typeof value === "string" ? value : ""}
          onValueChange={(nextValue) =>
            setAnswer(question.id, { value: nextValue })
          }
          disabled={disabled}
        >
          <SelectTrigger
            className="max-w-xs"
            aria-labelledby={labelId}
            aria-describedby={helpId}
            aria-required={required}
          >
            <SelectValue placeholder={translations("selectPlaceholder")} />
          </SelectTrigger>
          <SelectContent>
            {question.options.map((option) => (
              <SelectItem key={option} value={option}>
                {option}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      );
    }

    if (question.type === "MULTI_SELECT") {
      const selected: string[] = Array.isArray(value)
        ? (value as string[])
        : [];
      return (
        <div
          className="flex flex-col gap-2"
          role="group"
          aria-labelledby={labelId}
          aria-describedby={helpId}
        >
          {question.options.map((option) => {
            const isChecked = selected.includes(option);
            return (
              <div key={option} className="flex items-center gap-2">
                <Checkbox
                  id={`${question.id}-${option}`}
                  checked={isChecked}
                  disabled={disabled}
                  onCheckedChange={(checked) => {
                    const next = checked
                      ? [...selected, option]
                      : selected.filter((value) => value !== option);
                    setAnswer(question.id, { value: next });
                  }}
                />
                <Label htmlFor={`${question.id}-${option}`}>{option}</Label>
              </div>
            );
          })}
        </div>
      );
    }

    if (question.type === "RATING") {
      return (
        <RadioGroup
          value={value !== null && value !== undefined ? String(value) : ""}
          onValueChange={(nextValue) =>
            setAnswer(question.id, { value: Number(nextValue) })
          }
          disabled={disabled}
          aria-labelledby={labelId}
          aria-describedby={helpId}
          aria-required={required}
          className="flex gap-3"
        >
          {[1, 2, 3, 4, 5].map((rating) => (
            <div key={rating} className="flex items-center gap-1">
              <RadioGroupItem
                value={String(rating)}
                id={`${question.id}-${rating}`}
              />
              <Label htmlFor={`${question.id}-${rating}`}>{rating}</Label>
            </div>
          ))}
        </RadioGroup>
      );
    }

    if (question.type === "URL") {
      return (
        <Input
          type="url"
          className="max-w-xs"
          disabled={disabled}
          value={typeof value === "string" ? value : ""}
          onChange={(event) =>
            setAnswer(question.id, { value: event.target.value })
          }
          placeholder="https://"
          aria-labelledby={labelId}
          aria-describedby={helpId}
          aria-required={required}
        />
      );
    }

    if (question.type === "EMAIL") {
      return (
        <Input
          type="email"
          className="max-w-xs"
          disabled={disabled}
          value={typeof value === "string" ? value : ""}
          onChange={(event) =>
            setAnswer(question.id, { value: event.target.value })
          }
          placeholder="name@example.com"
          aria-labelledby={labelId}
          aria-describedby={helpId}
          aria-required={required}
        />
      );
    }

    if (question.type === "CHECKBOX") {
      return (
        <div className="flex items-center gap-2">
          <Checkbox
            id={`${question.id}-checkbox`}
            checked={Boolean(value)}
            disabled={disabled}
            onCheckedChange={(checked) =>
              setAnswer(question.id, { value: checked })
            }
            aria-labelledby={`${labelId} ${question.id}-checkbox-label`}
            aria-describedby={helpId}
            aria-required={required}
          />
          <Label
            id={`${question.id}-checkbox-label`}
            htmlFor={`${question.id}-checkbox`}
          >
            {translations("confirmStatement")}
          </Label>
        </div>
      );
    }

    return null;
  }

  // Smooth-scroll to and highlight the first unanswered required question
  // after a failed submit attempt.
  useEffect(() => {
    if (!highlightedQuestionId) return;
    document
      .getElementById(`question-${highlightedQuestionId}`)
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [highlightedQuestionId]);

  // Long steps start at the top of the form, not wherever the vendor was.
  useEffect(() => {
    if (!isStepped) return;
    window.scrollTo({ top: 0 });
  }, [sectionCursor, showReview, isStepped]);

  function renderQuestionRow(question: PortalQuestion) {
    const answer = answers[question.id];
    const isHighlighted = highlightedQuestionId === question.id;
    return (
      <div
        key={question.id}
        id={`question-${question.id}`}
        className={`flex scroll-mt-24 flex-col gap-2 px-4 py-4 transition-colors duration-300 sm:px-6 sm:py-5 ${
          isHighlighted
            ? "bg-destructive/5 ring-destructive ring-2 ring-inset"
            : ""
        }`}
      >
        <div
          id={questionLabelId(question.id)}
          dir="auto"
          className="text-sm font-medium break-words"
        >
          {question.text}
          {question.required ? (
            <span aria-hidden="true" className="text-destructive">
              {" "}
              *
            </span>
          ) : null}
        </div>
        {question.helpText ? (
          <MarkdownContent
            id={questionHelpId(question.id)}
            markdown={question.helpText}
            className="text-muted-foreground text-xs"
          />
        ) : null}
        {(() => {
          const review = reviewByQuestionId[question.id];
          if (!review || review.decision !== "CLARIFICATION_REQUESTED") {
            return null;
          }
          return (
            <div className="border-info/40 bg-info/10 rounded-lg border-s-2 p-3 text-sm">
              <p className="text-info-text text-xs font-medium">
                {translations("clarification")}
              </p>
              {review.note ? (
                <p
                  dir="auto"
                  className="text-muted-foreground mt-1 text-xs break-words"
                >
                  {review.note}
                </p>
              ) : null}
            </div>
          );
        })()}
        {renderInput(question)}
        <div className="flex items-center gap-2">
          <Checkbox
            id={`${question.id}-na`}
            checked={answer?.isNotApplicable ?? false}
            disabled={uploadingQuestion === question.id}
            onCheckedChange={(checked) =>
              setAnswer(question.id, {
                isNotApplicable: Boolean(checked),
                ...(checked ? { value: null } : {}),
              })
            }
          />
          <Label
            htmlFor={`${question.id}-na`}
            className="text-muted-foreground text-xs"
          >
            {translations("notApplicable")}
          </Label>
        </div>
        {(() => {
          const questionComments = comments.filter(
            (comment) => comment.assessmentQuestionId === question.id,
          );
          const isClarifying =
            reviewByQuestionId[question.id]?.decision ===
            "CLARIFICATION_REQUESTED";
          const canReply = isClarifying || questionComments.length > 0;
          if (!canReply) {
            return null;
          }
          return (
            <div className="flex flex-col gap-2">
              {questionComments.length > 0
                ? questionComments.map((comment) => (
                    <div
                      key={comment.id}
                      className="text-muted-foreground text-xs"
                    >
                      <span dir="auto" className="font-medium">
                        {comment.authorName}
                      </span>
                      {" · "}
                      {dateFormatter.dateTime(new Date(comment.createdAt), {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                      })}
                      <p dir="auto" className="mt-0.5 text-sm break-words">
                        {comment.body}
                      </p>
                    </div>
                  ))
                : null}
              {canReply ? (
                <div className="flex items-start gap-2">
                  <Textarea
                    className="min-h-16 text-xs"
                    aria-label={translations("commentPlaceholder")}
                    placeholder={translations("commentPlaceholder")}
                    maxLength={COMMENT_MAX_LENGTH}
                    value={commentText[question.id] ?? ""}
                    onChange={(event) =>
                      setCommentText((previous) => ({
                        ...previous,
                        [question.id]: event.target.value,
                      }))
                    }
                    rows={2}
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={
                      sendingComment || !commentText[question.id]?.trim()
                    }
                    onClick={() => handleVendorComment(question.id)}
                  >
                    {translations("send")}
                  </Button>
                </div>
              ) : null}
              {commentError[question.id] ? (
                <p className="text-destructive text-xs" role="alert">
                  {commentError[question.id]}
                </p>
              ) : null}
            </div>
          );
        })()}
      </div>
    );
  }

  function renderSectionBlock(
    title: string,
    sectionQuestions: PortalQuestion[],
    footer?: ReactNode,
  ) {
    if (sectionQuestions.length === 0) {
      return null;
    }
    return (
      <SectionCard key={title} title={<span dir="auto">{title}</span>} flush>
        <div className="divide-border/60 flex flex-col divide-y">
          {sectionQuestions.map(renderQuestionRow)}
        </div>
        {footer ? (
          <div className="border-border/60 border-t px-4 py-4 sm:px-6">
            {footer}
          </div>
        ) : null}
      </SectionCard>
    );
  }

  function renderSubmitAction() {
    return (
      <div className="flex flex-col gap-3">
        {submitError ? (
          <p className="text-destructive text-sm" role="alert">
            {submitError}
          </p>
        ) : null}
        <div className="flex items-center gap-3">
          <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
            <AlertDialogTrigger asChild>
              <Button type="button" size="lg" disabled={isSubmitting}>
                {isSubmitting
                  ? translations("submitting")
                  : translations("submit")}
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  {translations("submitTitle")}
                </AlertDialogTitle>
                <AlertDialogDescription>
                  {translations("submitDescription")}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>{translations("cancel")}</AlertDialogCancel>
                <AlertDialogAction
                  onClick={() => handleSubmit()}
                  className="bg-primary text-primary-foreground hover:bg-primary/90"
                >
                  {translations("submitConfirm")}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </div>
    );
  }

  const totalQuestions = steppedSections.reduce(
    (sum, group) => sum + group.questions.length,
    0,
  );
  const answeredCount = steppedSections.reduce((sum, group) => {
    return (
      sum +
      group.questions.filter((question) => isAnswered(answers[question.id]))
        .length
    );
  }, 0);

  const missingRequiredQuestions = findMissingRequiredQuestions(
    questions,
    answers,
  );
  const currentSection =
    steppedSections[Math.min(sectionCursor, steppedSections.length - 1)];
  const currentMissingCount = currentSection
    ? missingRequiredQuestions.filter(
        (question) => question.sectionTitle === currentSection.title,
      ).length
    : 0;
  const isLastStep = sectionCursor >= steppedSections.length - 1;

  function goToNextStep() {
    if (!continueWarned && currentMissingCount > 0) {
      // Soft warning first — the vendor may intend to come back; hard
      // validation still runs at final submit.
      setContinueWarned(true);
      return;
    }
    setContinueWarned(false);
    if (isLastStep) {
      setShowReview(true);
      return;
    }
    setSectionCursor((cursor) =>
      Math.min(cursor + 1, steppedSections.length - 1),
    );
  }

  const expiresLabel = tokenExpiresAt
    ? translations("expires", {
        date: dateFormatter.dateTime(new Date(tokenExpiresAt), {
          day: "2-digit",
          month: "short",
          year: "numeric",
        }),
      })
    : null;

  let expiryMessage: string | null = null;
  if (expiry?.kind === "expired") {
    expiryMessage = translations("expiry.expired");
  } else if (expiry?.kind === "hours") {
    expiryMessage = translations("expiry.hours", { hours: expiry.value });
  } else if (expiry?.kind === "minutes") {
    expiryMessage = translations("expiry.minutes", { minutes: expiry.value });
  }

  const formattedLastSavedAt = lastSavedAt
    ? dateFormatter.dateTime(lastSavedAt, {
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;
  let saveStatusMessage = "";
  if (saveStatus === "saving") {
    saveStatusMessage = translations("saving");
  } else if (saveStatus === "error") {
    saveStatusMessage = translations("saveFailed");
  } else if (saveStatus === "conflict") {
    saveStatusMessage = translations("conflict");
  } else if (saveStatus === "saved" && formattedLastSavedAt) {
    saveStatusMessage = translations("savedAt", {
      time: formattedLastSavedAt,
    });
  } else if (formattedLastSavedAt) {
    saveStatusMessage = translations("lastSavedAt", {
      time: formattedLastSavedAt,
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-3">
        <div>
          <h1
            dir="auto"
            className="text-2xl font-semibold tracking-tight break-words"
          >
            {title}
          </h1>
          <p
            dir="auto"
            className="text-muted-foreground font-subtext text-sm break-words"
          >
            {vendorName}
          </p>
        </div>
        <p className="text-muted-foreground font-subtext text-xs">
          {translations("autosaveHint")}
        </p>
        {saveStatus === "error" || saveStatus === "conflict" ? (
          <div
            className="border-destructive/50 bg-destructive/10 flex flex-wrap items-center justify-between gap-2 rounded-md border px-4 py-2"
            role="alert"
          >
            <p className="text-destructive text-xs font-medium">
              {saveStatus === "conflict"
                ? translations("conflict")
                : isLinkExpired
                  ? translations("saveExpired")
                  : translations("saveError")}
            </p>
            {saveStatus === "error" && !isLinkExpired ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void performSave()}
              >
                {translations("retrySave")}
              </Button>
            ) : null}
          </div>
        ) : null}
        {expiryMessage ? (
          <div className="border-warning/50 bg-warning/10 rounded-md border px-4 py-2">
            <p className="text-muted-foreground text-xs font-medium">
              {expiryMessage}
            </p>
          </div>
        ) : null}
      </header>

      {/* Sticky strip — a direct child of the page column so it pins for the
          entire form (a sticky element only sticks within its parent, so it
          must not live inside the short header). */}
      <div className="bg-background/95 sticky top-0 z-20 -mx-4 flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-4 py-2.5 backdrop-blur-sm sm:-mx-6 sm:px-6">
        <ProgressBar
          className="bg-primary"
          label={translations("reviewAnswered", {
            answered: answeredCount,
            total: totalQuestions,
          })}
          value={
            totalQuestions > 0 ? (answeredCount / totalQuestions) * 100 : 0
          }
        />
        <span className="text-muted-foreground font-subtext shrink-0 text-xs tabular-nums">
          {answeredCount}/{totalQuestions}
        </span>
        {isStepped && !showReview ? (
          <span
            className="text-muted-foreground font-subtext shrink-0 text-xs"
            aria-live="polite"
          >
            {translations("sectionCounter", {
              current: Math.min(sectionCursor + 1, steppedSections.length),
              total: steppedSections.length,
            })}
          </span>
        ) : null}
        {expiresLabel ? (
          <span className="text-muted-foreground font-subtext ms-auto shrink-0 text-xs">
            {expiresLabel}
          </span>
        ) : null}
        <span
          className={
            saveStatus === "error" || saveStatus === "conflict"
              ? "text-destructive font-subtext shrink-0 text-xs font-medium"
              : "text-muted-foreground font-subtext shrink-0 text-xs"
          }
        >
          {saveStatusMessage}
        </span>
      </div>

      {isStepped && !showReview && currentSection
        ? renderSectionBlock(currentSection.title, currentSection.questions)
        : null}

      {!isStepped
        ? steppedSections.map((group, sectionIndex) =>
            renderSectionBlock(
              group.title,
              group.questions,
              sectionIndex === steppedSections.length - 1
                ? renderSubmitAction()
                : undefined,
            ),
          )
        : null}

      {!isStepped && steppedSections.length === 0 ? (
        <SectionCard flush>
          <div className="px-4 py-4 sm:px-6">{renderSubmitAction()}</div>
        </SectionCard>
      ) : null}

      {isStepped && !showReview ? (
        <div className="flex items-center justify-between gap-3">
          <Button
            type="button"
            variant="outline"
            disabled={sectionCursor === 0}
            onClick={() => {
              setContinueWarned(false);
              setSectionCursor((cursor) => cursor - 1);
            }}
          >
            {translations("back")}
          </Button>
          <div className="flex flex-col items-end gap-1">
            {continueWarned && currentMissingCount > 0 ? (
              <p
                className="text-destructive max-w-sm text-end text-xs"
                role="alert"
              >
                {translations("continueWarning", {
                  count: currentMissingCount,
                })}
              </p>
            ) : null}
            <Button type="button" onClick={goToNextStep}>
              {isLastStep
                ? translations("reviewAnswers")
                : translations("continue")}
            </Button>
          </div>
        </div>
      ) : null}

      {isStepped && showReview ? (
        <SectionCard title={translations("reviewHeading")} flush>
          <div className="divide-border/60 flex flex-col divide-y">
            {steppedSections.map((group, index) => {
              const answered = group.questions.filter((question) =>
                isAnswered(answers[question.id]),
              ).length;
              const missing = missingRequiredQuestions.filter(
                (question) => question.sectionTitle === group.title,
              ).length;
              return (
                <div
                  key={group.title}
                  className="flex items-center justify-between gap-3 px-4 py-4 sm:px-6"
                >
                  <div className="min-w-0">
                    <p dir="auto" className="text-sm font-medium break-words">
                      {group.title}
                    </p>
                    <p className="text-muted-foreground font-subtext text-xs">
                      {translations("reviewAnswered", {
                        answered,
                        total: group.questions.length,
                      })}
                      {missing > 0
                        ? ` · ${translations("reviewMissing", { count: missing })}`
                        : ""}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setSectionCursor(index);
                      setShowReview(false);
                      setContinueWarned(false);
                    }}
                  >
                    {translations("openSection")}
                  </Button>
                </div>
              );
            })}
          </div>
          <div className="border-border/60 border-t px-4 py-4 sm:px-6">
            {renderSubmitAction()}
          </div>
        </SectionCard>
      ) : null}

      {uploadError ? (
        <p className="text-destructive text-sm" role="alert">
          {uploadError}
        </p>
      ) : null}
    </div>
  );
}
