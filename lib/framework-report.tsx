import { renderToBuffer } from "@react-pdf/renderer";

import { formatPercent } from "@/lib/utils";
import { type PdfFontFamily } from "@/lib/pdf/fonts";
import { type PdfTranslate } from "@/lib/pdf-i18n";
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
  scoreColor,
  translateTier,
  PdfText as Text,
} from "@/lib/pdf/report-kit";
import { PDF_COLORS } from "@/lib/pdf/theme";
import { createPdfRuntime, summarizeGeneratedDate } from "@/lib/pdf/runtime";

type RagThresholds = { green: number; amber: number };

type FrameworkReportData = {
  organizationName: string;
  generatedLabel: string;
  generatedDate: Date;
  vendorName: string;
  vendorContact: string;
  vendorTier: string | null;
  frameworkName: string;
  frameworkVersion: string;
  frameworkRatio: number | null;
  totalControlCount: number;
  assessedControlCount: number;
  latestAssessmentTitle: string | null;
  latestAssessmentDate: Date | null;
  ragThresholds: RagThresholds;
  domains: {
    domain: string;
    current: number;
    currentRatio: number;
    controlCount: number;
    previous: number | null;
  }[];
  controls: {
    domain: string;
    code: string;
    title: string;
    complianceRatio: number;
    rag: "green" | "amber" | "red" | "none";
  }[];
};

function changeColor(change: number | null): string {
  if (change === null) return PDF_COLORS.muted;
  if (change > 0) return PDF_COLORS.ragGreenText;
  if (change < 0) return PDF_COLORS.ragRedText;
  return PDF_COLORS.muted;
}

function ragTextColor(rag: "green" | "amber" | "red" | "none"): string {
  switch (rag) {
    case "green":
      return PDF_COLORS.ragGreenText;
    case "amber":
      return PDF_COLORS.ragAmberText;
    case "red":
      return PDF_COLORS.ragRedText;
    default:
      return PDF_COLORS.muted;
  }
}

function ragLabel(
  translations: PdfTranslate,
  rag: "green" | "amber" | "red" | "none",
): string {
  switch (rag) {
    case "green":
      return translations("framework.ragGreen");
    case "amber":
      return translations("framework.ragAmber");
    case "red":
      return translations("framework.ragRed");
    default:
      return translations("framework.ragNone");
  }
}

function changeLabel(
  change: number | null,
  translations: PdfTranslate,
): string {
  if (change === null) return translations("common.none");
  if (change > 0) return `+${change}%`;
  return `${change}%`;
}

function FrameworkReportDocument({
  data,
  translations,
  fontFamily,
  direction,
  formatDate,
}: {
  data: FrameworkReportData;
  translations: PdfTranslate;
  fontFamily: PdfFontFamily;
  direction: "ltr" | "rtl";
  formatDate: (value: Date) => string;
}) {
  const none = translations("common.none");
  const controlsByDomain = new Map<string, typeof data.controls>();
  for (const control of data.controls) {
    const domainControls = controlsByDomain.get(control.domain) ?? [];
    domainControls.push(control);
    controlsByDomain.set(control.domain, domainControls);
  }

  const complianceTitle = translations("framework.complianceReport", {
    frameworkName: data.frameworkName,
    version: data.frameworkVersion,
  });

  return (
    <ReportDocument
      title={complianceTitle}
      organizationName={data.organizationName}
    >
      <ReportPage fontFamily={fontFamily} direction={direction}>
        <ReportHeader
          organizationName={data.organizationName}
          title={complianceTitle}
          generatedLabel={data.generatedLabel}
        />
        <ReportSection title={data.vendorName}>
          <ReportDetails
            items={[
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
                key: "version",
                label: translations("frameworkPortfolio.version"),
                value: data.frameworkVersion,
              },
              {
                key: "assessment",
                label: translations("portfolio.assessment"),
                value: data.latestAssessmentTitle ?? none,
              },
              {
                key: "lastAssessed",
                label: translations("portfolio.lastAssessed"),
                value: data.latestAssessmentDate
                  ? formatDate(data.latestAssessmentDate)
                  : none,
              },
            ]}
          />
        </ReportSection>

        <ReportSection title={translations("framework.summary")}>
          <ReportStatGrid
            stats={[
              {
                label: translations("framework.compliance"),
                value:
                  data.frameworkRatio !== null
                    ? formatPercent(data.frameworkRatio)
                    : translations("common.notScored"),
                color: scoreColor(data.frameworkRatio, data.ragThresholds),
              },
              {
                label: translations("framework.domainsAssessed"),
                value: data.domains.length,
              },
              {
                label: translations("vendorReport.controls"),
                value: data.totalControlCount,
              },
              {
                label: translations("frameworkPortfolio.assessedControls"),
                value: data.assessedControlCount,
              },
            ]}
          />
        </ReportSection>

        {data.domains.length > 0 ? (
          <ReportSection title={translations("framework.domainCompliance")}>
            <ReportTable
              columns={[
                {
                  key: "domain",
                  header: translations("framework.domain"),
                  width: "35%",
                  render: (domain: FrameworkReportData["domains"][number]) => (
                    <Text style={{ fontSize: 8.5 }}>{domain.domain}</Text>
                  ),
                },
                {
                  key: "controls",
                  header: translations("vendorReport.controls"),
                  width: "15%",
                  render: (domain: FrameworkReportData["domains"][number]) => (
                    <Text style={{ fontSize: 8.5 }}>{domain.controlCount}</Text>
                  ),
                },
                {
                  key: "current",
                  header: translations("framework.current"),
                  width: "18%",
                  render: (domain: FrameworkReportData["domains"][number]) => (
                    <Text
                      style={{
                        fontSize: 8.5,
                        color: scoreColor(
                          domain.currentRatio,
                          data.ragThresholds,
                        ),
                      }}
                    >
                      {`${domain.current}%`}
                    </Text>
                  ),
                },
                {
                  key: "previous",
                  header: translations("framework.previous"),
                  width: "18%",
                  render: (domain: FrameworkReportData["domains"][number]) => (
                    <Text style={{ fontSize: 8.5, color: PDF_COLORS.muted }}>
                      {domain.previous === null ? none : `${domain.previous}%`}
                    </Text>
                  ),
                },
                {
                  key: "change",
                  header: translations("framework.change"),
                  width: "14%",
                  render: (domain: FrameworkReportData["domains"][number]) => {
                    const change =
                      domain.previous === null
                        ? null
                        : domain.current - domain.previous;
                    return (
                      <Text
                        style={{
                          fontSize: 8.5,
                          color: changeColor(change),
                        }}
                      >
                        {changeLabel(change, translations)}
                      </Text>
                    );
                  },
                },
              ]}
              rows={data.domains}
              getRowKey={(domain) => domain.domain}
              emptyText={none}
            />
          </ReportSection>
        ) : null}

        {data.controls.length > 0 ? (
          <ReportSection title={translations("framework.controlHeatmap")}>
            {[...controlsByDomain.entries()].map(
              ([domain, controlsForDomain]) => (
                <ReportSection key={domain} title={domain}>
                  <ReportTable
                    columns={[
                      {
                        key: "code",
                        header: translations("framework.control"),
                        width: "14%",
                        render: (
                          control: FrameworkReportData["controls"][number],
                        ) => (
                          <Text
                            style={{
                              fontSize: 8,
                              fontFamily: "Courier",
                            }}
                          >
                            {control.code}
                          </Text>
                        ),
                      },
                      {
                        key: "title",
                        header: translations("framework.title"),
                        width: "56%",
                        render: (
                          control: FrameworkReportData["controls"][number],
                        ) => (
                          <Text style={{ fontSize: 8.5 }}>{control.title}</Text>
                        ),
                      },
                      {
                        key: "compliance",
                        header: translations("framework.compliance"),
                        width: "15%",
                        render: (
                          control: FrameworkReportData["controls"][number],
                        ) => (
                          <Text
                            style={{
                              fontSize: 8.5,
                              color: ragTextColor(control.rag),
                            }}
                          >
                            {control.rag === "none"
                              ? none
                              : formatPercent(control.complianceRatio)}
                          </Text>
                        ),
                      },
                      {
                        key: "status",
                        header: translations("framework.status"),
                        width: "15%",
                        render: (
                          control: FrameworkReportData["controls"][number],
                        ) => (
                          <Text
                            style={{
                              fontSize: 8.5,
                              color: ragTextColor(control.rag),
                            }}
                          >
                            {ragLabel(translations, control.rag)}
                          </Text>
                        ),
                      },
                    ]}
                    rows={controlsForDomain}
                    getRowKey={(control) => control.code}
                    emptyText={none}
                  />
                </ReportSection>
              ),
            )}
          </ReportSection>
        ) : null}

        <ReportNotes
          translations={translations}
          notes={[
            {
              key: "method",
              text: translations("frameworkPortfolio.noteMethod"),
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

export async function generateFrameworkReportPdf(
  vendorId: string,
  frameworkId: string,
): Promise<Buffer | null> {
  const runtime = await createPdfRuntime();
  const { getVendor } = await import("@/lib/db/vendors");
  const { getFramework } = await import("@/lib/db/frameworks");
  const {
    getVendorHeatmap,
    getVendorDomainRadar,
    getVendorFrameworkSummaries,
  } = await import("@/lib/db/compliance");
  const { getOrganizationSettings, getScoringSettings } =
    await import("@/lib/settings");

  const [vendor, framework, organization, scoring] = await Promise.all([
    getVendor(vendorId),
    getFramework(frameworkId),
    getOrganizationSettings(),
    getScoringSettings(),
  ]);
  if (!vendor || !framework) {
    return null;
  }

  const [controls, radar, summaries] = await Promise.all([
    getVendorHeatmap(vendorId, frameworkId),
    getVendorDomainRadar(vendorId, frameworkId),
    getVendorFrameworkSummaries(vendorId, [framework]),
  ]);
  const summary = summaries[0];

  const generatedDate = new Date();
  const data: FrameworkReportData = {
    organizationName: organization.name,
    generatedLabel: summarizeGeneratedDate(runtime, generatedDate),
    generatedDate,
    vendorName: vendor.name,
    vendorContact: vendor.contactEmail,
    vendorTier: vendor.tier,
    frameworkName: framework.name,
    frameworkVersion: framework.version,
    frameworkRatio: summary?.ratio ?? null,
    totalControlCount: summary?.totalControlCount ?? controls.length,
    assessedControlCount:
      summary?.assessedControlCount ??
      controls.filter((control) => control.rag !== "none").length,
    latestAssessmentTitle: summary?.assessment?.title ?? null,
    latestAssessmentDate: summary?.assessment?.date ?? null,
    ragThresholds: scoring.ragThresholds,
    domains: radar.domains.map((domain) => ({
      domain: domain.domain,
      current: domain.current,
      currentRatio: domain.currentRatio,
      controlCount: domain.controlCount,
      previous: domain.previous,
    })),
    controls: controls.map((control) => ({
      domain: control.domain,
      code: control.code,
      title: control.title,
      complianceRatio: control.complianceRatio,
      rag: control.rag,
    })),
  };

  return renderToBuffer(
    <FrameworkReportDocument
      data={data}
      translations={runtime.translations}
      fontFamily={runtime.fontFamily}
      direction={runtime.direction}
      formatDate={(value) => runtime.formatDate(value)}
    />,
  );
}
