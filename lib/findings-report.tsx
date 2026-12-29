import { renderToBuffer } from "@react-pdf/renderer";

import { type RegisterFinding } from "@/lib/db/findings";
import { type PdfFontFamily } from "@/lib/pdf/fonts";
import { type PdfTranslate, translateOrRaw } from "@/lib/pdf-i18n";
import { PDF_COLORS } from "@/lib/pdf/theme";
import {
  ReportBreakdownRow,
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
  PdfText as Text,
  PdfView as View,
} from "@/lib/pdf/report-kit";
import { createPdfRuntime, summarizeGeneratedDate } from "@/lib/pdf/runtime";

const DAY_MS = 24 * 60 * 60 * 1000;

export type FindingsReportFilters = {
  status?: string;
  severity?: string;
  vendorId?: string;
};

type FindingsReportData = {
  organizationName: string;
  generatedLabel: string;
  generatedDate: Date;
  findings: RegisterFinding[];
  filters: FindingsReportFilters & { vendorName: string | null };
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

function FindingsReportDocument({
  data,
  translations,
  fontFamily,
  direction,
  formatDate,
}: {
  data: FindingsReportData;
  translations: PdfTranslate;
  fontFamily: PdfFontFamily;
  direction: "ltr" | "rtl";
  formatDate: (value: Date) => string;
}) {
  const none = translations("common.none");
  const openFindings = data.findings.filter(
    (finding) => finding.status === "OPEN",
  );
  const openBySeverity = {
    CRITICAL: openFindings.filter((finding) => finding.severity === "CRITICAL")
      .length,
    HIGH: openFindings.filter((finding) => finding.severity === "HIGH").length,
    MEDIUM: openFindings.filter((finding) => finding.severity === "MEDIUM")
      .length,
    LOW: openFindings.filter((finding) => finding.severity === "LOW").length,
  };
  const remediated = data.findings.filter(
    (finding) => finding.status === "REMEDIATED",
  ).length;
  const riskAccepted = data.findings.filter(
    (finding) => finding.status === "RISK_ACCEPTED",
  ).length;

  const filterParts: string[] = [];
  if (data.filters.status) {
    filterParts.push(
      `${translations("framework.status")}: ${translations(findingStatusKey(data.filters.status))}`,
    );
  }
  if (data.filters.severity) {
    filterParts.push(
      `${translations("vendorReport.severity")}: ${translateOrRaw(
        translations,
        `tiers.${data.filters.severity}`,
        data.filters.severity,
      )}`,
    );
  }
  if (data.filters.vendorName) {
    filterParts.push(
      `${translations("portfolio.vendor")}: ${data.filters.vendorName}`,
    );
  }

  return (
    <ReportDocument
      title={translations("findingsReport.title")}
      organizationName={data.organizationName}
    >
      <ReportPage fontFamily={fontFamily} direction={direction}>
        <ReportHeader
          organizationName={data.organizationName}
          title={translations("findingsReport.title")}
          generatedLabel={data.generatedLabel}
        />
        <ReportStatGrid
          stats={[
            {
              label: translations("findingsReport.totalFindings"),
              value: data.findings.length,
            },
            {
              label: translations("findingsReport.open"),
              value: openFindings.length,
              color:
                openFindings.length > 0
                  ? PDF_COLORS.warningText
                  : PDF_COLORS.foreground,
              note: translations("portfolio.criticalOpen", {
                count: openBySeverity.CRITICAL,
              }),
            },
            {
              label: translations("findingsReport.remediated"),
              value: remediated,
              color: PDF_COLORS.successText,
            },
            {
              label: translations("findingsReport.riskAccepted"),
              value: riskAccepted,
            },
          ]}
        />

        <ReportSection title={translations("findingsReport.filtersApplied")}>
          <Text
            style={{
              fontSize: 9,
              color: PDF_COLORS.subtle,
            }}
          >
            {filterParts.length > 0
              ? filterParts.join(" · ")
              : translations("findingsReport.noFilters")}
          </Text>
        </ReportSection>

        <ReportSection title={translations("portfolio.openFindingsBySeverity")}>
          {openFindings.length === 0 ? (
            <Text style={{ fontSize: 9, color: PDF_COLORS.muted }}>
              {translations("findingsReport.noFindings")}
            </Text>
          ) : (
            (
              [
                { key: "CRITICAL", color: PDF_COLORS.ragRed },
                { key: "HIGH", color: PDF_COLORS.ragAmber },
                { key: "MEDIUM", color: PDF_COLORS.ragBlue },
                { key: "LOW", color: PDF_COLORS.ragGreen },
              ] as const
            ).map((severity) => {
              const count = openBySeverity[severity.key];
              return (
                <ReportBreakdownRow
                  key={severity.key}
                  label={translateOrRaw(
                    translations,
                    `tiers.${severity.key}`,
                    severity.key,
                  )}
                  value={translations("portfolio.countPercent", {
                    count,
                    percent: percentOf(count, openFindings.length),
                  })}
                  ratio={count / openFindings.length}
                  color={severity.color}
                />
              );
            })
          )}
        </ReportSection>

        <ReportSection title={translations("findingsReport.summaryTitle")}>
          <ReportTable
            columns={[
              {
                key: "vendor",
                header: translations("portfolio.vendor"),
                width: "14%",
                render: (finding: RegisterFinding) => (
                  <Text style={{ fontSize: 8.5 }}>{finding.vendorName}</Text>
                ),
              },
              {
                key: "finding",
                header: translations("vendorReport.finding"),
                width: "36%",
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
                    </Text>
                    {finding.resolutionNote ? (
                      <Text
                        style={{
                          fontSize: 7.5,
                          color: PDF_COLORS.subtle,
                          marginTop: 1,
                        }}
                      >
                        {translations("vendorReport.resolution")}:{" "}
                        {finding.resolutionNote}
                      </Text>
                    ) : null}
                    {!finding.resolvedAt && finding.resolvedByName ? (
                      <Text
                        style={{
                          fontSize: 7.5,
                          color: PDF_COLORS.muted,
                          marginTop: 1,
                        }}
                      >
                        {`${translations("evidencePack.resolved")}: ${finding.resolvedByName}`}
                      </Text>
                    ) : null}
                  </View>
                ),
              },
              {
                key: "severity",
                header: translations("vendorReport.severity"),
                width: "10%",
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
                width: "12%",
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
                width: "10%",
                render: (finding: RegisterFinding) => (
                  <Text style={{ fontSize: 7.5 }}>
                    {finding.controlCodes.length > 0
                      ? finding.controlCodes.join(", ")
                      : none}
                  </Text>
                ),
              },
              {
                key: "created",
                header: translations("vendorReport.created"),
                width: "18%",
                render: (finding: RegisterFinding) => {
                  const ageDays = Math.max(
                    0,
                    Math.floor(
                      (data.generatedDate.getTime() -
                        finding.createdAt.getTime()) /
                        DAY_MS,
                    ),
                  );
                  return (
                    <View>
                      <Text style={{ fontSize: 8.5 }}>
                        {formatDate(finding.createdAt)}
                      </Text>
                      {finding.status === "OPEN" ? (
                        <Text
                          style={{
                            fontSize: 7.5,
                            color: PDF_COLORS.muted,
                            marginTop: 1,
                          }}
                        >
                          {translations("findingsReport.ageDays", {
                            count: ageDays,
                          })}
                        </Text>
                      ) : finding.resolvedAt ? (
                        <Text
                          style={{
                            fontSize: 7.5,
                            color: PDF_COLORS.muted,
                            marginTop: 1,
                          }}
                        >
                          {translations("evidencePack.resolved")}:{" "}
                          {`${formatDate(finding.resolvedAt)}${finding.resolvedByName ? ` · ${finding.resolvedByName}` : ""}`}
                        </Text>
                      ) : null}
                    </View>
                  );
                },
              },
            ]}
            rows={data.findings}
            getRowKey={(finding) => finding.id}
            emptyText={translations("findingsReport.noFindings")}
          />
        </ReportSection>

        <ReportNotes
          translations={translations}
          notes={[
            {
              key: "scope",
              text: translations("findingsReport.noteScope"),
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

export async function generateFindingsReportPdf(
  filters: FindingsReportFilters,
): Promise<Buffer> {
  const runtime = await createPdfRuntime();
  const { listAllFindingsForReport } = await import("@/lib/db/findings");
  const { getVendorName } = await import("@/lib/db/vendors");
  const { getOrganizationSettings } = await import("@/lib/settings");

  const [findings, organization, resolvedVendorName] = await Promise.all([
    listAllFindingsForReport({
      status: filters.status,
      severity: filters.severity,
      vendorId: filters.vendorId,
    }),
    getOrganizationSettings(),
    filters.vendorId
      ? getVendorName(filters.vendorId).then((vendor) => vendor?.name ?? null)
      : Promise.resolve<string | null>(null),
  ]);
  const vendorName = filters.vendorId
    ? (resolvedVendorName ??
      runtime.translations("findingsReport.unknownVendor"))
    : null;
  const generatedDate = new Date();
  const data: FindingsReportData = {
    organizationName: organization.name,
    generatedLabel: summarizeGeneratedDate(runtime, generatedDate),
    generatedDate,
    findings,
    filters: { ...filters, vendorName },
  };

  ensurePdfFontsRegistered();
  return renderToBuffer(
    <FindingsReportDocument
      data={data}
      translations={runtime.translations}
      fontFamily={runtime.fontFamily}
      direction={runtime.direction}
      formatDate={(value) => runtime.formatDate(value)}
    />,
  );
}
