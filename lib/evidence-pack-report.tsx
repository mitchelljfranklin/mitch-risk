import { formatPercent, formatResponseValue } from "@/lib/utils";
import { computeVisibleQuestionIds } from "@/lib/portal";
import { AUTOMATED_FINDING_DESCRIPTION } from "@/lib/schemas/findings";
import { type PdfFontFamily } from "@/lib/pdf/fonts";
import { type PdfTranslate, translateOrRaw } from "@/lib/pdf-i18n";
import { PDF_COLORS } from "@/lib/pdf/theme";
import {
  ReportBreakdownRow,
  ReportDetails,
  ReportDocument,
  ReportFooter,
  ReportHeader,
  ReportNotes,
  ReportPage,
  ReportSection,
  ReportStatGrid,
  ReportTable,
  ensurePdfFontsRegistered,
  percentOf,
  scoreColor,
  translateStatus,
  translateTier,
  renderPdfToBuffer,
  PdfText as Text,
  PdfView as View,
} from "@/lib/pdf/report-kit";
import { createPdfRuntime, summarizeGeneratedDate } from "@/lib/pdf/runtime";

type EvidencePackQuestion = {
  id: string;
  sectionTitle: string;
  text: string;
  riskWeight: string;
  answer: string;
  isNa: boolean;
  isCompliant: boolean | null;
  reviewDecision: string | null;
  reviewNote: string | null;
  evidenceFiles: string[];
};

type EvidencePackFinding = {
  id: string;
  title: string;
  description: string;
  severity: string;
  status: string;
  controlCodes: string[];
  resolutionNote: string | null;
  resolvedByName: string | null;
  resolvedAt: Date | null;
};

type EvidencePackEvidence = {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  note: string | null;
  createdAt: Date;
  questionText: string | null;
};

type EvidencePackComment = {
  id: string;
  authorName: string;
  authorType: string;
  visibility: string;
  body: string;
  createdAt: Date;
  questionText: string | null;
  parentId: string | null;
  depth: number;
};

type EvidencePackData = {
  organizationName: string;
  generatedLabel: string;
  generatedDate: Date;
  assessmentTitle: string;
  vendorName: string;
  vendorContact: string;
  vendorTier: string | null;
  templateName: string | null;
  templateVersion: number | null;
  reviewerName: string | null;
  status: string;
  score: number | null;
  dueDate: Date | null;
  submittedAt: Date | null;
  completedAt: Date | null;
  responseSummary: {
    total: number;
    approved: number;
    clarification: number;
    pending: number;
    notApplicable: number;
  };
  questions: EvidencePackQuestion[];
  findings: EvidencePackFinding[];
  evidence: EvidencePackEvidence[];
  comments: EvidencePackComment[];
  thresholds: { green: number; amber: number };
};

function severityColor(severity: string): string {
  if (severity === "CRITICAL") return PDF_COLORS.ragRedText;
  if (severity === "HIGH") return PDF_COLORS.ragAmberText;
  if (severity === "MEDIUM") return PDF_COLORS.ragBlueText;
  return PDF_COLORS.ragGreenText;
}

function findingStatusKey(status: string): string {
  if (status === "OPEN") return "findingsReport.statusOpen";
  if (status === "REMEDIATED") return "findingsReport.statusRemediated";
  return "findingsReport.statusRiskAccepted";
}

function findingStatusColor(status: string): string {
  if (status === "OPEN") return PDF_COLORS.muted;
  if (status === "REMEDIATED") return PDF_COLORS.successText;
  return PDF_COLORS.muted;
}

function reviewDecisionLabel(
  decision: string | null,
  translations: PdfTranslate,
): string {
  if (!decision) return translations("evidencePack.noReview");
  if (decision === "APPROVED") return translations("evidencePack.approved");
  if (decision === "CLARIFICATION_REQUESTED") {
    return translations("evidencePack.clarificationRequested");
  }
  return decision;
}

function complianceLabel(
  question: EvidencePackQuestion,
  translations: PdfTranslate,
): string {
  if (question.isNa) return translations("common.na");
  if (question.isCompliant === true) return translations("common.yes");
  if (question.isCompliant === false) return translations("common.no");
  return translations("common.none");
}

function complianceColor(question: EvidencePackQuestion): string {
  if (question.isNa) return PDF_COLORS.muted;
  if (question.isCompliant === true) return PDF_COLORS.ragGreenText;
  if (question.isCompliant === false) return PDF_COLORS.ragRedText;
  return PDF_COLORS.muted;
}

function formatFileSize(sizeBytes: number, translations: PdfTranslate): string {
  if (sizeBytes < 1024) {
    return translations("evidencePack.fileSizeB", { size: sizeBytes });
  }
  if (sizeBytes < 1024 * 1024) {
    return translations("evidencePack.fileSizeKb", {
      size: (sizeBytes / 1024).toFixed(1),
    });
  }
  return translations("evidencePack.fileSizeMb", {
    size: (sizeBytes / (1024 * 1024)).toFixed(1),
  });
}

function EvidencePackDocument({
  data,
  translations,
  fontFamily,
  direction,
  formatDate,
}: {
  data: EvidencePackData;
  translations: PdfTranslate;
  fontFamily: PdfFontFamily;
  direction: "ltr" | "rtl";
  formatDate: (value: Date) => string;
}) {
  const none = translations("common.none");
  const openFindings = data.findings.filter(
    (finding) => finding.status === "OPEN",
  ).length;
  const totalResponses = data.responseSummary.total;
  const reviewRows = [
    {
      key: "approved",
      label: translations("evidencePack.approved"),
      count: data.responseSummary.approved,
      color: PDF_COLORS.success,
    },
    {
      key: "clarification",
      label: translations("evidencePack.clarificationRequested"),
      count: data.responseSummary.clarification,
      color: PDF_COLORS.info,
    },
    {
      key: "pending",
      label: translations("evidencePack.pending"),
      count: data.responseSummary.pending,
      color: PDF_COLORS.warning,
    },
    {
      key: "na",
      label: translations("evidencePack.notApplicable"),
      count: data.responseSummary.notApplicable,
      color: PDF_COLORS.muted,
    },
  ];

  return (
    <ReportDocument
      title={translations("evidencePack.title")}
      organizationName={data.organizationName}
    >
      <ReportPage fontFamily={fontFamily} direction={direction}>
        <ReportHeader
          organizationName={data.organizationName}
          title={translations("evidencePack.title")}
          generatedLabel={data.generatedLabel}
        />
        <View style={{ marginBottom: 14, textAlign: "center" }}>
          <Text
            style={{
              fontSize: 18,
              fontWeight: "bold",
              color: PDF_COLORS.foreground,
              textAlign: "center",
            }}
          >
            {data.assessmentTitle}
          </Text>
          <Text
            style={{
              fontSize: 10,
              color: PDF_COLORS.muted,
              textAlign: "center",
              marginTop: 3,
            }}
          >
            {data.vendorName}
            {data.vendorTier
              ? ` · ${translateTier(translations, data.vendorTier)}`
              : ""}
          </Text>
        </View>

        <ReportStatGrid
          stats={[
            {
              label: translations("assessment.score"),
              value:
                data.score !== null
                  ? formatPercent(data.score)
                  : translations("common.notScored"),
              color: scoreColor(data.score, data.thresholds),
            },
            {
              label: translations("framework.status"),
              value: translateStatus(translations, data.status),
            },
            {
              label: translations("evidencePack.openFindings"),
              value: openFindings,
              color:
                openFindings > 0
                  ? PDF_COLORS.destructiveText
                  : PDF_COLORS.foreground,
            },
            {
              label: translations("evidencePack.evidenceFiles"),
              value: data.evidence.length,
            },
          ]}
        />

        <ReportSection title={translations("evidencePack.assessmentDetails")}>
          <ReportDetails
            items={[
              {
                key: "vendor",
                label: translations("portfolio.vendor"),
                value: data.vendorName,
              },
              {
                key: "vendorContact",
                label: translations("vendorReport.contactEmail"),
                value: data.vendorContact || none,
              },
              {
                key: "template",
                label: translations("evidencePack.template"),
                value: data.templateName
                  ? `${data.templateName} v${data.templateVersion ?? 1}`
                  : none,
              },
              {
                key: "reviewer",
                label: translations("evidencePack.reviewer"),
                value: data.reviewerName ?? none,
              },
              {
                key: "due",
                label: translations("portfolio.dueDate"),
                value: data.dueDate
                  ? formatDate(data.dueDate)
                  : translations("common.none"),
              },
              {
                key: "submitted",
                label: translations("evidencePack.submittedDate"),
                value: data.submittedAt
                  ? formatDate(data.submittedAt)
                  : translations("common.none"),
              },
              {
                key: "completed",
                label: translations("evidencePack.completedDate"),
                value: data.completedAt
                  ? formatDate(data.completedAt)
                  : translations("common.none"),
              },
            ]}
          />
        </ReportSection>

        <ReportSection title={translations("evidencePack.responseSummary")}>
          {totalResponses === 0 ? (
            <Text style={{ fontSize: 9, color: PDF_COLORS.muted }}>
              {translations("evidencePack.noResponses")}
            </Text>
          ) : (
            reviewRows.map((row) => (
              <ReportBreakdownRow
                key={row.key}
                label={row.label}
                value={translations("portfolio.countPercent", {
                  count: row.count,
                  percent: percentOf(row.count, totalResponses),
                })}
                ratio={totalResponses > 0 ? row.count / totalResponses : 0}
                color={row.color}
              />
            ))
          )}
        </ReportSection>

        <ReportSection title={translations("evidencePack.responseDetails")}>
          <ReportTable
            columns={[
              {
                key: "question",
                header: translations("evidencePack.question"),
                width: "34%",
                render: (question: EvidencePackQuestion) => (
                  <View>
                    <Text
                      style={{
                        fontSize: 7.5,
                        color: PDF_COLORS.muted,
                        marginBottom: 1,
                      }}
                    >
                      {question.sectionTitle}
                    </Text>
                    <Text style={{ fontSize: 8.5 }}>{question.text}</Text>
                  </View>
                ),
              },
              {
                key: "answer",
                header: translations("assessment.answer"),
                width: "19%",
                render: (question: EvidencePackQuestion) => (
                  <Text style={{ fontSize: 8.5 }}>{question.answer}</Text>
                ),
              },
              {
                key: "compliance",
                header: translations("assessment.compliant"),
                width: "12%",
                render: (question: EvidencePackQuestion) => (
                  <View>
                    <Text
                      style={{
                        fontSize: 8.5,
                        color: complianceColor(question),
                      }}
                    >
                      {complianceLabel(question, translations)}
                    </Text>
                    <Text
                      style={{
                        fontSize: 7.5,
                        color: PDF_COLORS.muted,
                        marginTop: 1,
                      }}
                    >
                      {translateOrRaw(
                        translations,
                        `tiers.${question.riskWeight}`,
                        question.riskWeight,
                      )}
                    </Text>
                  </View>
                ),
              },
              {
                key: "review",
                header: translations("evidencePack.review"),
                width: "20%",
                render: (question: EvidencePackQuestion) => (
                  <View>
                    <Text style={{ fontSize: 8.5 }}>
                      {reviewDecisionLabel(
                        question.reviewDecision,
                        translations,
                      )}
                    </Text>
                    {question.reviewNote ? (
                      <Text
                        style={{
                          fontSize: 7.5,
                          color: PDF_COLORS.muted,
                          marginTop: 1,
                        }}
                      >
                        {question.reviewNote}
                      </Text>
                    ) : null}
                  </View>
                ),
              },
              {
                key: "evidence",
                header: translations("evidencePack.evidence"),
                width: "15%",
                render: (question: EvidencePackQuestion) => (
                  <Text style={{ fontSize: 7.5, color: PDF_COLORS.subtle }}>
                    {question.evidenceFiles.length > 0
                      ? question.evidenceFiles.join("\n")
                      : none}
                  </Text>
                ),
              },
            ]}
            rows={data.questions}
            getRowKey={(question) => question.id}
            emptyText={translations("evidencePack.noResponses")}
          />
        </ReportSection>

        <ReportFooter
          organizationName={data.organizationName}
          translations={translations}
        />
      </ReportPage>

      <ReportPage fontFamily={fontFamily} direction={direction}>
        <ReportHeader
          organizationName={data.organizationName}
          title={translations("evidencePack.title")}
          generatedLabel={data.generatedLabel}
        />
        <ReportSection title={translations("evidencePack.findings")}>
          <ReportTable
            columns={[
              {
                key: "finding",
                header: translations("vendorReport.finding"),
                width: "42%",
                render: (finding: EvidencePackFinding) => (
                  <View>
                    <Text style={{ fontSize: 8.5 }}>{finding.title}</Text>
                    <Text
                      style={{
                        fontSize: 7.5,
                        color: PDF_COLORS.muted,
                        marginTop: 1,
                      }}
                    >
                      {finding.description === AUTOMATED_FINDING_DESCRIPTION
                        ? translations("common.automatedFindingDescription")
                        : finding.description}
                    </Text>
                    {finding.resolutionNote ? (
                      <Text
                        style={{
                          fontSize: 7.5,
                          color: PDF_COLORS.subtle,
                          marginTop: 1,
                        }}
                      >
                        {translations("evidencePack.resolution")}:{" "}
                        {finding.resolutionNote}
                      </Text>
                    ) : null}
                  </View>
                ),
              },
              {
                key: "severity",
                header: translations("vendorReport.severity"),
                width: "11%",
                render: (finding: EvidencePackFinding) => (
                  <Text
                    style={{
                      fontSize: 8.5,
                      color: severityColor(finding.severity),
                    }}
                  >
                    {translateOrRaw(
                      translations,
                      `tiers.${finding.severity}`,
                      finding.severity,
                    )}
                  </Text>
                ),
              },
              {
                key: "status",
                header: translations("framework.status"),
                width: "16%",
                render: (finding: EvidencePackFinding) => (
                  <Text
                    style={{
                      fontSize: 8.5,
                      color: findingStatusColor(finding.status),
                    }}
                  >
                    {translations(findingStatusKey(finding.status))}
                  </Text>
                ),
              },
              {
                key: "controls",
                header: translations("evidencePack.controls"),
                width: "15%",
                render: (finding: EvidencePackFinding) => (
                  <Text style={{ fontSize: 8 }}>
                    {finding.controlCodes.length > 0
                      ? finding.controlCodes.join(", ")
                      : none}
                  </Text>
                ),
              },
              {
                key: "resolved",
                header: translations("evidencePack.resolved"),
                width: "16%",
                render: (finding: EvidencePackFinding) => (
                  <Text style={{ fontSize: 8.5 }}>
                    {[
                      finding.resolvedAt
                        ? formatDate(finding.resolvedAt)
                        : null,
                      finding.resolvedByName,
                    ]
                      .filter(Boolean)
                      .join(" · ") || none}
                  </Text>
                ),
              },
            ]}
            rows={data.findings}
            getRowKey={(finding) => finding.id}
            emptyText={translations("vendorReport.noFindings")}
          />
        </ReportSection>

        <ReportSection title={translations("evidencePack.evidenceFiles")}>
          <ReportTable
            columns={[
              {
                key: "file",
                header: translations("evidencePack.file"),
                width: "30%",
                render: (item: EvidencePackEvidence) => (
                  <Text style={{ fontSize: 8.5 }}>{item.fileName}</Text>
                ),
              },
              {
                key: "question",
                header: translations("evidencePack.question"),
                width: "30%",
                render: (item: EvidencePackEvidence) => (
                  <Text style={{ fontSize: 8 }}>
                    {item.questionText ?? none}
                  </Text>
                ),
              },
              {
                key: "size",
                header: translations("evidencePack.size"),
                width: "11%",
                render: (item: EvidencePackEvidence) => (
                  <Text style={{ fontSize: 8.5 }}>
                    {formatFileSize(item.sizeBytes, translations)}
                  </Text>
                ),
              },
              {
                key: "uploaded",
                header: translations("evidencePack.uploaded"),
                width: "17%",
                render: (item: EvidencePackEvidence) => (
                  <Text style={{ fontSize: 8.5 }}>
                    {formatDate(item.createdAt)}
                  </Text>
                ),
              },
              {
                key: "note",
                header: translations("evidencePack.note"),
                width: "12%",
                render: (item: EvidencePackEvidence) => (
                  <Text style={{ fontSize: 8 }}>{item.note ?? none}</Text>
                ),
              },
            ]}
            rows={data.evidence}
            getRowKey={(item) => item.id}
            emptyText={translations("evidencePack.noEvidence")}
          />
        </ReportSection>

        <ReportSection title={translations("evidencePack.commentsTitle")}>
          <ReportTable
            columns={[
              {
                key: "question",
                header: translations("evidencePack.question"),
                width: "24%",
                render: (comment: EvidencePackComment) => (
                  <Text style={{ fontSize: 7.5 }}>
                    {comment.questionText ?? none}
                  </Text>
                ),
              },
              {
                key: "author",
                header: translations("evidencePack.author"),
                width: "18%",
                render: (comment: EvidencePackComment) => (
                  <Text style={{ fontSize: 8 }}>
                    {comment.authorName} (
                    {comment.authorType === "VENDOR"
                      ? translations("evidencePack.vendorActor")
                      : translations("evidencePack.internalActor")}
                    )
                  </Text>
                ),
              },
              {
                key: "visibility",
                header: translations("evidencePack.visibility"),
                width: "10%",
                render: (comment: EvidencePackComment) => (
                  <Text style={{ fontSize: 7.5 }}>
                    {comment.visibility === "VENDOR"
                      ? translations("evidencePack.vendorActor")
                      : translations("evidencePack.internalActor")}
                  </Text>
                ),
              },
              {
                key: "date",
                header: translations("portfolio.date"),
                width: "15%",
                render: (comment: EvidencePackComment) => (
                  <Text style={{ fontSize: 7.5 }}>
                    {formatDate(comment.createdAt)}
                  </Text>
                ),
              },
              {
                key: "body",
                header: translations("evidencePack.comment"),
                width: "33%",
                render: (comment: EvidencePackComment) => (
                  <Text style={{ fontSize: 7.5 }}>
                    {`${"  ".repeat(comment.depth)}${comment.body}`}
                  </Text>
                ),
              },
            ]}
            rows={data.comments}
            getRowKey={(comment) => comment.id}
            emptyText={translations("evidencePack.noComments")}
          />
        </ReportSection>

        <ReportNotes
          translations={translations}
          notes={[
            {
              key: "evidence",
              text: translations("evidencePack.evidenceNote", {
                orgName: data.organizationName,
              }),
            },
            {
              key: "snapshot",
              text: translations("portfolio.noteSnapshot", {
                orgName: data.organizationName,
                date: formatDate(data.generatedDate),
              }),
            },
          ]}
        />
        <ReportFooter
          organizationName={data.organizationName}
          translations={translations}
        />
      </ReportPage>
    </ReportDocument>
  );
}

export async function generateEvidencePackPdf(
  assessmentId: string,
): Promise<Buffer | null> {
  const runtime = await createPdfRuntime();
  const { getAssessment } = await import("@/lib/db/assessments");
  const { getOrganizationSettings, getScoringSettings } =
    await import("@/lib/settings");

  const [assessment, organization, scoring] = await Promise.all([
    getAssessment(assessmentId),
    getOrganizationSettings(),
    getScoringSettings(),
  ]);
  if (
    !assessment ||
    !["SUBMITTED", "UNDER_REVIEW", "COMPLETED"].includes(assessment.status)
  ) {
    return null;
  }

  const visibleQuestionIds = computeVisibleQuestionIds(
    assessment.questions,
    assessment.responses,
  );
  const visibleQuestions = assessment.questions.filter((question) =>
    visibleQuestionIds.has(question.id),
  );
  const visibleResponses = assessment.responses.filter((response) =>
    visibleQuestionIds.has(response.assessmentQuestionId),
  );
  const visibleEvidence = assessment.evidence.filter(
    (item) =>
      !item.assessmentQuestionId ||
      visibleQuestionIds.has(item.assessmentQuestionId),
  );
  const responsesByQuestion = new Map(
    visibleResponses.map((response) => [
      response.assessmentQuestionId,
      response,
    ]),
  );
  const evidenceByQuestion = new Map<string, typeof assessment.evidence>();
  for (const item of visibleEvidence) {
    if (!item.assessmentQuestionId) continue;
    const list = evidenceByQuestion.get(item.assessmentQuestionId) ?? [];
    list.push(item);
    evidenceByQuestion.set(item.assessmentQuestionId, list);
  }
  const questionTextById = new Map(
    visibleQuestions.map((question) => [question.id, question.text]),
  );

  const answerableResponses = visibleResponses.filter(
    (response) => !response.isNotApplicable,
  );
  const responseSummary = {
    total: visibleResponses.length,
    approved: answerableResponses.filter(
      (response) => response.review?.decision === "APPROVED",
    ).length,
    clarification: answerableResponses.filter(
      (response) => response.review?.decision === "CLARIFICATION_REQUESTED",
    ).length,
    pending: answerableResponses.filter((response) => !response.review).length,
    notApplicable: visibleResponses.filter(
      (response) => response.isNotApplicable,
    ).length,
  };

  const questions: EvidencePackQuestion[] = visibleQuestions.map((question) => {
    const response = responsesByQuestion.get(question.id);
    const files = evidenceByQuestion.get(question.id) ?? [];
    const answer = response
      ? response.isNotApplicable
        ? runtime.translations("common.na")
        : formatResponseValue(response.value)
      : runtime.translations("common.none");
    return {
      id: question.id,
      sectionTitle: question.sectionTitle,
      text: question.text,
      riskWeight: question.riskWeight,
      answer,
      isNa: response?.isNotApplicable ?? false,
      isCompliant: response?.isCompliant ?? null,
      reviewDecision: response?.review?.decision ?? null,
      reviewNote: response?.review?.note ?? null,
      evidenceFiles: files.map((file) => file.fileName),
    };
  });

  const commentRows = assessment.comments
    .filter(
      (entry) =>
        !entry.assessmentQuestionId ||
        visibleQuestionIds.has(entry.assessmentQuestionId),
    )
    .map((entry) => ({
      id: entry.id,
      authorName: entry.authorName,
      authorType: entry.authorType,
      visibility: entry.visibility,
      body: entry.body,
      createdAt: entry.createdAt,
      questionText: entry.assessmentQuestionId
        ? (questionTextById.get(entry.assessmentQuestionId) ?? null)
        : null,
      parentId: entry.parentId,
    }));
  const commentsByParent = new Map<string | null, typeof commentRows>();
  for (const row of commentRows) {
    const siblings = commentsByParent.get(row.parentId) ?? [];
    siblings.push(row);
    commentsByParent.set(row.parentId, siblings);
  }
  const orderedComments: EvidencePackComment[] = [];
  const visitedCommentIds = new Set<string>();
  function appendCommentThread(parentId: string | null, depth: number): void {
    for (const row of commentsByParent.get(parentId) ?? []) {
      if (visitedCommentIds.has(row.id)) continue;
      visitedCommentIds.add(row.id);
      orderedComments.push({ ...row, depth });
      appendCommentThread(row.id, depth + 1);
    }
  }
  appendCommentThread(null, 0);
  for (const row of commentRows) {
    if (visitedCommentIds.has(row.id)) continue;
    visitedCommentIds.add(row.id);
    orderedComments.push({ ...row, depth: 0 });
    appendCommentThread(row.id, 1);
  }

  const generatedDate = new Date();
  const data: EvidencePackData = {
    organizationName: organization.name,
    generatedLabel: summarizeGeneratedDate(runtime, generatedDate),
    generatedDate,
    assessmentTitle: assessment.title,
    vendorName: assessment.vendor.name,
    vendorContact: assessment.vendor.contactEmail,
    vendorTier: assessment.vendor.tier,
    templateName: assessment.template?.name ?? null,
    templateVersion: assessment.template?.version ?? null,
    reviewerName: assessment.reviewer?.name ?? null,
    status: assessment.status,
    score: assessment.score,
    dueDate: assessment.dueDate,
    submittedAt: assessment.submittedAt,
    completedAt: assessment.completedAt,
    responseSummary,
    questions,
    findings: assessment.findings.map((finding) => ({
      id: finding.id,
      title: finding.title,
      description:
        finding.description === AUTOMATED_FINDING_DESCRIPTION
          ? runtime.translations("common.automatedFindingDescription")
          : finding.description,
      severity: finding.severity,
      status: finding.status,
      controlCodes: finding.controlCodes,
      resolutionNote: finding.resolutionNote,
      resolvedByName: finding.resolvedBy?.name ?? null,
      resolvedAt: finding.resolvedAt,
    })),
    evidence: visibleEvidence.map((item) => ({
      id: item.id,
      fileName: item.fileName,
      mimeType: item.mimeType,
      sizeBytes: item.sizeBytes,
      note: item.note,
      createdAt: item.createdAt,
      questionText: item.assessmentQuestionId
        ? (questionTextById.get(item.assessmentQuestionId) ?? null)
        : null,
    })),
    comments: orderedComments,
    thresholds: {
      green: scoring.ragThresholds.green,
      amber: scoring.ragThresholds.amber,
    },
  };

  ensurePdfFontsRegistered();
  return renderPdfToBuffer(
    <EvidencePackDocument
      data={data}
      translations={runtime.translations}
      fontFamily={runtime.fontFamily}
      direction={runtime.direction}
      formatDate={(value) => runtime.formatDate(value)}
    />,
    runtime.direction,
  );
}
