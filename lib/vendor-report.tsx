import { formatPercent } from "@/lib/utils";
import { certificationStatus } from "@/lib/schemas/certification";
import { type RegisterFinding } from "@/lib/db/findings";
import { type PdfFontFamily } from "@/lib/pdf/fonts";
import { type PdfTranslate, translateOrRaw } from "@/lib/pdf-i18n";
import { PDF_COLORS } from "@/lib/pdf/theme";
import {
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
  scoreColor,
  translateStatus,
  translateTier,
  type ReportStat,
  renderPdfToBuffer,
  PdfText as Text,
  PdfView as View,
} from "@/lib/pdf/report-kit";
import { createPdfRuntime, summarizeGeneratedDate } from "@/lib/pdf/runtime";
import {
  computeInherentRisk,
  getNextReviewDate,
  inherentRiskLevel,
} from "@/lib/vendor-detail";

type VendorReportCertification = {
  id: string;
  name: string;
  issuer: string | null;
  issuedDate: Date | null;
  expiresDate: Date;
};

type VendorReportCompliance = {
  frameworkName: string;
  frameworkVersion: string;
  ratio: number | null;
  assessedControlCount: number;
  totalControlCount: number;
  domains: { domain: string; complianceRatio: number; controlCount: number }[];
};

type VendorReportAssessment = {
  id: string;
  title: string;
  status: string;
  score: number | null;
  submittedAt: Date | null;
  dueDate: Date | null;
  recurrence: string;
  nextRunAt: Date | null;
  template: { name: string; version: number } | null;
};

type VendorReportResponsibility = {
  id: string;
  controlCode: string;
  controlTitle: string;
  frameworkName: string;
  status: string;
  assignedToName: string | null;
  notes: string | null;
  completedAt: Date | null;
};

type VendorReportData = {
  organizationName: string;
  generatedLabel: string;
  generatedDate: Date;
  vendorName: string;
  contactName: string | null;
  contactEmail: string;
  website: string | null;
  serviceDescription: string | null;
  dataSensitivity: string | null;
  contractRenewalDate: Date | null;
  contractValue: string | null;
  geographicRisk: string | null;
  ownerName: string | null;
  externalId: string | null;
  tags: string[];
  notes: string | null;
  tier: string | null;
  overallScore: number | null;
  lastAssessedAt: Date | null;
  inherentRiskScore: number;
  inherentRiskLevel: string;
  nextReviewDate: Date | null;
  includeAssessmentData: boolean;
  assessmentCount: number | null;
  openFindings: number | null;
  trend: "up" | "down" | "stable" | null;
  assessments: VendorReportAssessment[];
  findings: RegisterFinding[];
  frameworkCompliance: VendorReportCompliance[];
  responsibilityCompliance: {
    total: number;
    completed: number;
    notApplicable: number;
    percent: number;
  } | null;
  responsibilityActions: VendorReportResponsibility[];
  certifications: VendorReportCertification[];
  thresholds: { green: number; amber: number };
};

function certificationStatusKey(
  status: "valid" | "expiring" | "expired",
): string {
  if (status === "valid") return "vendorReport.statusValid";
  if (status === "expiring") return "vendorReport.statusExpiring";
  return "vendorReport.statusExpired";
}

function certificationStatusColor(
  status: "valid" | "expiring" | "expired",
): string {
  if (status === "valid") return PDF_COLORS.successText;
  if (status === "expiring") return PDF_COLORS.warningText;
  return PDF_COLORS.destructiveText;
}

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

function assessmentStatusColor(status: string): string {
  if (status === "SENT") return PDF_COLORS.warningText;
  if (status === "IN_PROGRESS") return PDF_COLORS.primaryText;
  if (status === "SUBMITTED" || status === "UNDER_REVIEW") {
    return PDF_COLORS.infoText;
  }
  if (status === "COMPLETED") return PDF_COLORS.successText;
  return PDF_COLORS.muted;
}

function responsibilityStatusColor(status: string): string {
  if (status === "COMPLETED") return PDF_COLORS.successText;
  if (status === "IN_PROGRESS") return PDF_COLORS.infoText;
  if (status === "PENDING") return PDF_COLORS.warningText;
  return PDF_COLORS.muted;
}

function VendorReportDocument({
  data,
  translations,
  fontFamily,
  direction,
  formatDate,
}: {
  data: VendorReportData;
  translations: PdfTranslate;
  fontFamily: PdfFontFamily;
  direction: "ltr" | "rtl";
  formatDate: (value: Date) => string;
}) {
  const none = translations("common.none");
  const stats: ReportStat[] = [];

  if (data.includeAssessmentData) {
    stats.push(
      {
        label: translations("vendorReport.overallScore"),
        value:
          data.overallScore !== null
            ? formatPercent(data.overallScore)
            : translations("common.notScored"),
        color: scoreColor(data.overallScore, data.thresholds),
      },
      {
        label: translations("portfolio.lastAssessed"),
        value: data.lastAssessedAt
          ? formatDate(data.lastAssessedAt)
          : translations("portfolio.notAssessed"),
      },
      {
        label: translations("portfolio.assessments"),
        value: data.assessmentCount ?? 0,
      },
      {
        label: translations("portfolio.openFindings"),
        value: data.openFindings ?? 0,
        color:
          (data.openFindings ?? 0) > 0
            ? PDF_COLORS.warningText
            : PDF_COLORS.foreground,
      },
    );
  }

  const profileItems: {
    key: string;
    label: string;
    value: string;
    fullWidth?: boolean;
  }[] = [
    {
      key: "contactName",
      label: translations("vendorReport.contactName"),
      value: data.contactName ?? none,
    },
    {
      key: "contactEmail",
      label: translations("vendorReport.contactEmail"),
      value: data.contactEmail || none,
    },
    {
      key: "owner",
      label: translations("vendorReport.owner"),
      value: data.ownerName ?? none,
    },
    {
      key: "website",
      label: translations("vendorReport.website"),
      value: data.website ?? none,
    },
    {
      key: "sensitivity",
      label: translations("vendorReport.dataSensitivity"),
      value: data.dataSensitivity
        ? translateOrRaw(
            translations,
            `commonValues.${data.dataSensitivity}`,
            data.dataSensitivity,
          )
        : none,
    },
    {
      key: "inherentRisk",
      label: translations("vendorReport.inherentRisk"),
      value: `${translateOrRaw(
        translations,
        `tiers.${data.inherentRiskLevel}`,
        data.inherentRiskLevel,
      )} (${formatPercent(data.inherentRiskScore)})`,
    },
    {
      key: "contractRenewal",
      label: translations("vendorReport.contractRenewalDate"),
      value: data.contractRenewalDate
        ? formatDate(data.contractRenewalDate)
        : none,
    },
    {
      key: "contractValue",
      label: translations("vendorReport.contractValue"),
      value: data.contractValue
        ? translateOrRaw(
            translations,
            `commonValues.${data.contractValue}`,
            data.contractValue,
          )
        : none,
    },
    {
      key: "geographicRisk",
      label: translations("vendorReport.geographicRisk"),
      value: data.geographicRisk
        ? translateOrRaw(
            translations,
            `commonValues.${data.geographicRisk}`,
            data.geographicRisk,
          )
        : none,
    },
    {
      key: "externalId",
      label: translations("vendorReport.externalId"),
      value: data.externalId ?? none,
    },
    {
      key: "tags",
      label: translations("vendorReport.tags"),
      value: data.tags.length > 0 ? data.tags.join(", ") : none,
    },
  ];

  if (data.includeAssessmentData) {
    profileItems.push({
      key: "nextReview",
      label: translations("vendorReport.nextReview"),
      value: data.nextReviewDate ? formatDate(data.nextReviewDate) : none,
    });
  }

  if (
    data.responsibilityCompliance &&
    data.responsibilityCompliance.total > 0
  ) {
    const effectiveCompleted =
      data.responsibilityCompliance.completed +
      data.responsibilityCompliance.notApplicable;
    profileItems.push({
      key: "customerResponsibility",
      label: translations("vendorReport.customerResponsibility"),
      value: `${data.responsibilityCompliance.percent}% (${effectiveCompleted}/${data.responsibilityCompliance.total})`,
    });
  }

  profileItems.push(
    {
      key: "serviceDescription",
      label: translations("vendorReport.serviceDescription"),
      value: data.serviceDescription ?? none,
      fullWidth: true,
    },
    {
      key: "notes",
      label: translations("vendorReport.notes"),
      value: data.notes ?? none,
      fullWidth: true,
    },
  );

  return (
    <ReportDocument
      title={translations("vendorReport.title")}
      organizationName={data.organizationName}
    >
      <ReportPage fontFamily={fontFamily} direction={direction}>
        <ReportHeader
          organizationName={data.organizationName}
          title={translations("vendorReport.title")}
          generatedLabel={data.generatedLabel}
        />
        <View style={{ marginBottom: 14, textAlign: "center" }}>
          <Text
            style={{
              fontSize: 20,
              fontWeight: "bold",
              color: PDF_COLORS.foreground,
              textAlign: "center",
            }}
          >
            {data.vendorName}
          </Text>
          <Text
            style={{
              fontSize: 10,
              color: PDF_COLORS.muted,
              textAlign: "center",
              marginTop: 3,
            }}
          >
            {translations("vendorReport.title")}
            {data.tier ? ` · ${translateTier(translations, data.tier)}` : ""}
          </Text>
        </View>
        {stats.length > 0 ? <ReportStatGrid stats={stats} /> : null}
        <ReportSection title={translations("vendorReport.profileDetails")}>
          <ReportDetails items={profileItems} />
        </ReportSection>
        <ReportSection title={translations("vendorReport.certifications")}>
          <ReportTable
            columns={[
              {
                key: "name",
                header: translations("vendorReport.certification"),
                width: "28%",
                render: (certification: VendorReportCertification) => (
                  <Text style={{ fontSize: 8.5 }}>{certification.name}</Text>
                ),
              },
              {
                key: "issuer",
                header: translations("vendorReport.issuer"),
                width: "20%",
                render: (certification: VendorReportCertification) => (
                  <Text style={{ fontSize: 8.5 }}>
                    {certification.issuer ?? none}
                  </Text>
                ),
              },
              {
                key: "issued",
                header: translations("vendorReport.issued"),
                width: "17%",
                render: (certification: VendorReportCertification) => (
                  <Text style={{ fontSize: 8.5 }}>
                    {certification.issuedDate
                      ? formatDate(certification.issuedDate)
                      : none}
                  </Text>
                ),
              },
              {
                key: "expires",
                header: translations("vendorReport.expires"),
                width: "18%",
                render: (certification: VendorReportCertification) => (
                  <Text style={{ fontSize: 8.5 }}>
                    {formatDate(certification.expiresDate)}
                  </Text>
                ),
              },
              {
                key: "status",
                header: translations("framework.status"),
                width: "17%",
                render: (certification: VendorReportCertification) => {
                  const status = certificationStatus(
                    certification.expiresDate,
                    data.generatedDate,
                  );
                  return (
                    <Text
                      style={{
                        fontSize: 8.5,
                        color: certificationStatusColor(status),
                      }}
                    >
                      {translations(certificationStatusKey(status))}
                    </Text>
                  );
                },
              },
            ]}
            rows={data.certifications}
            getRowKey={(certification) => certification.id}
            emptyText={translations("vendorReport.noCertifications")}
          />
        </ReportSection>
        {data.responsibilityActions.length > 0 ? (
          <ReportSection
            title={translations("vendorReport.customerResponsibility")}
          >
            <ReportTable
              columns={[
                {
                  key: "control",
                  header: translations("vendorReport.control"),
                  width: "38%",
                  render: (action: VendorReportResponsibility) => (
                    <View>
                      <Text style={{ fontSize: 8.5 }}>
                        {action.controlCode}
                      </Text>
                      <Text
                        style={{
                          fontSize: 7.5,
                          color: PDF_COLORS.muted,
                          marginTop: 1,
                        }}
                      >
                        {action.controlTitle}
                        {action.frameworkName
                          ? ` · ${action.frameworkName}`
                          : ""}
                      </Text>
                    </View>
                  ),
                },
                {
                  key: "status",
                  header: translations("framework.status"),
                  width: "16%",
                  render: (action: VendorReportResponsibility) => (
                    <Text
                      style={{
                        fontSize: 8.5,
                        color: responsibilityStatusColor(action.status),
                      }}
                    >
                      {translateOrRaw(
                        translations,
                        `responsibilityStatuses.${action.status}`,
                        action.status,
                      )}
                    </Text>
                  ),
                },
                {
                  key: "assigned",
                  header: translations("vendorReport.assignedTo"),
                  width: "16%",
                  render: (action: VendorReportResponsibility) => (
                    <Text style={{ fontSize: 8.5 }}>
                      {action.assignedToName ?? none}
                    </Text>
                  ),
                },
                {
                  key: "notes",
                  header: translations("vendorReport.notes"),
                  width: "18%",
                  render: (action: VendorReportResponsibility) => (
                    <Text style={{ fontSize: 8 }}>{action.notes ?? none}</Text>
                  ),
                },
                {
                  key: "completed",
                  header: translations("evidencePack.completedDate"),
                  width: "12%",
                  render: (action: VendorReportResponsibility) => (
                    <Text style={{ fontSize: 8.5 }}>
                      {action.completedAt
                        ? formatDate(action.completedAt)
                        : none}
                    </Text>
                  ),
                },
              ]}
              rows={data.responsibilityActions}
              getRowKey={(action) => action.id}
              emptyText={translations("vendorReport.noResponsibilities")}
            />
          </ReportSection>
        ) : null}
        <ReportNotes
          translations={translations}
          notes={
            data.includeAssessmentData
              ? [
                  {
                    key: "scoring",
                    text: translations("portfolio.noteScoring", {
                      green: Math.round(data.thresholds.green * 100),
                      amber: Math.round(data.thresholds.amber * 100),
                    }),
                  },
                  {
                    key: "snapshot",
                    text: translations("portfolio.noteSnapshot", {
                      orgName: data.organizationName,
                      date: formatDate(data.generatedDate),
                    }),
                  },
                ]
              : [
                  {
                    key: "restricted",
                    text: translations("vendorReport.restrictedNote"),
                  },
                  {
                    key: "snapshot",
                    text: translations("portfolio.noteSnapshot", {
                      orgName: data.organizationName,
                      date: formatDate(data.generatedDate),
                    }),
                  },
                ]
          }
        />
        <ReportFooter
          organizationName={data.organizationName}
          translations={translations}
        />
      </ReportPage>

      {data.includeAssessmentData ? (
        <ReportPage fontFamily={fontFamily} direction={direction}>
          <ReportHeader
            organizationName={data.organizationName}
            title={translations("vendorReport.title")}
            generatedLabel={data.generatedLabel}
          />
          <ReportSection title={translations("vendorReport.riskSummary")}>
            <ReportDetails
              items={[
                {
                  key: "trend",
                  label: translations("vendorReport.trend"),
                  value:
                    data.trend === "up"
                      ? translations("vendorReport.trendUp")
                      : data.trend === "down"
                        ? translations("vendorReport.trendDown")
                        : data.trend === "stable"
                          ? translations("vendorReport.trendStable")
                          : translations("common.none"),
                },
                {
                  key: "assessments",
                  label: translations("portfolio.assessments"),
                  value: String(data.assessmentCount ?? 0),
                },
              ]}
            />
          </ReportSection>
          <ReportSection title={translations("vendorReport.assessmentHistory")}>
            <ReportTable
              columns={[
                {
                  key: "title",
                  header: translations("portfolio.assessment"),
                  width: "30%",
                  render: (assessment: VendorReportAssessment) => (
                    <Text style={{ fontSize: 8.5 }}>{assessment.title}</Text>
                  ),
                },
                {
                  key: "status",
                  header: translations("framework.status"),
                  width: "13%",
                  render: (assessment: VendorReportAssessment) => (
                    <Text
                      style={{
                        fontSize: 8.5,
                        color: assessmentStatusColor(assessment.status),
                      }}
                    >
                      {translateStatus(translations, assessment.status)}
                    </Text>
                  ),
                },
                {
                  key: "submitted",
                  header: translations("vendorReport.submittedDate"),
                  width: "13%",
                  render: (assessment: VendorReportAssessment) => (
                    <Text style={{ fontSize: 8.5 }}>
                      {assessment.submittedAt
                        ? formatDate(assessment.submittedAt)
                        : none}
                    </Text>
                  ),
                },
                {
                  key: "due",
                  header: translations("portfolio.dueDate"),
                  width: "13%",
                  render: (assessment: VendorReportAssessment) => (
                    <Text style={{ fontSize: 8.5 }}>
                      {assessment.dueDate
                        ? formatDate(assessment.dueDate)
                        : none}
                    </Text>
                  ),
                },
                {
                  key: "template",
                  header: translations("evidencePack.template"),
                  width: "17%",
                  render: (assessment: VendorReportAssessment) => (
                    <Text style={{ fontSize: 8 }}>
                      {assessment.template
                        ? `${assessment.template.name} v${assessment.template.version}`
                        : none}
                    </Text>
                  ),
                },
                {
                  key: "score",
                  header: translations("portfolio.score"),
                  width: "14%",
                  render: (assessment: VendorReportAssessment) => (
                    <Text
                      style={{
                        fontSize: 8.5,
                        color: scoreColor(assessment.score, data.thresholds),
                      }}
                    >
                      {assessment.score !== null
                        ? formatPercent(assessment.score)
                        : translations("common.notScored")}
                    </Text>
                  ),
                },
              ]}
              rows={data.assessments}
              getRowKey={(assessment) => assessment.id}
              emptyText={translations("portfolio.notAssessed")}
            />
          </ReportSection>
          <ReportSection
            title={translations("vendorReport.frameworkCompliance")}
          >
            {data.frameworkCompliance.length === 0 ? (
              <Text style={{ fontSize: 9, color: PDF_COLORS.muted }}>
                {translations("vendorReport.noCompliance")}
              </Text>
            ) : (
              data.frameworkCompliance.map((framework) => (
                <View
                  key={`${framework.frameworkName}-${framework.frameworkVersion}`}
                  style={{ marginBottom: 10 }}
                >
                  <Text
                    style={{
                      fontSize: 9.5,
                      fontWeight: "bold",
                      color: PDF_COLORS.foreground,
                      marginBottom: 4,
                    }}
                  >
                    {framework.frameworkName} {framework.frameworkVersion}
                    {" · "}
                    {framework.ratio !== null
                      ? `${formatPercent(framework.ratio)} (${framework.assessedControlCount}/${framework.totalControlCount})`
                      : translations("common.notScored")}
                  </Text>
                  <ReportTable
                    columns={[
                      {
                        key: "domain",
                        header: translations("vendorReport.domain"),
                        width: "55%",
                        render: (
                          domain: VendorReportCompliance["domains"][number],
                        ) => (
                          <Text style={{ fontSize: 8.5 }}>{domain.domain}</Text>
                        ),
                      },
                      {
                        key: "controls",
                        header: translations("vendorReport.controls"),
                        width: "20%",
                        render: (
                          domain: VendorReportCompliance["domains"][number],
                        ) => (
                          <Text style={{ fontSize: 8.5 }}>
                            {domain.controlCount}
                          </Text>
                        ),
                      },
                      {
                        key: "compliance",
                        header: translations("framework.compliance"),
                        width: "25%",
                        render: (
                          domain: VendorReportCompliance["domains"][number],
                        ) => (
                          <Text
                            style={{
                              fontSize: 8.5,
                              color: scoreColor(
                                domain.complianceRatio,
                                data.thresholds,
                              ),
                            }}
                          >
                            {formatPercent(domain.complianceRatio)}
                          </Text>
                        ),
                      },
                    ]}
                    rows={framework.domains}
                    getRowKey={(domain) => domain.domain}
                    emptyText={translations("vendorReport.noCompliance")}
                  />
                </View>
              ))
            )}
          </ReportSection>
          <ReportSection title={translations("vendorReport.findingsTitle")}>
            <ReportTable
              columns={[
                {
                  key: "finding",
                  header: translations("vendorReport.finding"),
                  width: "38%",
                  render: (finding: RegisterFinding) => (
                    <View>
                      <Text style={{ fontSize: 8.5 }}>{finding.title}</Text>
                      <Text
                        style={{
                          fontSize: 7.5,
                          color: PDF_COLORS.muted,
                          marginTop: 1,
                        }}
                      >
                        {finding.assessmentTitle}
                        {finding.resolutionNote
                          ? ` · ${translations("vendorReport.resolution")}: ${finding.resolutionNote}`
                          : ""}
                        {finding.resolvedByName
                          ? ` (${finding.resolvedByName})`
                          : ""}
                      </Text>
                      {finding.resolvedAt ? (
                        <Text
                          style={{
                            fontSize: 7.5,
                            color: PDF_COLORS.muted,
                            marginTop: 1,
                          }}
                        >
                          {`${translations("evidencePack.resolved")}: ${formatDate(finding.resolvedAt)}`}
                        </Text>
                      ) : null}
                    </View>
                  ),
                },
                {
                  key: "severity",
                  header: translations("vendorReport.severity"),
                  width: "12%",
                  render: (finding: RegisterFinding) => (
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
                  width: "17%",
                  render: (finding: RegisterFinding) => (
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
                  header: translations("vendorReport.controls"),
                  width: "16%",
                  render: (finding: RegisterFinding) => (
                    <Text style={{ fontSize: 8 }}>
                      {finding.controlCodes.length > 0
                        ? finding.controlCodes.join(", ")
                        : none}
                    </Text>
                  ),
                },
                {
                  key: "created",
                  header: translations("vendorReport.created"),
                  width: "17%",
                  render: (finding: RegisterFinding) => (
                    <Text style={{ fontSize: 8.5 }}>
                      {formatDate(finding.createdAt)}
                    </Text>
                  ),
                },
              ]}
              rows={data.findings}
              getRowKey={(finding) => finding.id}
              emptyText={translations("vendorReport.noFindings")}
            />
          </ReportSection>
          <ReportFooter
            organizationName={data.organizationName}
            translations={translations}
          />
        </ReportPage>
      ) : null}
    </ReportDocument>
  );
}

export async function generateVendorReportPdf(
  vendorId: string,
  options: { includeAssessmentData: boolean },
): Promise<Buffer | null> {
  const runtime = await createPdfRuntime();
  const { getVendorReportBase, getVendorReportAssessments } =
    await import("@/lib/db/vendors");
  const { listVendorCertifications } = await import("@/lib/db/certifications");
  const { getOrganizationSettings, getScoringSettings } =
    await import("@/lib/settings");
  const { getVendorProfile, getVendorFrameworkSummaries } =
    await import("@/lib/db/compliance");
  const { listAllFrameworks } = await import("@/lib/db/frameworks");
  const { listAllFindingsForReport } = await import("@/lib/db/findings");
  const { getCustomerResponsibilityCompliance, listActionsByVendor } =
    await import("@/lib/db/customer-responsibility");

  const [vendor, certifications, organization, scoring] = await Promise.all([
    getVendorReportBase(vendorId),
    listVendorCertifications(vendorId),
    getOrganizationSettings(),
    getScoringSettings(),
  ]);
  if (!vendor) return null;

  let profile: Awaited<ReturnType<typeof getVendorProfile>> = null;
  let findings: RegisterFinding[] = [];
  let assessments: Awaited<ReturnType<typeof getVendorReportAssessments>> = [];
  let frameworkCompliance: VendorReportCompliance[] = [];

  if (options.includeAssessmentData) {
    const [loadedProfile, loadedFindings, loadedAssessments, frameworks] =
      await Promise.all([
        getVendorProfile(vendorId),
        listAllFindingsForReport({ vendorId }),
        getVendorReportAssessments(vendorId),
        listAllFrameworks(),
      ]);
    profile = loadedProfile;
    findings = loadedFindings;
    assessments = loadedAssessments;
    const summaries = await getVendorFrameworkSummaries(vendorId, frameworks);
    frameworkCompliance = summaries.map((summary) => ({
      frameworkName: summary.frameworkName,
      frameworkVersion: summary.frameworkVersion,
      ratio: summary.ratio,
      assessedControlCount: summary.assessedControlCount,
      totalControlCount: summary.totalControlCount,
      domains: summary.domains.map((domain) => ({
        domain: domain.domain,
        complianceRatio: domain.currentRatio,
        controlCount: domain.controlCount,
      })),
    }));
  }

  const [responsibilityCompliance, responsibilityActions] = await Promise.all([
    getCustomerResponsibilityCompliance(vendorId),
    listActionsByVendor(vendorId),
  ]);

  const generatedDate = new Date();
  const inherentRiskScore = computeInherentRisk(vendor);
  const data: VendorReportData = {
    organizationName: organization.name,
    generatedLabel: summarizeGeneratedDate(runtime, generatedDate),
    generatedDate,
    vendorName: vendor.name,
    contactName: vendor.contactName,
    contactEmail: vendor.contactEmail,
    website: vendor.website,
    serviceDescription: vendor.serviceDescription,
    dataSensitivity: vendor.dataSensitivity,
    contractRenewalDate: vendor.contractRenewalDate,
    contractValue: vendor.contractValue,
    geographicRisk: vendor.geographicRisk,
    ownerName: vendor.owner?.name ?? null,
    externalId: vendor.externalId,
    tags: vendor.tags,
    notes: vendor.notes,
    tier: vendor.tier,
    overallScore: options.includeAssessmentData ? vendor.overallScore : null,
    lastAssessedAt: options.includeAssessmentData
      ? vendor.lastAssessedAt
      : null,
    inherentRiskScore,
    inherentRiskLevel: inherentRiskLevel(inherentRiskScore),
    nextReviewDate:
      options.includeAssessmentData && assessments.length > 0
        ? getNextReviewDate(assessments, generatedDate)
        : null,
    includeAssessmentData: options.includeAssessmentData,
    assessmentCount: options.includeAssessmentData ? assessments.length : null,
    openFindings: options.includeAssessmentData
      ? findings.filter((finding) => finding.status === "OPEN").length
      : null,
    trend: profile
      ? profile.history.filter((assessment) => assessment.score !== null)
          .length >= 2
        ? profile.trend
        : null
      : null,
    assessments: options.includeAssessmentData
      ? assessments.map((assessment) => ({
          id: assessment.id,
          title: assessment.title,
          status: assessment.status,
          score: assessment.score,
          submittedAt: assessment.submittedAt,
          dueDate: assessment.dueDate,
          recurrence: assessment.recurrence,
          nextRunAt: assessment.nextRunAt,
          template: assessment.template,
        }))
      : [],
    findings,
    frameworkCompliance,
    responsibilityCompliance: responsibilityCompliance
      ? {
          total: responsibilityCompliance.total,
          completed: responsibilityCompliance.completed,
          notApplicable: responsibilityCompliance.notApplicable,
          percent: responsibilityCompliance.percent,
        }
      : null,
    responsibilityActions: responsibilityActions.map((action) => ({
      id: action.id,
      controlCode: action.controlCode,
      controlTitle: action.controlTitle,
      frameworkName: action.frameworkName,
      status: action.status,
      assignedToName: action.assignedToName,
      notes: action.notes,
      completedAt: action.completedAt,
    })),
    certifications: certifications.map((certification) => ({
      id: certification.id,
      name: certification.name,
      issuer: certification.issuer,
      issuedDate: certification.issuedDate,
      expiresDate: certification.expiresDate,
    })),
    thresholds: {
      green: scoring.ragThresholds.green,
      amber: scoring.ragThresholds.amber,
    },
  };

  ensurePdfFontsRegistered();
  return renderPdfToBuffer(
    <VendorReportDocument
      data={data}
      translations={runtime.translations}
      fontFamily={runtime.fontFamily}
      direction={runtime.direction}
      formatDate={(value) => runtime.formatDate(value)}
    />,
    runtime.direction,
  );
}
