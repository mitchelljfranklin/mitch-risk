import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import {
  ClipboardCheck,
  Download,
  FileDown,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";

import { CopyLink } from "@/components/copy-link";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { PageHeader } from "@/components/page-header";
import { AssessmentStatusBadge } from "@/components/assessment-status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ActionGroup } from "@/components/action-group";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { ProgressBar } from "@/components/progress-bar";
import { PendingLink } from "@/components/pending-link";
import { SectionCard } from "@/components/section-card";
import { prisma } from "@/lib/prisma";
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
import { FindingStatusForm } from "./finding-status-form";
import { ReviewPanel } from "@/components/review-panel";
import { AttachEvidenceButton } from "@/components/attach-evidence-button";
import { EvidencePreview } from "@/components/evidence-preview";
import { ScoreBadge } from "@/components/score-badge";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import { getAssessment } from "@/lib/db/assessments";
import { env } from "@/lib/env";
import { decryptAccessToken } from "@/lib/tokens";
import { ragBand } from "@/lib/dashboard-insights";
import { getScoringSettings } from "@/lib/settings";
import {
  FINDING_STATUS_STYLES,
  SEVERITY_ACCENT,
  SEVERITY_STYLES,
} from "@/lib/schemas/assessment";
import { AUTOMATED_FINDING_DESCRIPTION } from "@/lib/schemas/findings";
import { cn, formatResponseValue, ragProgressClass } from "@/lib/utils";

export const dynamic = "force-dynamic";

type AssessmentDetailPageProps = {
  params: Promise<{ assessmentId: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
};

export async function generateMetadata({
  params,
}: AssessmentDetailPageProps): Promise<Metadata> {
  const { assessmentId } = await params;
  const assessment = await prisma.assessment.findUnique({
    where: { id: assessmentId },
    select: { title: true },
  });
  if (!assessment) {
    const translations = await getTranslations("Assessments.detail");
    return { title: translations("notFound") };
  }
  return { title: assessment.title };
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
  const { assessmentId } = await params;
  const [assessment, scoringSettings] = await Promise.all([
    getAssessment(assessmentId),
    getScoringSettings(),
  ]);
  if (!assessment) {
    notFound();
  }

  const searchParameters = await searchParams;
  const reviewFilter = searchParameters.review ?? "all";
  const ragThresholds = scoringSettings.ragThresholds;

  const isDraft = assessment.status === "DRAFT";
  const isReviewable =
    assessment.status === "SUBMITTED" || assessment.status === "UNDER_REVIEW";
  const isCompleted = assessment.status === "COMPLETED";
  const hasAccessToken = Boolean(assessment.accessToken);
  const portalToken =
    canEdit && assessment.accessToken
      ? decryptAccessToken(assessment.accessToken)
      : null;
  const portalUrl = portalToken ? `${env.APP_URL}/portal/${portalToken}` : null;

  // Review progress across answerable (non-N/A) responses.
  const answerable = assessment.responses.filter(
    (response) => !response.isNotApplicable,
  );
  const reviewCounts = {
    total: answerable.length,
    approved: answerable.filter(
      (response) => response.review?.decision === "APPROVED",
    ).length,
    clarification: answerable.filter(
      (response) => response.review?.decision === "CLARIFICATION_REQUESTED",
    ).length,
    pending: answerable.filter((response) => !response.review).length,
  };

  const openFindings = assessment.findings.filter(
    (finding) => finding.status === "OPEN",
  ).length;

  type ResponseRow = (typeof assessment.responses)[number];
  function matchesReviewFilter(response: ResponseRow | undefined): boolean {
    if (reviewFilter === "all") return true;
    if (!response || response.isNotApplicable) return false;
    if (reviewFilter === "pending") return !response.review;
    if (reviewFilter === "approved")
      return response.review?.decision === "APPROVED";
    if (reviewFilter === "clarification")
      return response.review?.decision === "CLARIFICATION_REQUESTED";
    return true;
  }

  const reviewFilters = [
    { value: "all", label: translations("responses.filters.all") },
    {
      value: "pending",
      label: translations("responses.filters.pending", {
        count: reviewCounts.pending,
      }),
    },
    {
      value: "approved",
      label: translations("responses.filters.approved", {
        count: reviewCounts.approved,
      }),
    },
    {
      value: "clarification",
      label: translations("responses.filters.clarification", {
        count: reviewCounts.clarification,
      }),
    },
  ];

  const responsesByQuestion = new Map(
    assessment.responses.map((response) => [
      response.assessmentQuestionId,
      response,
    ]),
  );
  const evidenceByQuestion = new Map<string, typeof assessment.evidence>();
  for (const item of assessment.evidence) {
    if (!item.assessmentQuestionId) {
      continue;
    }
    const evidenceForQuestion =
      evidenceByQuestion.get(item.assessmentQuestionId) ?? [];
    evidenceForQuestion.push(item);
    evidenceByQuestion.set(item.assessmentQuestionId, evidenceForQuestion);
  }
  const commentsByQuestion = new Map<string, typeof assessment.comments>();
  const replyByParentId = new Map<string, typeof assessment.comments>();
  for (const comment of assessment.comments) {
    const questionId = comment.assessmentQuestionId ?? "";
    const commentsForQuestion = commentsByQuestion.get(questionId) ?? [];
    commentsForQuestion.push(comment);
    commentsByQuestion.set(questionId, commentsForQuestion);
    if (comment.parentId) {
      const repliesForComment = replyByParentId.get(comment.parentId) ?? [];
      repliesForComment.push(comment);
      replyByParentId.set(comment.parentId, repliesForComment);
    }
  }

  const repliesRecord: Record<
    string,
    Array<{
      id: string;
      authorName: string;
      body: string;
      visibility: string;
      createdAt: string;
    }>
  > = {};
  for (const [parentId, replies] of replyByParentId) {
    repliesRecord[parentId] = replies.map((reply) => ({
      id: reply.id,
      authorName: reply.authorName,
      body: reply.body,
      visibility: reply.visibility,
      createdAt: reply.createdAt.toISOString(),
    }));
  }

  function riskLabel(score: number): string {
    const band = ragBand(score, ragThresholds);
    if (band === "green") {
      return translations("score.low");
    }
    if (band === "amber") {
      return translations("score.moderate");
    }
    return translations("score.high");
  }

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
                  href: "/vendors",
                },
                {
                  label: assessment.vendor.name,
                  href: `/vendors/${assessment.vendorId}`,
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
            <Link
              href={`/vendors/${assessment.vendorId}`}
              className="hover:underline"
            >
              {assessment.vendor.name}
            </Link>
            {assessment.template
              ? ` · ${assessment.template.name} v${assessment.template.version}`
              : ""}
            {assessment.dueDate
              ? translations("meta.due", {
                  date: dateFormatter.dateTime(assessment.dueDate, {
                    day: "2-digit",
                    month: "short",
                    year: "numeric",
                    timeZone: "UTC",
                  }),
                })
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

      {isDraft && canCreate ? (
        <SectionCard
          title={translations("draft.createLinkTitle")}
          description={translations("draft.createLinkDescription")}
        >
          <SendForms assessmentId={assessment.id} />
        </SectionCard>
      ) : null}

      {isDraft && canEdit ? (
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

      {portalUrl ? (
        <SectionCard title={translations("link.title")}>
          <div className="flex flex-col gap-3">
            <CopyLink value={portalUrl} />
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-muted-foreground text-xs">
                {assessment.tokenExpiresAt
                  ? translations("link.expires", {
                      date: dateFormatter.dateTime(assessment.tokenExpiresAt, {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                      }),
                    })
                  : translations("link.noExpiry")}
              </p>
              {assessment.portalPasswordHash ? (
                <Badge variant="secondary" className="text-xs">
                  {translations("link.passwordProtected")}
                </Badge>
              ) : null}
            </div>
            {canEdit ? (
              <div className="flex flex-wrap items-center gap-2">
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
                <form action={regenerateAssessmentAction}>
                  <input
                    type="hidden"
                    name="assessmentId"
                    value={assessment.id}
                  />
                  <Button type="submit" variant="outline" size="sm">
                    {translations("link.regenerate")}
                  </Button>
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
            ) : null}
          </div>
        </SectionCard>
      ) : null}

      {!isDraft && (!hasAccessToken || (canEdit && !portalToken)) ? (
        <SectionCard title={translations("link.revokedTitle")}>
          <div className="flex flex-col gap-3">
            <p className="text-muted-foreground text-sm">
              {translations("link.revokedDescription")}
            </p>
            {canEdit ? (
              <form action={regenerateAssessmentAction}>
                <input
                  type="hidden"
                  name="assessmentId"
                  value={assessment.id}
                />
                <Button type="submit" variant="outline" size="sm">
                  {translations("link.regenerate")}
                </Button>
              </form>
            ) : null}
          </div>
        </SectionCard>
      ) : null}

      {assessment.score !== null ? (
        <SectionCard title={translations("score.title")}>
          <div className="flex flex-col gap-2">
            <div className="flex items-baseline gap-3">
              <ScoreBadge
                score={assessment.score}
                size="lg"
                thresholds={ragThresholds}
              />
              <span className="text-muted-foreground text-sm">
                {riskLabel(assessment.score)}
              </span>
            </div>
            <div>
              <ProgressBar
                value={Math.round(assessment.score * 100)}
                label={translations("score.title")}
                className={ragProgressClass(assessment.score, ragThresholds)}
              />
            </div>
          </div>
        </SectionCard>
      ) : null}

      {assessment.findings.length > 0 ? (
        <SectionCard
          title={translations("findings.summary", {
            count: assessment.findings.length,
            open: openFindings,
          })}
        >
          <div className="flex flex-col gap-2">
            {assessment.findings.map((finding) => {
              return (
                <div
                  key={finding.id}
                  className={`rounded-md border p-3 ${SEVERITY_ACCENT[finding.severity] ?? ""}`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={cn(
                        "inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium",
                        SEVERITY_STYLES[finding.severity] ??
                          "bg-muted text-muted-foreground",
                      )}
                    >
                      {commonTranslations.has(`tiers.${finding.severity}`)
                        ? commonTranslations(`tiers.${finding.severity}`)
                        : finding.severity}
                    </span>
                    <span
                      className={cn(
                        "inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium",
                        FINDING_STATUS_STYLES[finding.status] ??
                          "bg-muted text-muted-foreground",
                      )}
                    >
                      {commonTranslations.has(
                        `findingStatuses.${finding.status}`,
                      )
                        ? commonTranslations(
                            `findingStatuses.${finding.status}`,
                          )
                        : finding.status}
                    </span>
                    <span className="text-sm font-medium">{finding.title}</span>
                  </div>
                  <p className="text-muted-foreground mt-1 text-sm">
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
                    <FindingStatusForm
                      findingId={finding.id}
                      assessmentId={assessment.id}
                      currentStatus={finding.status}
                      currentNote={finding.resolutionNote ?? ""}
                    />
                  ) : null}
                </div>
              );
            })}
          </div>
        </SectionCard>
      ) : assessment.score !== null ? (
        <SectionCard title={translations("findings.noneTitle")}>
          <p className="text-muted-foreground text-sm">
            {translations("findings.allCompliant")}
          </p>
        </SectionCard>
      ) : null}

      {assessment.questions.length > 0 ? (
        <SectionCard
          title={translations("responses.title")}
          description={
            reviewCounts.total > 0 ? (
              <>
                {translations("responses.summary", {
                  approved: reviewCounts.approved,
                  total: reviewCounts.total,
                  pending: reviewCounts.pending,
                })}
                {reviewCounts.clarification > 0
                  ? translations("responses.summaryClarifications", {
                      count: reviewCounts.clarification,
                    })
                  : ""}
              </>
            ) : undefined
          }
        >
          <div className="flex flex-col gap-3">
            {reviewCounts.total > 0 ? (
              <>
                <ProgressBar
                  value={Math.round(
                    (reviewCounts.approved / reviewCounts.total) * 100,
                  )}
                  label={translations("responses.title")}
                  className="bg-success"
                />
                <div className="flex flex-wrap gap-1.5">
                  {reviewFilters.map((filter) => (
                    <Button
                      key={filter.value}
                      asChild
                      size="sm"
                      variant={
                        reviewFilter === filter.value ? "default" : "outline"
                      }
                    >
                      <Link
                        href={`/assessments/${assessment.id}${filter.value === "all" ? "" : `?review=${filter.value}`}`}
                      >
                        {filter.label}
                      </Link>
                    </Button>
                  ))}
                </div>
              </>
            ) : null}
            {assessment.questions.map((question, questionIndex) => {
              const response = responsesByQuestion.get(question.id);
              if (!matchesReviewFilter(response)) {
                return null;
              }
              const prevQuestion = assessment.questions[questionIndex - 1];
              const showSectionHeader =
                questionIndex === 0 ||
                prevQuestion.sectionTitle !== question.sectionTitle;
              const review = response?.review;
              const questionComments =
                commentsByQuestion.get(question.id) ?? [];
              const topLevelComments = questionComments.filter(
                (comment) => !comment.parentId,
              );
              const questionReplies: typeof repliesRecord = {};
              for (const comment of topLevelComments) {
                const commentReplies = repliesRecord[comment.id];
                if (commentReplies) {
                  questionReplies[comment.id] = commentReplies;
                }
              }
              return (
                <div key={question.id} className="contents">
                  {showSectionHeader ? (
                    <h3 className="text-muted-foreground mt-4 border-b pb-1 text-xs font-semibold tracking-wide uppercase first:mt-0">
                      {question.sectionTitle}
                    </h3>
                  ) : null}
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline" className="text-xs">
                      {question.sectionTitle}
                    </Badge>
                    <Badge variant="secondary" className="text-xs">
                      {commonTranslations.has(`questionTypes.${question.type}`)
                        ? commonTranslations(`questionTypes.${question.type}`)
                        : question.type}
                    </Badge>
                  </div>
                  <p className="mt-1 text-sm font-medium">{question.text}</p>
                  <p className="text-muted-foreground mt-1 text-sm">
                    {response?.isNotApplicable
                      ? translations("responses.notApplicable")
                      : formatResponseValue(response?.value)}
                  </p>
                  {(evidenceByQuestion.get(question.id) ?? []).map((item) => {
                    const isImage = /^image\//.test(item.mimeType);
                    const isPdf = item.mimeType === "application/pdf";
                    if (isImage) {
                      return (
                        <img
                          key={item.id}
                          src={`/api/files/${item.id}?inline=true`}
                          alt={
                            item.note ??
                            translations("responses.evidenceAlt", {
                              fileName: item.fileName,
                            })
                          }
                          loading="lazy"
                          width={400}
                          height={256}
                          className="mt-2 max-h-64 rounded-md border object-contain"
                        />
                      );
                    }
                    return (
                      <div key={item.id} className="mt-1 flex items-center">
                        <a
                          href={`/api/files/${item.id}?inline=true`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-primary-text text-xs hover:underline"
                        >
                          {isPdf
                            ? translations("responses.viewPdf", {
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
                  {canEditVendor &&
                  (evidenceByQuestion.get(question.id) ?? []).length > 0 ? (
                    <div className="flex flex-col gap-1.5">
                      <span className="text-muted-foreground text-xs">
                        {translations("responses.attachToVendor")}
                      </span>
                      {(evidenceByQuestion.get(question.id) ?? []).map(
                        (item) => (
                          <AttachEvidenceButton
                            key={item.id}
                            evidenceId={item.id}
                            fileName={item.fileName}
                          />
                        ),
                      )}
                    </div>
                  ) : null}
                  <ReviewPanel
                    assessmentId={assessment.id}
                    questionId={question.id}
                    responseId={response?.id ?? null}
                    review={
                      review
                        ? { decision: review.decision, note: review.note }
                        : null
                    }
                    topLevelComments={topLevelComments.map((comment) => ({
                      id: comment.id,
                      authorName: comment.authorName,
                      body: comment.body,
                      visibility: comment.visibility,
                      createdAt: comment.createdAt.toISOString(),
                    }))}
                    replies={questionReplies}
                    canReview={canReview}
                    isReviewable={isReviewable}
                  />
                </div>
              );
            })}
          </div>
        </SectionCard>
      ) : null}
    </div>
  );
}
