import { coerceSearchParams, type RawSearchParams } from "@/lib/search-params";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import {
  Check,
  ClipboardCheck,
  Download,
  ExternalLink,
  FileDown,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";

import { CopyLink } from "@/components/copy-link";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { PageHeader } from "@/components/page-header";
import { AssessmentStatusBadge } from "@/components/assessment-status-badge";
import {
  AssessmentReviewWorkspace,
  type WorkspaceComment,
  type WorkspaceQuestion,
} from "@/components/assessment-review-workspace";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ActionGroup } from "@/components/action-group";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EmptyState } from "@/components/empty-state";
import { InfoCallout } from "@/components/info-callout";
import { ProgressBar, StackedProgressBar } from "@/components/progress-bar";
import { PendingLink } from "@/components/pending-link";
import { SectionCard } from "@/components/section-card";
import {
  deleteAssessmentAction,
  extendAssessmentAction,
  regenerateAssessmentAction,
  revokeAssessmentAction,
} from "@/lib/actions/assessments";
import { reopenReviewAction } from "@/lib/actions/collaboration";
import { FinalizeButton } from "./finalize-button";
import { DraftEditor } from "./draft-editor";
import { SendForms } from "./send-forms";
import { SendBackDialog } from "./send-back-dialog";
import { FindingStatusSheet } from "@/components/finding-status-sheet";
import { FindingBadges } from "@/components/finding-badges";
import { ScoreBadge } from "@/components/score-badge";
import { requirePermission } from "@/lib/auth";
import { generateGatedMetadataTitle } from "@/lib/page-metadata";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import { getAssessment, getAssessmentTitle } from "@/lib/db/assessments";
import { hasRetryableClarificationEmails } from "@/lib/db/collaboration";
import { env } from "@/lib/env";
import { STICKY_RAIL_XL_CLASS } from "@/lib/layout";
import { decryptAccessToken } from "@/lib/tokens";
import { ragBand } from "@/lib/dashboard-insights";
import { getScoringSettings } from "@/lib/settings";
import { SEVERITY_ACCENT } from "@/lib/schemas/assessment";
import { AUTOMATED_FINDING_DESCRIPTION } from "@/lib/schemas/findings";
import {
  computeReviewCounts,
  computeSectionScores,
  isReviewFilter,
} from "@/lib/assessment-review";
import {
  computeQuestionVisibility,
  toPortalAnswerValue,
  type PortalAnswers,
} from "@/lib/portal";
import { cn, formatResponseValue, ragProgressClass } from "@/lib/utils";

export const dynamic = "force-dynamic";

const LIFECYCLE_STATUSES = [
  "DRAFT",
  "SENT",
  "IN_PROGRESS",
  "SUBMITTED",
  "UNDER_REVIEW",
  "COMPLETED",
] as const;

type AssessmentDetailPageProps = {
  params: Promise<{ assessmentId: string }>;
  searchParams: Promise<RawSearchParams>;
};

export async function generateMetadata({
  params,
}: AssessmentDetailPageProps): Promise<Metadata> {
  return generateGatedMetadataTitle({
    permissions: [PERMISSIONS.ASSESSMENTS_VIEW],
    namespace: "Assessments.detail",
    load: async () => {
      const { assessmentId } = await params;
      return getAssessmentTitle(assessmentId);
    },
    formatTitle: (assessment) => assessment.title,
  });
}

export default async function AssessmentDetailPage({
  params,
  searchParams,
}: AssessmentDetailPageProps) {
  const user = await requirePermission(PERMISSIONS.ASSESSMENTS_VIEW);
  const translations = await getTranslations("Assessments.detail");
  const reportTranslations = await getTranslations("Reports");
  const commonTranslations = await getTranslations("Common");
  const dateFormatter = await getFormatter();
  const canCreate = hasPermission(
    user.permissions,
    PERMISSIONS.ASSESSMENTS_CREATE,
  );
  const canEdit = hasPermission(user.permissions, PERMISSIONS.ASSESSMENTS_EDIT);
  const canReview = hasPermission(
    user.permissions,
    PERMISSIONS.ASSESSMENTS_REVIEW,
  );
  const canDelete = hasPermission(
    user.permissions,
    PERMISSIONS.ASSESSMENTS_DELETE,
  );
  const canEditVendor = hasPermission(
    user.permissions,
    PERMISSIONS.VENDORS_EDIT,
  );
  const canViewVendors = hasPermission(
    user.permissions,
    PERMISSIONS.VENDORS_VIEW,
  );
  const { assessmentId } = await params;
  const [assessment, scoringSettings] = await Promise.all([
    getAssessment(assessmentId),
    getScoringSettings(),
  ]);
  if (!assessment) {
    notFound();
  }

  const searchParameters = coerceSearchParams(await searchParams);
  const reviewFilter = isReviewFilter(searchParameters.review)
    ? searchParameters.review
    : "all";
  const ragThresholds = scoringSettings.ragThresholds;

  const isDraft = assessment.status === "DRAFT";
  const isReviewable =
    assessment.status === "SUBMITTED" || assessment.status === "UNDER_REVIEW";
  const isCompleted = assessment.status === "COMPLETED";
  const canRetryClarification =
    assessment.status === "IN_PROGRESS" &&
    canReview &&
    (await hasRetryableClarificationEmails(assessment.id));
  const hasAccessToken = Boolean(assessment.accessToken);
  const portalToken =
    canEdit && assessment.accessToken
      ? decryptAccessToken(assessment.accessToken)
      : null;
  const portalUrl = portalToken ? `${env.APP_URL}/portal/${portalToken}` : null;

  const responseByQuestion = new Map(
    assessment.responses.map((response) => [
      response.assessmentQuestionId,
      response,
    ]),
  );
  const reviewAnswers: PortalAnswers = {};
  for (const response of assessment.responses) {
    reviewAnswers[response.assessmentQuestionId] = {
      value: toPortalAnswerValue(response.value),
      isNotApplicable: response.isNotApplicable,
    };
  }
  const questionVisibility = computeQuestionVisibility(
    assessment.questions,
    reviewAnswers,
  );
  const visibleQuestions = assessment.questions.filter(
    (question) => questionVisibility.get(question.id) !== false,
  );
  const evidenceByQuestion = new Map<string, typeof assessment.evidence>();
  for (const item of assessment.evidence) {
    if (!item.assessmentQuestionId) continue;
    const evidenceForQuestion =
      evidenceByQuestion.get(item.assessmentQuestionId) ?? [];
    evidenceForQuestion.push(item);
    evidenceByQuestion.set(item.assessmentQuestionId, evidenceForQuestion);
  }

  const reviewResponses = assessment.responses.map((response) => ({
    assessmentQuestionId: response.assessmentQuestionId,
    value: response.value,
    isNotApplicable: response.isNotApplicable,
    isCompliant: response.isCompliant,
    review: response.review ? { decision: response.review.decision } : null,
  }));
  const reviewCounts = computeReviewCounts(
    assessment.questions,
    reviewResponses,
  );
  const sectionScores = computeSectionScores(
    assessment.questions,
    reviewResponses,
    scoringSettings.riskWeights,
  );

  type AssessmentRecord = NonNullable<typeof assessment>;

  function toWorkspaceComment(comment: AssessmentRecord["comments"][number]) {
    return {
      id: comment.id,
      authorName: comment.authorName,
      body: comment.body,
      visibility: comment.visibility,
      createdAt: comment.createdAt.toISOString(),
    };
  }

  const workspaceQuestions: WorkspaceQuestion[] = visibleQuestions
    .map((question) => {
      const response = responseByQuestion.get(question.id);
      const topLevelComments = assessment.comments.filter(
        (comment) =>
          comment.assessmentQuestionId === question.id && !comment.parentId,
      );
      const replies: Record<string, WorkspaceComment[]> = {};
      for (const comment of topLevelComments) {
        replies[comment.id] = assessment.comments
          .filter((reply) => reply.parentId === comment.id)
          .map(toWorkspaceComment);
      }
      const expectedAnswer =
        question.expectedAnswer === null ||
        question.expectedAnswer === undefined ||
        (typeof question.expectedAnswer === "string" &&
          question.expectedAnswer.trim().length === 0)
          ? null
          : formatResponseValue(question.expectedAnswer);
      return {
        id: question.id,
        sectionTitle: question.sectionTitle,
        text: question.text,
        type: question.type,
        riskWeight: question.riskWeight,
        expectedAnswer,
        response: response
          ? {
              id: response.id,
              value: response.value,
              isNotApplicable: response.isNotApplicable,
              isCompliant: response.isCompliant,
              review: response.review
                ? {
                    decision: response.review.decision,
                    note: response.review.note,
                    reviewerName:
                      response.review.reviewer?.name ??
                      response.review.reviewer?.email ??
                      null,
                    createdAt: response.review.createdAt.toISOString(),
                  }
                : null,
            }
          : null,
        evidence: (evidenceByQuestion.get(question.id) ?? []).map((item) => ({
          id: item.id,
          fileName: item.fileName,
          mimeType: item.mimeType,
          note: item.note,
        })),
        comments: topLevelComments.map(toWorkspaceComment),
        replies,
      };
    })
    .filter((question) => !question.response?.isNotApplicable);

  const openFindings = assessment.findings.filter(
    (finding) => finding.status === "OPEN",
  ).length;
  const currentStatusIndex = LIFECYCLE_STATUSES.indexOf(
    assessment.status as (typeof LIFECYCLE_STATUSES)[number],
  );
  const missingApprovals = reviewCounts.pending + reviewCounts.clarification;

  function riskLabel(score: number): string {
    const band = ragBand(score, ragThresholds);
    if (band === "green") return translations("score.low");
    if (band === "amber") return translations("score.moderate");
    return translations("score.high");
  }

  function formatDate(date: Date | null | undefined): string {
    if (!date) return translations("meta.notSet");
    return dateFormatter.dateTime(date, {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  }

  function formatDateTime(date: Date | null | undefined): string {
    if (!date) return translations("meta.notSet");
    return dateFormatter.dateTime(date, {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "UTC",
    });
  }

  const recurrenceLabel = translations.has(
    `meta.recurrences.${assessment.recurrence}`,
  )
    ? translations(`meta.recurrences.${assessment.recurrence}`)
    : assessment.recurrence;

  const guidance = isDraft
    ? {
        tone: "info" as const,
        title: translations("guidance.draftTitle"),
        body: translations("guidance.draftBody"),
      }
    : isReviewable
      ? missingApprovals > 0
        ? {
            tone: "warning" as const,
            title: translations("guidance.pendingTitle", {
              count: missingApprovals,
            }),
            body: translations("guidance.pendingBody"),
          }
        : {
            tone: "info" as const,
            title: translations("guidance.readyTitle"),
            body: translations("guidance.readyBody"),
          }
      : isCompleted
        ? {
            tone: "info" as const,
            title: translations("guidance.completedTitle"),
            body: translations("guidance.completedBody"),
          }
        : {
            tone: "info" as const,
            title: translations("guidance.awaitingTitle"),
            body: translations("guidance.awaitingBody"),
          };

  return (
    <div className="flex w-full flex-col gap-6">
      <Breadcrumbs
        segments={
          searchParameters.back?.startsWith("/assessments")
            ? [
                {
                  label: translations("breadcrumbs.assessments"),
                  href: searchParameters.back,
                },
                { label: assessment.title },
              ]
            : [
                {
                  label: translations("breadcrumbs.vendors"),
                  href: canViewVendors ? "/vendors" : undefined,
                },
                {
                  label: assessment.vendor.name,
                  href: canViewVendors
                    ? `/vendors/${assessment.vendorId}`
                    : undefined,
                },
                { label: assessment.title },
              ]
        }
      />
      <PageHeader
        icon={ClipboardCheck}
        title={
          <span className="flex flex-wrap items-center gap-2">
            {assessment.title}
            <AssessmentStatusBadge status={assessment.status} />
          </span>
        }
        description={
          <>
            {canViewVendors ? (
              <Link
                href={`/vendors/${assessment.vendorId}`}
                className="hover:underline"
              >
                {assessment.vendor.name}
              </Link>
            ) : (
              <span dir="auto">{assessment.vendor.name}</span>
            )}
            {assessment.template
              ? ` · ${assessment.template.name} v${assessment.template.version}`
              : ""}
            {assessment.reviewer
              ? translations("meta.reviewer", {
                  name: assessment.reviewer.name,
                })
              : ""}
          </>
        }
        actions={
          <ActionGroup>
            {isReviewable && canReview ? (
              <>
                <SendBackDialog assessmentId={assessment.id} />
                <FinalizeButton assessmentId={assessment.id} />
              </>
            ) : canRetryClarification ? (
              <SendBackDialog assessmentId={assessment.id} />
            ) : null}
            {isCompleted && canReview ? (
              <form action={reopenReviewAction}>
                <input
                  type="hidden"
                  name="assessmentId"
                  value={assessment.id}
                />
                <Button type="submit" variant="outline" size="sm">
                  <RotateCcw aria-hidden="true" className="size-4" />
                  {translations("actions.reopen")}
                </Button>
              </form>
            ) : null}
            <Button asChild variant="outline" size="sm">
              <a href={`/api/assessments/${assessment.id}/export`} download>
                <Download aria-hidden="true" className="size-4" />
                {translations("actions.exportCsv")}
              </a>
            </Button>
            {assessment.status === "SUBMITTED" ||
            assessment.status === "UNDER_REVIEW" ||
            assessment.status === "COMPLETED" ? (
              <>
                <Button asChild variant="outline" size="sm">
                  <PendingLink
                    href={`/api/assessments/${assessment.id}/pdf`}
                    pendingLabel={translations("actions.preparingReport")}
                  >
                    <FileDown aria-hidden="true" className="size-4" />
                    {translations("actions.downloadPdf")}
                  </PendingLink>
                </Button>
                <Button asChild variant="outline" size="sm">
                  <PendingLink
                    href={`/api/assessments/${assessment.id}/evidence-pack`}
                    pendingLabel={translations("actions.preparingReport")}
                  >
                    <FileDown aria-hidden="true" className="size-4" />
                    {reportTranslations("downloadEvidencePack")}
                  </PendingLink>
                </Button>
              </>
            ) : null}
            {canDelete ? (
              <form
                id={`delete-assessment-${assessment.id}`}
                action={deleteAssessmentAction}
              >
                <input
                  type="hidden"
                  name="assessmentId"
                  value={assessment.id}
                />
                <ConfirmDialog
                  title={translations("actions.deleteTitle")}
                  description={translations("actions.deleteDescription", {
                    title: assessment.title,
                  })}
                  formId={`delete-assessment-${assessment.id}`}
                >
                  <Button type="button" variant="destructive">
                    <Trash2 aria-hidden="true" className="size-4" />
                    {translations("actions.delete")}
                  </Button>
                </ConfirmDialog>
              </form>
            ) : null}
          </ActionGroup>
        }
      />

      <SectionCard>
        <ol
          aria-label={translations("lifecycle.label")}
          className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center"
        >
          {LIFECYCLE_STATUSES.map((status, index) => {
            const isComplete = index < currentStatusIndex;
            const isCurrent = index === currentStatusIndex;
            return (
              <li
                key={status}
                className="flex min-w-0 flex-1 items-center gap-2"
                aria-current={isCurrent ? "step" : undefined}
              >
                <span
                  className={cn(
                    "grid size-6 shrink-0 place-items-center rounded-full border text-xs font-semibold",
                    isComplete
                      ? "border-success/40 bg-success/10 text-success-text"
                      : isCurrent
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border text-muted-foreground",
                  )}
                >
                  {isComplete ? (
                    <Check aria-hidden="true" className="size-3.5" />
                  ) : (
                    index + 1
                  )}
                </span>
                <span
                  className={cn(
                    "truncate text-xs font-medium",
                    isCurrent ? "text-foreground" : "text-muted-foreground",
                  )}
                >
                  {commonTranslations.has(`assessmentStatuses.${status}`)
                    ? commonTranslations(`assessmentStatuses.${status}`)
                    : status}
                </span>
                {index < LIFECYCLE_STATUSES.length - 1 ? (
                  <span
                    aria-hidden="true"
                    className="bg-border hidden h-px flex-1 sm:block"
                  />
                ) : null}
              </li>
            );
          })}
        </ol>
      </SectionCard>

      <InfoCallout tone={guidance.tone} title={guidance.title}>
        {guidance.body}
      </InfoCallout>

      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: translations("meta.dueDate"),
            value: formatDate(assessment.dueDate),
          },
          {
            label: translations("meta.sent"),
            value: assessment.sentAt
              ? formatDateTime(assessment.sentAt)
              : translations("meta.notSet"),
          },
          {
            label: translations("meta.submitted"),
            value: assessment.submittedAt
              ? formatDateTime(assessment.submittedAt)
              : translations("meta.notSet"),
          },
          {
            label: translations("meta.recurrence"),
            value:
              assessment.recurrence === "NONE"
                ? recurrenceLabel
                : assessment.nextRunAt
                  ? `${recurrenceLabel} · ${translations("meta.nextReview", {
                      date: formatDate(assessment.nextRunAt),
                    })}`
                  : recurrenceLabel,
          },
        ].map((item) => (
          <div
            key={item.label}
            className="border-border/60 bg-card rounded-lg border px-3 py-2.5"
          >
            <dt className="text-muted-foreground text-xs">{item.label}</dt>
            <dd className="mt-0.5 text-sm font-medium">{item.value}</dd>
          </div>
        ))}
      </dl>

      {isDraft ? (
        <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
          {canEdit ? (
            <DraftEditor
              assessmentId={assessment.id}
              title={assessment.title}
              dueDate={
                assessment.dueDate
                  ? assessment.dueDate.toISOString().slice(0, 10)
                  : ""
              }
            />
          ) : null}
          {canCreate ? (
            <SectionCard
              title={translations("vendorAccess.title")}
              description={translations("vendorAccess.draftDescription")}
            >
              <SendForms assessmentId={assessment.id} canEdit={canEdit} />
            </SectionCard>
          ) : null}
        </div>
      ) : (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1.7fr)_minmax(300px,0.9fr)] xl:items-start">
          <div className="flex min-w-0 flex-col gap-6">
            {workspaceQuestions.length > 0 ? (
              <AssessmentReviewWorkspace
                assessmentId={assessment.id}
                questions={workspaceQuestions}
                sectionScores={sectionScores}
                initialFilter={reviewFilter}
                counts={reviewCounts}
                canReview={canReview}
                isReviewable={isReviewable}
                canEditVendor={canEditVendor}
              />
            ) : (
              <SectionCard title={translations("responses.title")}>
                <EmptyState
                  compact
                  icon="assessments"
                  title={translations("responses.noQuestionsTitle")}
                  description={translations("responses.noQuestionsDescription")}
                />
              </SectionCard>
            )}
          </div>

          <aside
            className={cn("flex min-w-0 flex-col gap-6", STICKY_RAIL_XL_CLASS)}
          >
            {assessment.score !== null ? (
              <SectionCard
                title={translations("score.title")}
                description={translations("score.subtitle")}
              >
                <div className="flex flex-col gap-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <ScoreBadge
                      score={assessment.score}
                      size="lg"
                      thresholds={ragThresholds}
                    />
                    <span className="text-muted-foreground text-sm">
                      {riskLabel(assessment.score)}
                    </span>
                  </div>
                  <ProgressBar
                    value={Math.round(assessment.score * 100)}
                    label={translations("score.title")}
                    className={ragProgressClass(
                      assessment.score,
                      ragThresholds,
                    )}
                  />
                  <p className="text-muted-foreground text-xs">
                    {translations("score.legend", {
                      band: riskLabel(assessment.score),
                      green: Math.round(ragThresholds.green * 100),
                      amber: Math.round(ragThresholds.amber * 100),
                    })}
                  </p>

                  {sectionScores.length > 0 ? (
                    <div className="flex flex-col gap-3">
                      {sectionScores.map((section) => (
                        <div
                          key={section.sectionTitle}
                          className="flex flex-col gap-1"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="min-w-0 truncate font-medium">
                              {section.sectionTitle}
                            </span>
                            <span className="text-muted-foreground shrink-0 tabular-nums">
                              {section.score !== null
                                ? translations("score.sectionMeta", {
                                    percent: Math.round(section.score * 100),
                                    count: section.questionCount,
                                  })
                                : translations("score.notScored")}
                            </span>
                          </div>
                          {section.score !== null ? (
                            <ProgressBar
                              value={Math.round(section.score * 100)}
                              label={section.sectionTitle}
                              className={ragProgressClass(
                                section.score,
                                ragThresholds,
                              )}
                            />
                          ) : null}
                        </div>
                      ))}
                    </div>
                  ) : null}

                  <InfoCallout
                    tone="neutral"
                    title={translations("score.howTitle")}
                  >
                    {translations("score.howBody")}
                  </InfoCallout>
                </div>
              </SectionCard>
            ) : null}

            {reviewCounts.total > 0 ? (
              <SectionCard
                title={translations("responses.progressTitle")}
                description={translations("responses.progressDescription")}
              >
                <div className="flex flex-col gap-4">
                  <StackedProgressBar
                    label={translations("responses.progressAria")}
                    segments={[
                      {
                        key: "approved",
                        value: reviewCounts.approved,
                        className: "bg-success",
                      },
                      {
                        key: "clarification",
                        value: reviewCounts.clarification,
                        className: "bg-info",
                      },
                      {
                        key: "pending",
                        value: reviewCounts.pending,
                        className: "bg-warning",
                      },
                      {
                        key: "unanswered",
                        value: reviewCounts.unanswered,
                        className: "bg-muted-foreground/30",
                      },
                    ]}
                  />
                  <dl className="grid grid-cols-2 gap-2 text-sm">
                    {[
                      {
                        key: "approved",
                        label: translations("responses.progress.approved"),
                        count: reviewCounts.approved,
                        dot: "bg-success",
                      },
                      {
                        key: "clarification",
                        label: translations("responses.progress.clarification"),
                        count: reviewCounts.clarification,
                        dot: "bg-info",
                      },
                      {
                        key: "pending",
                        label: translations("responses.progress.pending"),
                        count: reviewCounts.pending,
                        dot: "bg-warning",
                      },
                      {
                        key: "unanswered",
                        label: translations("responses.progress.unanswered"),
                        count: reviewCounts.unanswered,
                        dot: "bg-muted-foreground/40",
                      },
                    ].map((item) => (
                      <div
                        key={item.key}
                        className="flex items-center justify-between gap-2"
                      >
                        <dt className="text-muted-foreground flex items-center gap-1.5">
                          <span
                            aria-hidden="true"
                            className={cn(
                              "size-2 shrink-0 rounded-full",
                              item.dot,
                            )}
                          />
                          {item.label}
                        </dt>
                        <dd className="m-0 font-semibold tabular-nums">
                          {item.count}
                        </dd>
                      </div>
                    ))}
                  </dl>
                  <p className="text-muted-foreground text-xs">
                    {translations("responses.progressHint", {
                      count: reviewCounts.unanswered,
                    })}
                  </p>
                </div>
              </SectionCard>
            ) : null}

            {assessment.findings.length > 0 ? (
              <SectionCard
                title={translations("findings.summary", {
                  count: assessment.findings.length,
                  open: openFindings,
                })}
                actions={
                  canViewVendors ? (
                    <Link
                      href={`/risk-register?vendorId=${assessment.vendorId}`}
                      className="text-primary-text text-xs font-medium hover:underline"
                    >
                      {translations("findings.viewInRegister")}
                    </Link>
                  ) : null
                }
              >
                <div className="flex flex-col gap-3">
                  {assessment.findings.map((finding) => (
                    <div
                      key={finding.id}
                      className={cn(
                        "rounded-md border p-3",
                        SEVERITY_ACCENT[finding.severity] ?? "",
                      )}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <span className="min-w-0 text-sm font-medium">
                          {finding.title}
                        </span>
                        <FindingBadges
                          severity={finding.severity}
                          status={finding.status}
                        />
                      </div>
                      <p className="text-muted-foreground mt-1 text-xs">
                        {finding.description === AUTOMATED_FINDING_DESCRIPTION
                          ? translations("findings.automatedDescription")
                          : finding.description}
                      </p>
                      {finding.controlCodes.length > 0 ? (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {finding.controlCodes.map((code) => (
                            <Badge
                              key={code}
                              variant="outline"
                              className="font-mono text-xs"
                            >
                              {code}
                            </Badge>
                          ))}
                        </div>
                      ) : null}
                      {finding.resolutionNote || finding.resolvedAt ? (
                        <p className="text-muted-foreground mt-1 text-xs">
                          {finding.resolutionNote
                            ? `“${finding.resolutionNote}” · `
                            : ""}
                          {finding.resolvedBy?.name ??
                            translations("findings.deletedUser")}
                          {finding.resolvedAt
                            ? ` · ${dateFormatter.dateTime(finding.resolvedAt, {
                                day: "2-digit",
                                month: "short",
                                year: "numeric",
                              })}`
                            : ""}
                        </p>
                      ) : null}
                      {canReview ? (
                        <div className="mt-2 flex justify-end">
                          <FindingStatusSheet
                            findingId={finding.id}
                            title={finding.title}
                            vendorName={assessment.vendor.name}
                            assessmentTitle={assessment.title}
                            currentStatus={finding.status}
                            currentNote={finding.resolutionNote ?? ""}
                            severity={finding.severity}
                          />
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              </SectionCard>
            ) : assessment.score !== null ? (
              <SectionCard title={translations("findings.noneTitle")}>
                <p className="text-muted-foreground text-sm">
                  {translations("findings.allCompliant")}
                </p>
              </SectionCard>
            ) : null}

            {canEdit || portalUrl ? (
              <SectionCard
                title={translations("vendorAccess.title")}
                description={translations("vendorAccess.description")}
              >
                {portalUrl ? (
                  <div className="flex flex-col gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        variant="secondary"
                        className="bg-success/10 text-success-text text-xs"
                      >
                        {translations("link.active")}
                      </Badge>
                      {assessment.portalPasswordHash ? (
                        <Badge variant="secondary" className="text-xs">
                          {translations("link.passwordProtected")}
                        </Badge>
                      ) : null}
                      <span className="text-muted-foreground text-xs">
                        {assessment.tokenExpiresAt
                          ? translations("link.expires", {
                              date: formatDate(assessment.tokenExpiresAt),
                            })
                          : translations("link.noExpiry")}
                      </span>
                    </div>
                    <CopyLink value={portalUrl} />
                    <div className="flex flex-wrap items-center gap-2">
                      <Button asChild variant="outline" size="sm">
                        <a
                          href={portalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <ExternalLink aria-hidden="true" className="size-4" />
                          {translations("vendorAccess.openPortal")}
                        </a>
                      </Button>
                      <form action={extendAssessmentAction}>
                        <input
                          type="hidden"
                          name="assessmentId"
                          value={assessment.id}
                        />
                        <Button type="submit" variant="outline" size="sm">
                          {translations("link.extend")}
                        </Button>
                      </form>
                      <form
                        id={`regenerate-${assessment.id}`}
                        action={regenerateAssessmentAction}
                      >
                        <input
                          type="hidden"
                          name="assessmentId"
                          value={assessment.id}
                        />
                        <ConfirmDialog
                          title={translations("link.regenerateTitle")}
                          description={translations(
                            "link.regenerateDescription",
                          )}
                          confirmLabel={translations("link.regenerate")}
                          formId={`regenerate-${assessment.id}`}
                        >
                          <Button type="button" variant="outline" size="sm">
                            {translations("link.regenerate")}
                          </Button>
                        </ConfirmDialog>
                      </form>
                      <form
                        id={`revoke-${assessment.id}`}
                        action={revokeAssessmentAction}
                      >
                        <input
                          type="hidden"
                          name="assessmentId"
                          value={assessment.id}
                        />
                        <ConfirmDialog
                          title={translations("link.revokeTitle")}
                          description={translations("link.revokeDescription")}
                          confirmLabel={translations("link.revoke")}
                          variant="destructive"
                          formId={`revoke-${assessment.id}`}
                        >
                          <Button type="button" variant="ghost" size="sm">
                            {translations("link.revoke")}
                          </Button>
                        </ConfirmDialog>
                      </form>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col gap-3">
                    <div>
                      <Badge variant="secondary" className="text-xs">
                        {translations("link.inactive")}
                      </Badge>
                    </div>
                    <p className="text-muted-foreground text-sm">
                      {hasAccessToken
                        ? translations("link.decryptFailedDescription")
                        : translations("link.revokedDescription")}
                    </p>
                    {canEdit ? (
                      <form
                        id={`regenerate-${assessment.id}`}
                        action={regenerateAssessmentAction}
                      >
                        <input
                          type="hidden"
                          name="assessmentId"
                          value={assessment.id}
                        />
                        <ConfirmDialog
                          title={translations("link.regenerateTitle")}
                          description={translations(
                            "link.regenerateDescription",
                          )}
                          confirmLabel={translations("link.regenerate")}
                          formId={`regenerate-${assessment.id}`}
                        >
                          <Button type="button" variant="outline" size="sm">
                            {translations("link.regenerate")}
                          </Button>
                        </ConfirmDialog>
                      </form>
                    ) : null}
                  </div>
                )}
                <p className="text-muted-foreground mt-4 text-xs leading-relaxed">
                  {translations("vendorAccess.exportHint")}
                </p>
              </SectionCard>
            ) : null}
          </aside>
        </div>
      )}
    </div>
  );
}
