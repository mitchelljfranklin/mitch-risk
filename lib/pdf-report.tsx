import { formatPercent, formatResponseValue } from "@/lib/utils";
import { computeVisibleQuestionIds } from "@/lib/portal";
import { getCustomerResponsibilityCompliance } from "@/lib/db/customer-responsibility";
import { AUTOMATED_FINDING_DESCRIPTION } from "@/lib/schemas/findings";
import { type PdfFontFamily } from "@/lib/pdf/fonts";
import { type PdfTranslate, translateOrRaw } from "@/lib/pdf-i18n";
import {
  ReportDetails,
  ReportDocument,
  ReportFooter,
  ReportHeader,
  ReportNotes,
  ReportPage,
  ReportSection,
  ReportTable,
  complianceTextColor,
  scoreColor,
  severityTextColor,
  translateTier,
  renderPdfToBuffer,
  PdfText as Text,
  PdfView as View,
} from "@/lib/pdf/report-kit";
import { PDF_COLORS } from "@/lib/pdf/theme";
import { createPdfRuntime, summarizeGeneratedDate } from "@/lib/pdf/runtime";

type AssessmentPdfData = {
  title: string;
  organizationName: string;
  generatedLabel: string;
  generatedDate: Date;
  vendorName: string;
  vendorContact: string;
  vendorTier: string | null;
  score: number | null;
  thresholds: { green: number; amber: number };
  dueDate: Date | null;
  completedAt: Date | null;
  reviewerName: string | null;
  templateName: string | null;
  templateVersion: number | null;
  questions: {
    id: string;
    sectionTitle: string;
    text: string;
    type: string;
    riskWeight: string;
    answer: string;
    isNa: boolean;
    isCompliant: boolean | null;
    scorePercent: number | null;
  }[];
  findings: {
    id: string;
    title: string;
    severity: string;
    status: string;
    controls: string[];
    description: string;
    resolutionNote: string | null;
    resolvedAt: Date | null;
    resolvedByName: string | null;
  }[];
  responsibilityCompliance: {
    percent: number;
    total: number;
    completed: number;
  } | null;
};

type AssessmentPdfQuestion = AssessmentPdfData["questions"][number];
type AssessmentPdfFinding = AssessmentPdfData["findings"][number];

function complianceLabel(
  translations: PdfTranslate,
  question: AssessmentPdfQuestion,
): string {
  if (question.isNa) return translations("common.na");
  if (question.isCompliant === true) return translations("common.yes");
  if (question.isCompliant === false) return translations("common.no");
  return translations("common.none");
}

function findingStatusKey(status: string): string {
  if (status === "OPEN") return "findingsReport.statusOpen";
  if (status === "REMEDIATED") return "findingsReport.statusRemediated";
  return "findingsReport.statusRiskAccepted";
}

function findingStatusColor(status: string): string {
  if (status === "REMEDIATED") return PDF_COLORS.successText;
  return PDF_COLORS.muted;
}

function findingAccentColor(severity: string): string {
  if (severity === "CRITICAL") return PDF_COLORS.ragRed;
  if (severity === "HIGH") return PDF_COLORS.ragAmber;
  if (severity === "MEDIUM") return PDF_COLORS.ragBlue;
  return PDF_COLORS.ragGreen;
}

function AssessmentPdfDocument({
  data,
  translations,
  fontFamily,
  direction,
  formatDate,
}: {
  data: AssessmentPdfData;
  translations: PdfTranslate;
  fontFamily: PdfFontFamily;
  direction: "ltr" | "rtl";
  formatDate: (value: Date) => string;
}) {
  const none = translations("common.none");

  return (
    <ReportDocument title={data.title} organizationName={data.organizationName}>
      <ReportPage fontFamily={fontFamily} direction={direction}>
        <ReportHeader
          organizationName={data.organizationName}
          title={data.title}
          generatedLabel={data.generatedLabel}
        />
        <ReportSection title={translations("assessment.score")}>
          <Text
            style={{
              fontSize: 22,
              fontWeight: "bold",
              color: scoreColor(data.score, data.thresholds),
            }}
          >
            {data.score !== null
              ? formatPercent(data.score)
              : translations("common.notScored")}
          </Text>
          {data.responsibilityCompliance &&
          data.responsibilityCompliance.total > 0 ? (
            <Text
              style={{ fontSize: 9, color: PDF_COLORS.muted, marginTop: 4 }}
            >
              {translations("assessment.customerResponsibility", {
                percent: data.responsibilityCompliance.percent,
                completed: data.responsibilityCompliance.completed,
                total: data.responsibilityCompliance.total,
              })}
            </Text>
          ) : null}
        </ReportSection>

        <ReportSection title={translations("vendorReport.profileDetails")}>
          <ReportDetails
            items={[
              {
                key: "vendor",
                label: translations("portfolio.vendor"),
                value: data.vendorName || none,
              },
              {
                key: "contact",
                label: translations("vendorReport.contactEmail"),
                value: data.vendorContact || none,
              },
              {
                key: "tier",
                label: translations("portfolio.tier"),
                value: data.vendorTier
                  ? translateTier(translations, data.vendorTier)
                  : none,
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
                value: data.dueDate ? formatDate(data.dueDate) : none,
              },
              {
                key: "completed",
                label: translations("evidencePack.completedDate"),
                value: data.completedAt ? formatDate(data.completedAt) : none,
              },
            ]}
          />
        </ReportSection>

        {data.questions.length > 0 ? (
          <ReportSection
            title={translations("assessment.responses", {
              count: data.questions.length,
            })}
          >
            <ReportTable
              columns={[
                {
                  key: "question",
                  header: translations("assessment.question"),
                  width: "30%",
                  render: (question: AssessmentPdfQuestion) => (
                    <View>
                      <Text style={{ fontSize: 7.5, color: PDF_COLORS.muted }}>
                        {question.sectionTitle}
                      </Text>
                      <Text style={{ fontSize: 8.5 }}>{question.text}</Text>
                    </View>
                  ),
                },
                {
                  key: "answer",
                  header: translations("assessment.answer"),
                  width: "24%",
                  render: (question: AssessmentPdfQuestion) => (
                    <Text style={{ fontSize: 8.5 }}>
                      {question.isNa
                        ? translations("common.na")
                        : question.answer}
                    </Text>
                  ),
                },
                {
                  key: "type",
                  header: translations("assessment.type"),
                  width: "12%",
                  render: (question: AssessmentPdfQuestion) => (
                    <Text style={{ fontSize: 8.5 }}>
                      {translateOrRaw(
                        translations,
                        `questionTypes.${question.type}`,
                        question.type,
                      )}
                    </Text>
                  ),
                },
                {
                  key: "weight",
                  header: translations("assessment.weight"),
                  width: "11%",
                  render: (question: AssessmentPdfQuestion) => (
                    <Text style={{ fontSize: 8.5 }}>
                      {translateOrRaw(
                        translations,
                        `tiers.${question.riskWeight}`,
                        question.riskWeight,
                      )}
                    </Text>
                  ),
                },
                {
                  key: "compliant",
                  header: translations("assessment.compliant"),
                  width: "11%",
                  render: (question: AssessmentPdfQuestion) => (
                    <Text
                      style={{
                        fontSize: 8.5,
                        color: complianceTextColor(question.isCompliant),
                      }}
                    >
                      {complianceLabel(translations, question)}
                    </Text>
                  ),
                },
                {
                  key: "score",
                  header: translations("assessment.scoreColumn"),
                  width: "12%",
                  render: (question: AssessmentPdfQuestion) => (
                    <Text
                      style={{
                        fontSize: 8.5,
                        color: complianceTextColor(question.isCompliant),
                      }}
                    >
                      {question.scorePercent !== null
                        ? formatPercent(question.scorePercent)
                        : none}
                    </Text>
                  ),
                },
              ]}
              rows={data.questions}
              getRowKey={(question) => question.id}
              emptyText={none}
            />
          </ReportSection>
        ) : null}

        {data.findings.length > 0 ? (
          <ReportSection
            title={translations("assessment.findings", {
              count: data.findings.length,
            })}
          >
            {data.findings.map((finding: AssessmentPdfFinding) => {
              const accent = findingAccentColor(finding.severity);
              return (
                <View
                  key={finding.id}
                  style={{
                    marginBottom: 10,
                    borderLeft:
                      direction === "rtl" ? undefined : `3 solid ${accent}`,
                    borderRight:
                      direction === "rtl" ? `3 solid ${accent}` : undefined,
                    paddingHorizontal: 8,
                  }}
                >
                  <Text style={{ fontSize: 10, fontWeight: "bold" }}>
                    <Text
                      style={{ color: severityTextColor(finding.severity) }}
                    >
                      {translateOrRaw(
                        translations,
                        `tiers.${finding.severity}`,
                        finding.severity,
                      )}
                    </Text>
                    {`: ${finding.title}`}
                  </Text>
                  <Text
                    style={{
                      fontSize: 8.5,
                      color: findingStatusColor(finding.status),
                      marginTop: 2,
                    }}
                  >
                    {translations(findingStatusKey(finding.status))}
                  </Text>
                  <Text
                    style={{
                      fontSize: 9,
                      color: PDF_COLORS.muted,
                      marginTop: 2,
                    }}
                  >
                    {finding.description === AUTOMATED_FINDING_DESCRIPTION
                      ? translations("common.automatedFindingDescription")
                      : finding.description}
                  </Text>
                  {finding.resolutionNote ? (
                    <Text
                      style={{
                        fontSize: 8.5,
                        color: PDF_COLORS.subtle,
                        marginTop: 2,
                      }}
                    >
                      {`${translations("vendorReport.resolution")}: ${finding.resolutionNote}`}
                    </Text>
                  ) : null}
                  {finding.resolvedAt || finding.resolvedByName ? (
                    <Text
                      style={{
                        fontSize: 8,
                        color: PDF_COLORS.muted,
                        marginTop: 1,
                      }}
                    >
                      {`${translations("evidencePack.resolved")}: ${[
                        finding.resolvedAt
                          ? formatDate(finding.resolvedAt)
                          : null,
                        finding.resolvedByName,
                      ]
                        .filter(Boolean)
                        .join(" · ")}`}
                    </Text>
                  ) : null}
                  {finding.controls.length > 0 ? (
                    <View
                      style={{
                        flexDirection: "row",
                        flexWrap: "wrap",
                        marginTop: 3,
                      }}
                    >
                      {finding.controls.map((code) => (
                        <Text
                          key={code}
                          style={{
                            fontSize: 7.5,
                            backgroundColor: PDF_COLORS.surface,
                            border: `1 solid ${PDF_COLORS.border}`,
                            borderRadius: 3,
                            paddingHorizontal: 4,
                            paddingVertical: 1,
                            marginHorizontal: 1.5,
                            marginTop: 2,
                          }}
                        >
                          {code}
                        </Text>
                      ))}
                    </View>
                  ) : null}
                </View>
              );
            })}
          </ReportSection>
        ) : null}

        <ReportNotes
          translations={translations}
          notes={[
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

const REPORTABLE_STATUSES = new Set(["SUBMITTED", "UNDER_REVIEW", "COMPLETED"]);

export async function generateAssessmentPdf(
  assessmentId: string,
): Promise<Buffer | null> {
  const runtime = await createPdfRuntime();
  const { getAssessment } = await import("@/lib/db/assessments");
  const { getOrganizationSettings, getScoringSettings } =
    await import("@/lib/settings");

  const [assessment, organization, scoringSettings] = await Promise.all([
    getAssessment(assessmentId),
    getOrganizationSettings(),
    getScoringSettings(),
  ]);

  if (!assessment || !REPORTABLE_STATUSES.has(assessment.status)) {
    return null;
  }

  const translations = runtime.translations;
  const visibleQuestionIds = computeVisibleQuestionIds(
    assessment.questions,
    assessment.responses,
  );
  const questions = assessment.questions
    .filter((question) => visibleQuestionIds.has(question.id))
    .map((question) => {
      const response = assessment.responses.find(
        (item) => item.assessmentQuestionId === question.id,
      );
      const rawAnswer = response?.value;
      const formattedAnswer =
        rawAnswer === null ||
        rawAnswer === undefined ||
        rawAnswer === "" ||
        (Array.isArray(rawAnswer) && rawAnswer.length === 0)
          ? translations("common.none")
          : formatResponseValue(rawAnswer);
      const maxScore = response?.maxScore ?? 0;
      const scorePercent =
        response?.isNotApplicable ||
        response?.isCompliant === null ||
        response?.isCompliant === undefined ||
        maxScore <= 0
          ? null
          : (response?.weightedScore ?? 0) / maxScore;

      return {
        id: question.id,
        sectionTitle: question.sectionTitle,
        text: question.text,
        type: question.type,
        riskWeight: question.riskWeight,
        answer: formattedAnswer,
        isNa: response?.isNotApplicable ?? false,
        isCompliant: response?.isCompliant ?? null,
        scorePercent,
      };
    });

  const findings = assessment.findings.map((finding) => ({
    id: finding.id,
    title: finding.title,
    severity: finding.severity,
    status: finding.status,
    controls: finding.controlCodes,
    description:
      finding.description === AUTOMATED_FINDING_DESCRIPTION
        ? translations("common.automatedFindingDescription")
        : finding.description,
    resolutionNote: finding.resolutionNote,
    resolvedAt: finding.resolvedAt,
    resolvedByName: finding.resolvedBy?.name ?? null,
  }));

  const responsibility = await getCustomerResponsibilityCompliance(
    assessment.vendorId,
  );
  const generatedDate = new Date();
  const data: AssessmentPdfData = {
    title: assessment.title,
    organizationName: organization.name,
    generatedLabel: summarizeGeneratedDate(runtime, generatedDate),
    generatedDate,
    vendorName: assessment.vendor.name,
    vendorContact: assessment.vendor.contactEmail,
    vendorTier: assessment.vendor.tier,
    score: assessment.score,
    thresholds: scoringSettings.ragThresholds,
    dueDate: assessment.dueDate,
    completedAt: assessment.completedAt,
    reviewerName: assessment.reviewer?.name ?? null,
    templateName: assessment.template?.name ?? null,
    templateVersion: assessment.template?.version ?? null,
    questions,
    findings,
    responsibilityCompliance: responsibility
      ? {
          percent: responsibility.percent,
          total: responsibility.total,
          completed: responsibility.effectiveCompleted,
        }
      : null,
  };

  return renderPdfToBuffer(
    <AssessmentPdfDocument
      data={data}
      translations={translations}
      fontFamily={runtime.fontFamily}
      direction={runtime.direction}
      formatDate={(value) => runtime.formatDate(value)}
    />,
    runtime.direction,
  );
}
