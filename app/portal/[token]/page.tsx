import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { CircleCheck } from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";
import { getAssessmentByToken, isTokenExpired } from "@/lib/db/assessments";
import { getClientIp } from "@/lib/client-ip";
import {
  isPortalGateSatisfied,
  portalAuthCookieName,
} from "@/lib/portal-access";
import { rateLimit } from "@/lib/rate-limit";
import { computeVisibleQuestionIds, isNoteVisibleToVendor } from "@/lib/portal";
import { REVIEW_STATUS_STYLES } from "@/lib/schemas/assessment";
import { formatResponseValue } from "@/lib/utils";
import {
  getAppearanceSettings,
  getAssessmentSettings,
  getFileSettings,
} from "@/lib/settings";
import { Badge } from "@/components/ui/badge";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { SectionCard } from "@/components/section-card";
import { ThemeToggle } from "@/components/theme-toggle";

import { PortalQuestionnaire } from "./portal-questionnaire";
import { PasswordGate } from "./password-gate";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const translations = await getTranslations("Portal");
  return { title: translations("metaTitle") };
}

type PortalPageProps = {
  params: Promise<{ token: string }>;
};

function normalizeAnswerValue(
  value: unknown,
): string | number | boolean | string[] | null {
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

function PortalShell({
  children,
  logoUrl,
  noscriptText,
  logoAlt,
}: {
  children: React.ReactNode;
  logoUrl: string | null;
  noscriptText: string;
  logoAlt: string;
}) {
  return (
    <main
      id="main-content"
      className="mx-auto flex min-h-svh w-full max-w-2xl flex-col gap-6 p-4 sm:p-6"
    >
      <div className="flex items-center justify-end gap-2">
        <LocaleSwitcher />
        <ThemeToggle />
      </div>
      <noscript>
        <p className="border-warning/50 bg-warning/10 rounded-md border p-3 text-sm">
          {noscriptText}
        </p>
      </noscript>
      {logoUrl ? (
        <div className="flex justify-center">
          <img
            src={logoUrl}
            alt={logoAlt}
            width={80}
            height={40}
            loading="lazy"
            className="max-h-10 w-auto max-w-48 object-contain"
          />
        </div>
      ) : null}
      {children}
    </main>
  );
}

function PortalMessage({
  title,
  body,
  logoUrl,
  noscriptText,
  logoAlt,
}: {
  title: string;
  body: string;
  logoUrl: string | null;
  noscriptText: string;
  logoAlt: string;
}) {
  return (
    <PortalShell
      logoUrl={logoUrl}
      noscriptText={noscriptText}
      logoAlt={logoAlt}
    >
      <SectionCard className="mt-16 text-center">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="text-muted-foreground mt-2 text-sm">{body}</p>
      </SectionCard>
    </PortalShell>
  );
}

export default async function PortalPage({ params }: PortalPageProps) {
  const { token } = await params;
  const translations = await getTranslations("Portal");
  const dateFormatter = await getFormatter();

  const requestHeaders = await headers();
  const clientIp = getClientIp(requestHeaders);
  const [appearance, assessmentSettings] = await Promise.all([
    getAppearanceSettings(),
    getAssessmentSettings(),
  ]);
  const withinRateLimit = rateLimit(
    "portal-page",
    clientIp,
    assessmentSettings.portalPageLoadsPerMin,
  );

  const logoUrl = appearance.logoKey
    ? `/api/brand/logo?v=${appearance.logoKey}`
    : null;

  if (!withinRateLimit) {
    return (
      <PortalMessage
        title={translations("linkNotFound")}
        body={translations("linkInvalid")}
        logoUrl={logoUrl}
        noscriptText={translations("noscript")}
        logoAlt={translations("logoAlt")}
      />
    );
  }

  const [assessment, fileSettings] = await Promise.all([
    getAssessmentByToken(token),
    getFileSettings(),
  ]);

  if (!assessment) {
    return (
      <PortalMessage
        title={translations("linkNotFound")}
        body={translations("linkInvalid")}
        logoUrl={logoUrl}
        noscriptText={translations("noscript")}
        logoAlt={translations("logoAlt")}
      />
    );
  }

  const isExpired = isTokenExpired(assessment.tokenExpiresAt);
  if (isExpired) {
    return (
      <PortalMessage
        title={translations("linkExpiredTitle")}
        body={translations("linkExpiredBody")}
        logoUrl={logoUrl}
        noscriptText={translations("noscript")}
        logoAlt={translations("logoAlt")}
      />
    );
  }

  if (assessment.portalPasswordHash) {
    const cookieStore = await cookies();
    const portalAuthCookie = cookieStore.get(portalAuthCookieName(token));
    if (
      !isPortalGateSatisfied(
        token,
        assessment.portalPasswordHash,
        portalAuthCookie?.value,
      )
    ) {
      return (
        <PortalShell
          logoUrl={logoUrl}
          noscriptText={translations("noscript")}
          logoAlt={translations("logoAlt")}
        >
          <PasswordGate token={token} />
        </PortalShell>
      );
    }
  }

  if (
    assessment.status === "SUBMITTED" ||
    assessment.status === "UNDER_REVIEW" ||
    assessment.status === "COMPLETED"
  ) {
    const responseMap = new Map(
      assessment.responses.map((response) => [
        response.assessmentQuestionId,
        response,
      ]),
    );
    const visibleQuestionIds = computeVisibleQuestionIds(
      assessment.questions,
      assessment.responses,
    );
    const submittedSections = new Map<
      string,
      (typeof assessment.questions)[number][]
    >();
    for (const question of assessment.questions) {
      if (!visibleQuestionIds.has(question.id)) continue;
      const sectionQuestions =
        submittedSections.get(question.sectionTitle) ?? [];
      sectionQuestions.push(question);
      submittedSections.set(question.sectionTitle, sectionQuestions);
    }
    const submittedEvidence = new Map<string, typeof assessment.evidence>();
    for (const item of assessment.evidence) {
      if (!item.assessmentQuestionId) continue;
      const evidenceForQuestion =
        submittedEvidence.get(item.assessmentQuestionId) ?? [];
      evidenceForQuestion.push(item);
      submittedEvidence.set(item.assessmentQuestionId, evidenceForQuestion);
    }

    return (
      <PortalShell
        logoUrl={logoUrl}
        noscriptText={translations("noscript")}
        logoAlt={translations("logoAlt")}
      >
        <div className="flex flex-col gap-6">
          <header>
            <h1
              dir="auto"
              className="text-2xl font-semibold tracking-tight break-words"
            >
              {translations("submittedTitle", { title: assessment.title })}
            </h1>
            <p
              dir="auto"
              className="text-muted-foreground font-subtext text-sm break-words"
            >
              {assessment.vendor.name}
            </p>
          </header>
          <div className="border-success/30 bg-success/10 flex items-start gap-3 rounded-xl border px-4 py-3">
            <CircleCheck
              aria-hidden="true"
              className="text-success-text mt-0.5 size-4 shrink-0"
            />
            <div>
              <p className="text-success-text text-sm font-medium">
                {translations("submittedBanner")}
              </p>
              <p className="text-muted-foreground mt-1 text-xs">
                {translations("submittedBody")}
              </p>
            </div>
          </div>
          {[...submittedSections.entries()].map(
            ([sectionTitle, sectionQuestions]) => (
              <SectionCard
                key={sectionTitle}
                title={<span dir="auto">{sectionTitle}</span>}
              >
                <div className="divide-border/60 flex flex-col divide-y">
                  {sectionQuestions.map((question) => {
                    const response = responseMap.get(question.id);
                    const review = response?.review;
                    const questionComments = assessment.comments.filter(
                      (comment) =>
                        comment.assessmentQuestionId === question.id &&
                        (comment.visibility === "VENDOR" ||
                          comment.authorType === "VENDOR"),
                    );
                    let answerText = translations("notAnsweredShort");
                    if (response) {
                      if (response.isNotApplicable) {
                        answerText = translations("notApplicableShort");
                      } else {
                        answerText = formatResponseValue(response.value);
                      }
                    }
                    return (
                      <div
                        key={question.id}
                        className="flex flex-col gap-2 py-4 first:pt-0 last:pb-0"
                      >
                        <p
                          dir="auto"
                          className="text-sm font-medium break-words"
                        >
                          {question.text}
                        </p>
                        <p
                          dir="auto"
                          className="text-muted-foreground text-sm break-words"
                        >
                          {answerText}
                        </p>
                        {(submittedEvidence.get(question.id) ?? []).length >
                        0 ? (
                          <div className="flex flex-col gap-1.5">
                            {(submittedEvidence.get(question.id) ?? []).map(
                              (item) => {
                                const isImage = /^image\//.test(item.mimeType);
                                return (
                                  <div
                                    key={item.id}
                                    className="flex flex-col gap-1"
                                  >
                                    {isImage ? (
                                      <img
                                        src={`/api/portal/${encodeURIComponent(token)}/files/${item.id}?inline=true`}
                                        alt={
                                          item.note ??
                                          translations("submittedEvidenceAlt", {
                                            fileName: item.fileName,
                                          })
                                        }
                                        loading="lazy"
                                        width={400}
                                        height={256}
                                        className="max-h-64 max-w-full rounded-md border object-contain"
                                      />
                                    ) : (
                                      <a
                                        href={`/api/portal/${encodeURIComponent(token)}/files/${item.id}?inline=true`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        dir="auto"
                                        className="text-primary-text rounded-sm text-xs break-all underline-offset-4 hover:underline"
                                      >
                                        {item.fileName}
                                      </a>
                                    )}
                                  </div>
                                );
                              },
                            )}
                          </div>
                        ) : null}
                        {review ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge
                              variant="secondary"
                              className={
                                REVIEW_STATUS_STYLES[review.decision] ??
                                "bg-muted text-muted-foreground"
                              }
                            >
                              {translations.has(`decisions.${review.decision}`)
                                ? translations(`decisions.${review.decision}`)
                                : review.decision}
                            </Badge>
                            {review.note &&
                            isNoteVisibleToVendor(review.decision) ? (
                              <span
                                dir="auto"
                                className="text-muted-foreground text-xs break-words"
                              >
                                {review.note}
                              </span>
                            ) : null}
                          </div>
                        ) : null}
                        {questionComments.length > 0 ? (
                          <div className="border-border/60 mt-2 flex flex-col gap-1.5 border-t pt-3">
                            {questionComments.map((comment) => (
                              <div
                                key={comment.id}
                                className="text-muted-foreground text-xs"
                              >
                                <span dir="auto" className="font-medium">
                                  {comment.authorName}
                                </span>{" "}
                                ·{" "}
                                {dateFormatter.dateTime(comment.createdAt, {
                                  day: "2-digit",
                                  month: "short",
                                  year: "numeric",
                                })}
                                <p
                                  dir="auto"
                                  className="mt-0.5 text-sm break-words"
                                >
                                  {comment.body}
                                </p>
                              </div>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </SectionCard>
            ),
          )}
        </div>
      </PortalShell>
    );
  }

  if (assessment.status !== "SENT" && assessment.status !== "IN_PROGRESS") {
    return (
      <PortalMessage
        title={translations("notAvailableTitle")}
        body={translations("notAvailableBody")}
        logoUrl={logoUrl}
        noscriptText={translations("noscript")}
        logoAlt={translations("logoAlt")}
      />
    );
  }

  const questions = assessment.questions.map((question) => ({
    id: question.id,
    sectionTitle: question.sectionTitle,
    text: question.text,
    helpText: question.helpText,
    type: question.type as string,
    required: question.required,
    options: Array.isArray(question.options)
      ? question.options.map(String)
      : [],
    conditionalLogic: question.conditionalLogic ?? null,
  }));

  const initialAnswers = assessment.responses.map((response) => ({
    assessmentQuestionId: response.assessmentQuestionId,
    value: normalizeAnswerValue(response.value),
    isNotApplicable: response.isNotApplicable,
  }));

  const reviewByQuestionId: Record<
    string,
    { decision: string; note: string | null }
  > = {};
  for (const response of assessment.responses) {
    if (response.review) {
      const decision = response.review.decision;
      reviewByQuestionId[response.assessmentQuestionId] = {
        decision,
        // Internal reviewer notes stay private; only clarification requests
        // are meant to be read by the vendor.
        note: isNoteVisibleToVendor(decision) ? response.review.note : null,
      };
    }
  }

  return (
    <PortalShell
      logoUrl={logoUrl}
      noscriptText={translations("noscript")}
      logoAlt={translations("logoAlt")}
    >
      {assessment.status === "IN_PROGRESS" ? (
        <div className="border-warning/50 bg-warning/10 rounded-md border px-4 py-3">
          <p className="text-sm font-medium">
            {translations("additionalInfoTitle")}
          </p>
          <p className="text-muted-foreground mt-1 text-xs">
            {translations("additionalInfoBody")}
          </p>
        </div>
      ) : null}
      <PortalQuestionnaire
        token={token}
        title={assessment.title}
        vendorName={assessment.vendor.name}
        tokenExpiresAt={assessment.tokenExpiresAt?.toISOString() ?? null}
        initialSaveRevision={assessment.saveRevision}
        questions={questions}
        initialAnswers={initialAnswers}
        initialEvidence={assessment.evidence}
        reviewByQuestionId={reviewByQuestionId}
        initialComments={assessment.comments.filter(
          (comment) =>
            comment.visibility === "VENDOR" || comment.authorType === "VENDOR",
        )}
        maxUploadMb={fileSettings.maxUploadMb}
        allowedExtensions={fileSettings.allowedExtensions}
      />
    </PortalShell>
  );
}
