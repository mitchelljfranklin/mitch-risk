"use client";

import { useCallback, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowRight, ChevronDown, ChevronUp, Search } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Input } from "@/components/ui/input";
import { AttachEvidenceButton } from "@/components/attach-evidence-button";
import { EmptyState } from "@/components/empty-state";
import { EvidencePreview } from "@/components/evidence-preview";
import { ReviewPanel } from "@/components/review-panel";
import { SectionCard } from "@/components/section-card";
import {
  matchesReviewFilter,
  type ReviewCounts,
  type ReviewFilter,
  type SectionScore,
} from "@/lib/assessment-review";
import { replaceFilterQuery } from "@/lib/nav";
import { REVIEW_STATUS_STYLES } from "@/lib/schemas/assessment";
import { cn, formatResponseValue } from "@/lib/utils";

export type WorkspaceComment = {
  id: string;
  authorName: string;
  body: string;
  visibility: string;
  createdAt: string;
};

export type WorkspaceQuestion = {
  id: string;
  sectionTitle: string;
  text: string;
  type: string;
  riskWeight: string;
  expectedAnswer: string | null;
  response: {
    id: string;
    value: unknown;
    isNotApplicable: boolean;
    isCompliant: boolean | null;
    review: {
      decision: string;
      note: string | null;
      reviewerName: string | null;
      createdAt: string;
    } | null;
  } | null;
  evidence: {
    id: string;
    fileName: string;
    mimeType: string;
    note: string | null;
  }[];
  comments: WorkspaceComment[];
  replies: Record<string, WorkspaceComment[]>;
};

type AssessmentReviewWorkspaceProps = {
  assessmentId: string;
  questions: WorkspaceQuestion[];
  sectionScores: SectionScore[];
  initialFilter: ReviewFilter;
  counts: ReviewCounts;
  canReview: boolean;
  isReviewable: boolean;
  canEditVendor: boolean;
};

function questionMatchesQuery(
  question: WorkspaceQuestion,
  normalizedQuery: string,
): boolean {
  if (!normalizedQuery) return true;
  return (
    question.text.toLowerCase().includes(normalizedQuery) ||
    question.sectionTitle.toLowerCase().includes(normalizedQuery)
  );
}

export function AssessmentReviewWorkspace({
  assessmentId,
  questions,
  sectionScores,
  initialFilter,
  counts,
  canReview,
  isReviewable,
  canEditVendor,
}: AssessmentReviewWorkspaceProps) {
  const translations = useTranslations("Assessments.detail.responses");
  const commonTranslations = useTranslations("Common");
  const reviewTranslations = useTranslations("Assessments.detail.review");
  const [filterState, setFilterState] = useState({
    source: initialFilter,
    value: initialFilter,
  });
  if (filterState.source !== initialFilter) {
    setFilterState({ source: initialFilter, value: initialFilter });
  }
  const filter =
    filterState.source === initialFilter ? filterState.value : initialFilter;
  const [query, setQuery] = useState("");
  const [collapsedSections, setCollapsedSections] = useState<Set<string>>(
    new Set(),
  );
  const [expandedQuestions, setExpandedQuestions] = useState<Set<string>>(
    new Set(),
  );
  const [dirtyQuestionIds, setDirtyQuestionIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [pendingWorkspaceChange, setPendingWorkspaceChange] = useState<{
    apply: () => void;
  } | null>(null);
  const handleReviewDirtyChange = useCallback(
    (questionId: string, dirty: boolean) => {
      setDirtyQuestionIds((previous) => {
        if (dirty) {
          if (previous.has(questionId)) return previous;
          const next = new Set(previous);
          next.add(questionId);
          return next;
        }
        if (!previous.has(questionId)) return previous;
        const next = new Set(previous);
        next.delete(questionId);
        return next;
      });
    },
    [],
  );

  const filterOptions: { value: ReviewFilter; label: string }[] = [
    {
      value: "all",
      label: translations("filters.allWithCount", { count: counts.total }),
    },
    {
      value: "pending",
      label: translations("filters.pending", { count: counts.pending }),
    },
    {
      value: "approved",
      label: translations("filters.approved", { count: counts.approved }),
    },
    {
      value: "clarification",
      label: translations("filters.clarification", {
        count: counts.clarification,
      }),
    },
    {
      value: "unanswered",
      label: translations("filters.unanswered", { count: counts.unanswered }),
    },
  ];

  const normalizedQuery = query.trim().toLowerCase();
  const visibleQuestions = questions.filter(
    (question) =>
      matchesReviewFilter(question.response ?? undefined, filter) &&
      questionMatchesQuery(question, normalizedQuery),
  );

  const groupedVisibleMap = new Map<string, WorkspaceQuestion[]>();
  for (const question of visibleQuestions) {
    const existing = groupedVisibleMap.get(question.sectionTitle) ?? [];
    existing.push(question);
    groupedVisibleMap.set(question.sectionTitle, existing);
  }
  const groupedVisible = [...groupedVisibleMap.entries()];

  const sectionStats = useMemo(() => {
    const stats = new Map<string, { total: number; reviewed: number }>();
    for (const question of questions) {
      const entry = stats.get(question.sectionTitle) ?? {
        total: 0,
        reviewed: 0,
      };
      entry.total += 1;
      if (
        question.response &&
        !question.response.isNotApplicable &&
        question.response.review
      ) {
        entry.reviewed += 1;
      }
      stats.set(question.sectionTitle, entry);
    }
    return stats;
  }, [questions]);

  const sectionScoreByTitle = useMemo(() => {
    const scores = new Map<string, number | null>();
    for (const section of sectionScores) {
      scores.set(section.sectionTitle, section.score);
    }
    return scores;
  }, [sectionScores]);

  const nextPendingQuestion = questions.find((question) => {
    const response = question.response ?? undefined;
    if (!response || response.isNotApplicable) return false;
    return (
      matchesReviewFilter(response, "pending") ||
      matchesReviewFilter(response, "clarification")
    );
  });

  function applyFilter(nextFilter: ReviewFilter) {
    setFilterState({ source: initialFilter, value: nextFilter });
    replaceFilterQuery({
      review: nextFilter === "all" ? undefined : nextFilter,
    });
  }

  function requestWorkspaceChange({
    apply,
    hidesDirtyQuestion,
  }: {
    apply: () => void;
    hidesDirtyQuestion: boolean;
  }) {
    if (hidesDirtyQuestion) {
      setPendingWorkspaceChange({ apply });
      return;
    }
    apply();
  }

  function selectFilter(nextFilter: ReviewFilter) {
    if (nextFilter === filter) return;
    const hidesDirtyQuestion = visibleQuestions.some(
      (question) =>
        dirtyQuestionIds.has(question.id) &&
        !matchesReviewFilter(question.response ?? undefined, nextFilter),
    );
    requestWorkspaceChange({
      apply: () => applyFilter(nextFilter),
      hidesDirtyQuestion,
    });
  }

  function handleQueryChange(nextQuery: string) {
    if (nextQuery === query) return;
    const nextNormalizedQuery = nextQuery.trim().toLowerCase();
    const hidesDirtyQuestion = visibleQuestions.some(
      (question) =>
        dirtyQuestionIds.has(question.id) &&
        !questionMatchesQuery(question, nextNormalizedQuery),
    );
    requestWorkspaceChange({
      apply: () => setQuery(nextQuery),
      hidesDirtyQuestion,
    });
  }

  function toggleSection(sectionTitle: string) {
    setCollapsedSections((previous) => {
      const next = new Set(previous);
      if (next.has(sectionTitle)) {
        next.delete(sectionTitle);
      } else {
        next.add(sectionTitle);
      }
      return next;
    });
  }

  function requestToggleSection(sectionTitle: string) {
    const isCollapsed = collapsedSections.has(sectionTitle);
    const hidesDirtyQuestion =
      !isCollapsed &&
      visibleQuestions.some(
        (question) =>
          dirtyQuestionIds.has(question.id) &&
          question.sectionTitle === sectionTitle,
      );
    requestWorkspaceChange({
      apply: () => toggleSection(sectionTitle),
      hidesDirtyQuestion,
    });
  }

  function toggleQuestion(questionId: string) {
    setExpandedQuestions((previous) => {
      const next = new Set(previous);
      if (next.has(questionId)) {
        next.delete(questionId);
      } else {
        next.add(questionId);
      }
      return next;
    });
  }

  function goToNextPending() {
    if (!nextPendingQuestion) return;
    applyFilter("all");
    setQuery("");
    setCollapsedSections((previous) => {
      const next = new Set(previous);
      next.delete(nextPendingQuestion.sectionTitle);
      return next;
    });
    setExpandedQuestions((previous) => {
      const next = new Set(previous);
      next.add(nextPendingQuestion.id);
      return next;
    });
    window.setTimeout(() => {
      document
        .getElementById(`question-${nextPendingQuestion.id}`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 0);
  }

  function statusBadge(question: WorkspaceQuestion) {
    const response = question.response;
    if (response?.isNotApplicable) {
      return (
        <Badge
          variant="secondary"
          className={cn("text-xs", REVIEW_STATUS_STYLES.NOT_APPLICABLE)}
        >
          {translations("notApplicable")}
        </Badge>
      );
    }
    if (!response || matchesReviewFilter(response, "unanswered")) {
      return (
        <Badge
          variant="secondary"
          className={cn("text-xs", REVIEW_STATUS_STYLES.UNANSWERED)}
        >
          {translations("statusUnanswered")}
        </Badge>
      );
    }
    if (response.review?.decision === "APPROVED") {
      return (
        <Badge
          variant="secondary"
          className={cn("text-xs", REVIEW_STATUS_STYLES.APPROVED)}
        >
          {reviewTranslations("approved")}
        </Badge>
      );
    }
    if (response.review?.decision === "CLARIFICATION_REQUESTED") {
      return (
        <Badge
          variant="secondary"
          className={cn(
            "text-xs",
            REVIEW_STATUS_STYLES.CLARIFICATION_REQUESTED,
          )}
        >
          {reviewTranslations("clarificationRequested")}
        </Badge>
      );
    }
    return (
      <Badge
        variant="secondary"
        className={cn("text-xs", REVIEW_STATUS_STYLES.PENDING)}
      >
        {translations("statusPending")}
      </Badge>
    );
  }

  return (
    <SectionCard
      title={translations("title")}
      description={translations("summaryTotal", {
        total: counts.total,
        approved: counts.approved,
        pending: counts.pending,
        clarification: counts.clarification,
        unanswered: counts.unanswered,
        notApplicable: counts.notApplicable,
      })}
      actions={
        <div className="relative">
          <Search
            aria-hidden="true"
            className="text-muted-foreground pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2"
          />
          <Input
            value={query}
            onChange={(event) => handleQueryChange(event.target.value)}
            placeholder={translations("searchPlaceholder")}
            aria-label={translations("searchLabel")}
            className="h-8 w-48 ps-8 text-xs"
          />
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            role="group"
            aria-label={translations("filters.label")}
            className="bg-muted flex w-fit max-w-full flex-wrap items-center rounded-lg p-1"
          >
            {filterOptions.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={filter === option.value}
                onClick={() => selectFilter(option.value)}
                className={cn(
                  "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                  filter === option.value
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {option.label}
              </button>
            ))}
          </div>
          {canReview && isReviewable ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!nextPendingQuestion}
              onClick={goToNextPending}
            >
              {translations("nextPending")}
              <ArrowRight
                aria-hidden="true"
                className="size-3.5 rtl:rotate-180"
              />
            </Button>
          ) : null}
        </div>

        {groupedVisible.length === 0 ? (
          <EmptyState
            compact
            icon="assessments"
            title={translations("noMatchesTitle")}
            description={translations("noMatches")}
          />
        ) : (
          groupedVisible.map(([sectionTitle, sectionQuestions]) => {
            const collapsed = collapsedSections.has(sectionTitle);
            const stats = sectionStats.get(sectionTitle) ?? {
              total: sectionQuestions.length,
              reviewed: 0,
            };
            return (
              <section key={sectionTitle} className="flex flex-col gap-3">
                <div className="border-border/60 flex flex-wrap items-center justify-between gap-2 border-b pb-2">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold">{sectionTitle}</h3>
                    <p className="text-muted-foreground text-xs">
                      {translations("sectionSummary", {
                        reviewed: stats.reviewed,
                        total: stats.total,
                      })}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-expanded={!collapsed}
                    onClick={() => requestToggleSection(sectionTitle)}
                  >
                    {collapsed ? (
                      <ChevronDown aria-hidden="true" className="size-3.5" />
                    ) : (
                      <ChevronUp aria-hidden="true" className="size-3.5" />
                    )}
                    {collapsed
                      ? translations("expandSection")
                      : translations("collapseSection")}
                  </Button>
                </div>

                {!collapsed
                  ? sectionQuestions.map((question) => {
                      const response = question.response;
                      const review = response?.review ?? null;
                      const questionComments = question.comments;
                      const expanded = expandedQuestions.has(question.id);
                      const sectionScore =
                        sectionScoreByTitle.get(sectionTitle) ?? null;
                      const typeLabel = commonTranslations.has(
                        `questionTypes.${question.type}`,
                      )
                        ? commonTranslations(`questionTypes.${question.type}`)
                        : question.type;
                      const riskWeightLabel = commonTranslations.has(
                        `tiers.${question.riskWeight}`,
                      )
                        ? commonTranslations(`tiers.${question.riskWeight}`)
                        : question.riskWeight;
                      const complianceBadgeClass =
                        response?.isCompliant === true
                          ? "bg-[var(--rag-green)]/10 text-[var(--rag-green-text)]"
                          : response?.isCompliant === false
                            ? "bg-[var(--rag-amber)]/10 text-[var(--rag-amber-text)]"
                            : "";
                      const complianceLabel =
                        response?.isCompliant === true
                          ? translations("compliant")
                          : response?.isCompliant === false
                            ? translations("nonCompliant")
                            : null;
                      const answerText = response?.isNotApplicable
                        ? translations("notApplicable")
                        : response
                          ? formatResponseValue(response.value)
                          : translations("statusUnanswered");
                      const answerMetaParts: string[] = [];
                      if (question.expectedAnswer) {
                        answerMetaParts.push(
                          translations("expected", {
                            answer: question.expectedAnswer,
                          }),
                        );
                      }
                      answerMetaParts.push(
                        translations("weightMeta", {
                          weight: riskWeightLabel,
                        }),
                      );
                      if (sectionScore !== null) {
                        answerMetaParts.push(
                          translations("sectionScore", {
                            percent: Math.round(sectionScore * 100),
                          }),
                        );
                      }
                      return (
                        <article
                          key={question.id}
                          id={`question-${question.id}`}
                          className={cn(
                            "bg-card scroll-mt-24 rounded-xl border p-4 transition-shadow",
                            expanded
                              ? "border-primary/40 ring-primary/10 ring-2"
                              : "border-border/60",
                          )}
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                              <Badge variant="secondary" className="text-xs">
                                {typeLabel}
                              </Badge>
                              {complianceLabel ? (
                                <Badge
                                  variant="secondary"
                                  className={cn(
                                    "text-xs",
                                    complianceBadgeClass,
                                  )}
                                >
                                  {complianceLabel}
                                </Badge>
                              ) : null}
                              <Badge variant="secondary" className="text-xs">
                                {question.sectionTitle}
                              </Badge>
                              <h4 className="min-w-0 text-sm font-semibold">
                                {question.text}
                              </h4>
                            </div>
                            {statusBadge(question)}
                          </div>

                          <div className="mt-2 flex flex-wrap items-baseline gap-x-1.5 gap-y-1 text-sm">
                            <strong className="text-sm break-words whitespace-pre-wrap">
                              {answerText}
                            </strong>
                            {answerMetaParts.map((part, index) => (
                              <span
                                key={`${part}-${index}`}
                                className="text-muted-foreground text-xs"
                              >
                                · {part}
                              </span>
                            ))}
                          </div>

                          {question.evidence.length > 0 ? (
                            <div className="mt-2 flex flex-col gap-1.5">
                              {question.evidence.map((item) => {
                                const isImage = /^image\//.test(item.mimeType);
                                const isPdf =
                                  item.mimeType === "application/pdf";
                                if (isImage) {
                                  return (
                                    <img
                                      key={item.id}
                                      src={`/api/files/${item.id}?inline=true`}
                                      alt={
                                        item.note ??
                                        translations("evidenceAlt", {
                                          fileName: item.fileName,
                                        })
                                      }
                                      loading="lazy"
                                      width={400}
                                      height={256}
                                      className="max-h-64 rounded-md border object-contain"
                                    />
                                  );
                                }
                                return (
                                  <div
                                    key={item.id}
                                    className="flex items-center"
                                  >
                                    <a
                                      href={`/api/files/${item.id}?inline=true`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="text-primary-text text-xs hover:underline"
                                    >
                                      {isPdf
                                        ? translations("viewPdf", {
                                            fileName: item.fileName,
                                          })
                                        : item.fileName}
                                    </a>
                                    <EvidencePreview
                                      evidenceId={item.id}
                                      fileName={item.fileName}
                                      mimeType={item.mimeType}
                                    >
                                      <span />
                                    </EvidencePreview>
                                  </div>
                                );
                              })}
                            </div>
                          ) : null}

                          {canEditVendor && question.evidence.length > 0 ? (
                            <div className="mt-2 flex flex-col gap-1.5">
                              <span className="text-muted-foreground text-xs">
                                {translations("attachToVendor")}
                              </span>
                              {question.evidence.map((item) => (
                                <AttachEvidenceButton
                                  key={item.id}
                                  evidenceId={item.id}
                                  fileName={item.fileName}
                                />
                              ))}
                            </div>
                          ) : null}

                          <ReviewPanel
                            assessmentId={assessmentId}
                            questionId={question.id}
                            responseId={response?.id ?? null}
                            answerText={answerText}
                            review={
                              review
                                ? {
                                    decision: review.decision,
                                    note: review.note,
                                    reviewerName: review.reviewerName,
                                    createdAt: review.createdAt,
                                  }
                                : null
                            }
                            topLevelComments={questionComments}
                            replies={question.replies}
                            canReview={canReview}
                            isReviewable={isReviewable}
                            expanded={expanded}
                            onToggle={() => toggleQuestion(question.id)}
                            onDirtyChange={handleReviewDirtyChange}
                          />
                        </article>
                      );
                    })
                  : null}
              </section>
            );
          })
        )}
        <ConfirmDialog
          open={pendingWorkspaceChange !== null}
          onOpenChange={(open) => {
            if (!open) setPendingWorkspaceChange(null);
          }}
          title={reviewTranslations("discardChangesTitle")}
          description={reviewTranslations("discardChangesDescription")}
          confirmLabel={reviewTranslations("discardChanges")}
          variant="default"
          onConfirm={() => {
            const pending = pendingWorkspaceChange;
            setPendingWorkspaceChange(null);
            pending?.apply();
          }}
        />
      </div>
    </SectionCard>
  );
}
