"use client";

import {
  useActionState,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { useFormatter, useTranslations } from "next-intl";
import { ChevronDown, ChevronUp } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { SubmitButton } from "@/components/ui/submit-button";
import { useActionFeedback } from "@/hooks/use-action-feedback";
import { useDirtyForm } from "@/hooks/use-dirty-form";
import { usePreservedFormSubmit } from "@/hooks/use-preserved-form-submit";
import {
  addCommentAction,
  reviewAction,
  type CollaborationActionState,
} from "@/lib/actions/collaboration";
import { REVIEW_STATUS_STYLES } from "@/lib/schemas/assessment";
import { COMMENT_MAX_LENGTH, REVIEW_NOTE_MAX_LENGTH } from "@/lib/portal";
import { cn } from "@/lib/utils";

type ReviewData = {
  decision: string;
  note: string | null;
  reviewerName: string | null;
  createdAt: string;
} | null;

type CommentData = {
  id: string;
  authorName: string;
  body: string;
  visibility: string;
  createdAt: string;
};

type ReviewPanelProps = {
  assessmentId: string;
  questionId: string;
  responseId: string | null;
  answerText: string;
  review: ReviewData;
  topLevelComments: CommentData[];
  replies: Record<string, CommentData[]>;
  canReview: boolean;
  isReviewable: boolean;
  expanded: boolean;
  onToggle: () => void;
  onDirtyChange?: (questionId: string, dirty: boolean) => void;
};

function VisibilityBadge({ visibility }: { visibility: string }) {
  const translations = useTranslations("Assessments.detail.review");
  return (
    <span className="text-muted-foreground rounded border px-1 text-xs">
      {visibility === "VENDOR"
        ? translations("vendor")
        : translations("internal")}
    </span>
  );
}

type CommentComposerProps = {
  assessmentId: string;
  questionId: string;
  composerKey: string;
  parentId?: string;
  placeholder: string;
  submitLabel: string;
  onDirtyChange: (composerKey: string, dirty: boolean) => void;
};

function CommentComposer({
  assessmentId,
  questionId,
  composerKey,
  parentId,
  placeholder,
  submitLabel,
  onDirtyChange,
}: CommentComposerProps) {
  const translations = useTranslations("Assessments.detail.review");
  const [state, formAction, isPending] = useActionState(
    addCommentAction,
    undefined,
  );
  const [body, setBody] = useState("");
  const [visibility, setVisibility] = useState("INTERNAL");
  const handleSubmit = usePreservedFormSubmit(formAction);
  useActionFeedback(state, () => {
    setBody("");
    setVisibility("INTERNAL");
  });
  const isDirty = body.trim().length > 0 || visibility !== "INTERNAL";

  useEffect(() => {
    onDirtyChange(composerKey, isDirty);
  }, [composerKey, isDirty, onDirtyChange]);

  useEffect(() => {
    return () => onDirtyChange(composerKey, false);
  }, [composerKey, onDirtyChange]);

  return (
    <form onSubmit={handleSubmit} className="mt-1 flex flex-wrap gap-2">
      <input type="hidden" name="assessmentId" value={assessmentId} />
      <input type="hidden" name="assessmentQuestionId" value={questionId} />
      {parentId ? (
        <input type="hidden" name="parentId" value={parentId} />
      ) : null}
      <Input
        name="body"
        aria-label={translations("commentPlaceholder")}
        placeholder={placeholder}
        required
        maxLength={COMMENT_MAX_LENGTH}
        value={body}
        onChange={(event) => setBody(event.target.value)}
        className="h-8 min-w-40 flex-1 text-xs"
      />
      <Select
        name="visibility"
        value={visibility}
        onValueChange={setVisibility}
      >
        <SelectTrigger
          className="h-8 w-28 text-xs"
          aria-label={translations("comment")}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="INTERNAL">
            {translations("internalOption")}
          </SelectItem>
          <SelectItem value="VENDOR">{translations("vendorOption")}</SelectItem>
        </SelectContent>
      </Select>
      <SubmitButton
        type="submit"
        size="sm"
        variant="ghost"
        disabled={isPending}
      >
        {submitLabel}
      </SubmitButton>
    </form>
  );
}

type ReviewDecisionValues = {
  decision: string;
  note: string;
};

function buildReviewDecisionValues(review: ReviewData): ReviewDecisionValues {
  const decision =
    review?.decision === "APPROVED" ||
    review?.decision === "CLARIFICATION_REQUESTED"
      ? review.decision
      : "";
  return { decision, note: review?.note ?? "" };
}

function areReviewDecisionValuesEqual(
  left: ReviewDecisionValues,
  right: ReviewDecisionValues,
): boolean {
  return left.decision === right.decision && left.note === right.note;
}

function savedReviewDecisionValues(
  state: CollaborationActionState,
): ReviewDecisionValues | undefined {
  if (!state?.ok || !state.savedReview) return undefined;
  return {
    decision: state.savedReview.decision,
    note: state.savedReview.note,
  };
}

type ReviewDecisionEditorProps = {
  assessmentId: string;
  responseId: string;
  answerText: string;
  review: ReviewData;
  onCancel: () => void;
  onDirtyChange: (dirty: boolean) => void;
};

function ReviewDecisionEditor({
  assessmentId,
  responseId,
  answerText,
  review,
  onCancel,
  onDirtyChange,
}: ReviewDecisionEditorProps) {
  const translations = useTranslations("Assessments.detail.review");
  const commonTranslations = useTranslations("Common");
  const [state, formAction, isPending] = useActionState(
    reviewAction,
    undefined,
  );
  useActionFeedback(state);
  const { values, updateField, isDirty, handleSubmit } = useDirtyForm({
    serverValues: buildReviewDecisionValues(review),
    state,
    formAction,
    areEqual: areReviewDecisionValuesEqual,
    isSuccessState: (actionState) => Boolean(actionState?.ok),
    getCanonicalValues: savedReviewDecisionValues,
  });
  const panelId = useId();
  const decisionId = `${panelId}-decision`;
  const answerId = `${panelId}-answer`;
  const noteId = `${panelId}-note`;
  const noteVisibilityLabel =
    values.decision === "CLARIFICATION_REQUESTED"
      ? translations("vendorOption")
      : translations("internalOption");

  useEffect(() => {
    onDirtyChange(isDirty);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    return () => onDirtyChange(false);
  }, [onDirtyChange]);

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3">
      <input type="hidden" name="assessmentId" value={assessmentId} />
      <input type="hidden" name="responseId" value={responseId} />
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={decisionId} className="text-xs font-medium">
            {translations("reviewDecision")}
          </label>
          <Select
            name="decision"
            required
            value={values.decision}
            onValueChange={(value) => updateField("decision", value)}
          >
            <SelectTrigger id={decisionId} className="h-9 w-full text-sm">
              <SelectValue placeholder={translations("reviewPlaceholder")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="APPROVED">
                {translations("approve")}
              </SelectItem>
              <SelectItem value="CLARIFICATION_REQUESTED">
                {translations("requestClarification")}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={answerId} className="text-xs font-medium">
            {translations("answerLabel")}
          </label>
          <Input
            id={answerId}
            value={answerText}
            readOnly
            className="bg-muted/40 h-9 text-sm"
          />
        </div>
        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <label htmlFor={noteId} className="text-xs font-medium">
            {translations("noteLabel")}
          </label>
          <Textarea
            id={noteId}
            name="note"
            value={values.note}
            onChange={(event) => updateField("note", event.target.value)}
            placeholder={translations("notePlaceholder")}
            maxLength={REVIEW_NOTE_MAX_LENGTH}
            className="min-h-20 text-sm"
            rows={3}
          />
          <p className="text-muted-foreground text-xs leading-relaxed">
            {translations("noteHint")}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2 sm:col-span-2">
          <Badge variant="secondary" className="text-xs">
            {noteVisibilityLabel}
          </Badge>
          <Button type="button" variant="outline" size="sm" onClick={onCancel}>
            {commonTranslations("cancel")}
          </Button>
          <SubmitButton type="submit" size="sm" disabled={isPending}>
            {translations("save")}
          </SubmitButton>
        </div>
      </div>
    </form>
  );
}

export function ReviewPanel({
  assessmentId,
  questionId,
  responseId,
  answerText,
  review,
  topLevelComments,
  replies,
  canReview,
  isReviewable,
  expanded,
  onToggle,
  onDirtyChange,
}: ReviewPanelProps) {
  const translations = useTranslations("Assessments.detail.review");
  const detailTranslations = useTranslations("Assessments.detail");
  const dateFormatter = useFormatter();
  const panelId = useId();
  const toggleButtonRef = useRef<HTMLButtonElement>(null);
  const reviewVersion = JSON.stringify([
    review?.decision ?? null,
    review?.note ?? null,
  ]);
  const previousReviewVersionRef = useRef(reviewVersion);
  const [decisionDirty, setDecisionDirty] = useState(false);
  const [dirtyCommentKeys, setDirtyCommentKeys] = useState<Set<string>>(
    () => new Set(),
  );
  const [pendingCollapse, setPendingCollapse] = useState<{
    restoreFocus?: boolean;
  } | null>(null);
  const hasUnsavedChanges = decisionDirty || dirtyCommentKeys.size > 0;

  useEffect(() => {
    if (previousReviewVersionRef.current !== reviewVersion) {
      previousReviewVersionRef.current = reviewVersion;
      toggleButtonRef.current?.focus();
    }
  }, [reviewVersion]);

  useEffect(() => {
    onDirtyChange?.(questionId, hasUnsavedChanges);
  }, [hasUnsavedChanges, onDirtyChange, questionId]);

  useEffect(() => {
    return () => onDirtyChange?.(questionId, false);
  }, [onDirtyChange, questionId]);

  const handleComposerDirty = useCallback(
    (composerKey: string, dirty: boolean) => {
      setDirtyCommentKeys((previous) => {
        if (dirty) {
          if (previous.has(composerKey)) return previous;
          const next = new Set(previous);
          next.add(composerKey);
          return next;
        }
        if (!previous.has(composerKey)) return previous;
        const next = new Set(previous);
        next.delete(composerKey);
        return next;
      });
    },
    [],
  );

  function collapsePanel(options?: { restoreFocus?: boolean }) {
    onToggle();
    if (options?.restoreFocus) {
      window.setTimeout(() => toggleButtonRef.current?.focus(), 0);
    }
  }

  function requestCollapse(options?: { restoreFocus?: boolean }) {
    if (hasUnsavedChanges) {
      setPendingCollapse(options ?? {});
      return;
    }
    collapsePanel(options);
  }

  function discardAndCollapse() {
    const options = pendingCollapse;
    setPendingCollapse(null);
    setDecisionDirty(false);
    setDirtyCommentKeys(new Set());
    collapsePanel(options ?? undefined);
  }

  function decisionLabel(decisionValue: string): string {
    if (decisionValue === "APPROVED") {
      return translations("approved");
    }
    if (decisionValue === "CLARIFICATION_REQUESTED") {
      return translations("clarificationRequested");
    }
    return decisionValue.toLowerCase();
  }

  let replyCount = 0;
  for (const replyList of Object.values(replies)) {
    replyCount += replyList.length;
  }
  const totalCommentCount = topLevelComments.length + replyCount;

  const hasReview = review !== null && review !== undefined;
  const hasComments = totalCommentCount > 0;
  const showToggle = canReview || hasReview || hasComments;

  const footerParts: string[] = [];
  if (review) {
    const reviewedDate = dateFormatter.dateTime(new Date(review.createdAt), {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
    footerParts.push(
      translations("reviewedBy", {
        name: review.reviewerName ?? detailTranslations("findings.deletedUser"),
        date: reviewedDate,
      }),
    );
  }
  if (hasComments) {
    footerParts.push(
      translations("commentCount", { count: totalCommentCount }),
    );
  }
  const footerText = footerParts.join(" · ");

  return (
    <div className="mt-3 flex flex-col gap-2">
      {!expanded && review?.note ? (
        <p className="text-muted-foreground line-clamp-2 text-xs leading-relaxed whitespace-pre-wrap">
          {review.note}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-muted-foreground text-xs">
            {footerText ||
              (!hasReview && !hasComments && isReviewable && canReview
                ? translations("noReviewYet")
                : null)}
          </span>
          {expanded && hasUnsavedChanges ? (
            <Badge
              variant="secondary"
              className="bg-warning/10 text-warning-text border-transparent text-xs"
            >
              {translations("unsavedChanges")}
            </Badge>
          ) : null}
        </span>
        {showToggle ? (
          <Button
            ref={toggleButtonRef}
            type="button"
            variant="ghost"
            size="sm"
            aria-expanded={expanded}
            aria-controls={expanded ? panelId : undefined}
            className="h-7 px-2 text-xs"
            onClick={expanded ? () => requestCollapse() : onToggle}
          >
            {expanded ? (
              <>
                <ChevronUp aria-hidden="true" className="size-3" />
                {translations("collapse")}
              </>
            ) : (
              <>
                <ChevronDown aria-hidden="true" className="size-3" />
                {translations("expand")}
              </>
            )}
          </Button>
        ) : null}
      </div>

      {expanded ? (
        <div
          id={panelId}
          className="border-border/60 flex flex-col gap-3 border-t pt-3"
        >
          {isReviewable && canReview && responseId ? (
            <ReviewDecisionEditor
              key={reviewVersion}
              assessmentId={assessmentId}
              responseId={responseId}
              answerText={answerText}
              review={review}
              onCancel={() => requestCollapse({ restoreFocus: true })}
              onDirtyChange={setDecisionDirty}
            />
          ) : review ? (
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge
                  variant="secondary"
                  className={cn(
                    "text-xs",
                    REVIEW_STATUS_STYLES[review.decision] ?? "",
                  )}
                >
                  {decisionLabel(review.decision)}
                </Badge>
              </div>
              {review.note ? (
                <p className="text-muted-foreground text-xs leading-relaxed whitespace-pre-wrap">
                  {review.note}
                </p>
              ) : null}
            </div>
          ) : null}

          {topLevelComments.length > 0 || canReview ? (
            <div className="border-border/60 flex flex-col gap-2 border-t pt-3">
              {topLevelComments.map((comment) => (
                <div key={comment.id} className="border-muted border-s-2 ps-3">
                  <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
                    {comment.authorName}{" "}
                    <span className="text-muted-foreground">
                      ·{" "}
                      {dateFormatter.dateTime(new Date(comment.createdAt), {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                      })}
                    </span>
                    <VisibilityBadge visibility={comment.visibility} />
                  </p>
                  <p className="text-sm">{comment.body}</p>
                  {(replies[comment.id] ?? []).map((reply) => (
                    <div
                      key={reply.id}
                      className="border-muted mt-1 border-s-2 ps-3"
                    >
                      <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
                        {reply.authorName}{" "}
                        <span className="text-muted-foreground">
                          ·{" "}
                          {dateFormatter.dateTime(new Date(reply.createdAt), {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                          })}
                        </span>
                        <VisibilityBadge visibility={reply.visibility} />
                      </p>
                      <p className="text-sm">{reply.body}</p>
                    </div>
                  ))}
                  {canReview ? (
                    <CommentComposer
                      assessmentId={assessmentId}
                      questionId={questionId}
                      composerKey={comment.id}
                      parentId={comment.id}
                      placeholder={translations("replyPlaceholder")}
                      submitLabel={translations("reply")}
                      onDirtyChange={handleComposerDirty}
                    />
                  ) : null}
                </div>
              ))}

              {canReview ? (
                <CommentComposer
                  assessmentId={assessmentId}
                  questionId={questionId}
                  composerKey="root"
                  placeholder={translations("commentPlaceholder")}
                  submitLabel={translations("comment")}
                  onDirtyChange={handleComposerDirty}
                />
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
      <ConfirmDialog
        open={pendingCollapse !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPendingCollapse(null);
          }
        }}
        title={translations("discardChangesTitle")}
        description={translations("discardChangesDescription")}
        confirmLabel={translations("discardChanges")}
        variant="default"
        onConfirm={discardAndCollapse}
      />
    </div>
  );
}
