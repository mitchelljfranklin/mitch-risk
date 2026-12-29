import { renderToBuffer } from "@react-pdf/renderer";

import { formatPercent } from "@/lib/utils";
import { type FrameworkPortfolioSummary } from "@/lib/framework-portfolio";
import { type PdfFontFamily } from "@/lib/pdf/fonts";
import { type PdfTranslate } from "@/lib/pdf-i18n";
import { PDF_COLORS } from "@/lib/pdf/theme";
import {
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
  PdfText as Text,
} from "@/lib/pdf/report-kit";
import { createPdfRuntime, summarizeGeneratedDate } from "@/lib/pdf/runtime";

type FrameworkPortfolioReportData = {
  organizationName: string;
  generatedLabel: string;
  generatedDate: Date;
  totalVendorCount: number;
  assessedVendorCount: number;
  frameworks: FrameworkPortfolioSummary[];
  thresholds: { green: number; amber: number };
};

function ragLabel(
  ratio: number | null,
  thresholds: { green: number; amber: number },
  translations: PdfTranslate,
): string {
  if (ratio === null) return translations("framework.ragNone");
  if (ratio >= thresholds.green) return translations("framework.ragGreen");
  if (ratio >= thresholds.amber) return translations("framework.ragAmber");
  return translations("framework.ragRed");
}

function FrameworkPortfolioDocument({
  data,
  translations,
  fontFamily,
  direction,
  formatDate,
}: {
  data: FrameworkPortfolioReportData;
  translations: PdfTranslate;
  fontFamily: PdfFontFamily;
  direction: "ltr" | "rtl";
  formatDate: (value: Date) => string;
}) {
  const totalControls = data.frameworks.reduce(
    (sum, framework) => sum + framework.totalControlCount,
    0,
  );
  const totalMapped = data.frameworks.reduce(
    (sum, framework) => sum + framework.mappedControlCount,
    0,
  );
  const totalGaps = data.frameworks.reduce(
    (sum, framework) => sum + framework.gapControlCount,
    0,
  );
  const totalAssessedControls = data.frameworks.reduce(
    (sum, framework) => sum + framework.assessedControlCount,
    0,
  );

  return (
    <ReportDocument
      title={translations("frameworkPortfolio.title")}
      organizationName={data.organizationName}
    >
      <ReportPage fontFamily={fontFamily} direction={direction}>
        <ReportHeader
          organizationName={data.organizationName}
          title={translations("frameworkPortfolio.title")}
          generatedLabel={data.generatedLabel}
        />
        <ReportStatGrid
          stats={[
            {
              label: translations("frameworkPortfolio.frameworksCount"),
              value: data.frameworks.length,
            },
            {
              label: translations("frameworkPortfolio.vendorsAssessed"),
              value: data.assessedVendorCount,
              note: translations("frameworkPortfolio.vendorCountNote", {
                count: data.assessedVendorCount,
                total: data.totalVendorCount,
              }),
            },
            {
              label: translations("frameworkPortfolio.mappedControls"),
              value: totalMapped,
              note: translations("frameworkPortfolio.controlCountNote", {
                count: totalMapped,
                total: totalControls,
              }),
            },
            {
              label: translations("frameworkPortfolio.gapControls"),
              value: totalGaps,
              color:
                totalGaps > 0
                  ? PDF_COLORS.destructiveText
                  : PDF_COLORS.foreground,
              note: translations(
                "frameworkPortfolio.assessedControlCountNote",
                {
                  count: totalAssessedControls,
                },
              ),
            },
          ]}
        />

        <ReportSection title={translations("frameworkPortfolio.overviewTitle")}>
          <ReportTable
            columns={[
              {
                key: "framework",
                header: translations("frameworkPortfolio.framework"),
                width: "30%",
                render: (framework: FrameworkPortfolioSummary) => (
                  <Text style={{ fontSize: 8.5 }}>
                    {framework.frameworkName}
                  </Text>
                ),
              },
              {
                key: "version",
                header: translations("frameworkPortfolio.version"),
                width: "10%",
                render: (framework: FrameworkPortfolioSummary) => (
                  <Text style={{ fontSize: 8.5 }}>
                    {framework.frameworkVersion}
                  </Text>
                ),
              },
              {
                key: "controls",
                header: translations("frameworkPortfolio.totalControls"),
                width: "10%",
                render: (framework: FrameworkPortfolioSummary) => (
                  <Text style={{ fontSize: 8.5 }}>
                    {framework.totalControlCount}
                  </Text>
                ),
              },
              {
                key: "mapped",
                header: translations("frameworkPortfolio.mappedControls"),
                width: "10%",
                render: (framework: FrameworkPortfolioSummary) => (
                  <Text style={{ fontSize: 8.5 }}>
                    {framework.mappedControlCount}
                  </Text>
                ),
              },
              {
                key: "gaps",
                header: translations("frameworkPortfolio.gapControls"),
                width: "10%",
                render: (framework: FrameworkPortfolioSummary) => (
                  <Text style={{ fontSize: 8.5 }}>
                    {framework.gapControlCount}
                  </Text>
                ),
              },
              {
                key: "assessed",
                header: translations("frameworkPortfolio.assessedControls"),
                width: "12%",
                render: (framework: FrameworkPortfolioSummary) => (
                  <Text style={{ fontSize: 8.5 }}>
                    {framework.assessedControlCount}
                  </Text>
                ),
              },
              {
                key: "compliance",
                header: translations("framework.compliance"),
                width: "18%",
                render: (framework: FrameworkPortfolioSummary) => (
                  <Text
                    style={{
                      fontSize: 8.5,
                      color: scoreColor(framework.ratio, data.thresholds),
                    }}
                  >
                    {framework.ratio !== null
                      ? formatPercent(framework.ratio)
                      : translations("framework.ragNone")}
                  </Text>
                ),
              },
            ]}
            rows={data.frameworks}
            getRowKey={(framework) => framework.frameworkId}
            emptyText={translations("frameworkPortfolio.noFrameworks")}
          />
        </ReportSection>

        <ReportNotes
          translations={translations}
          notes={[
            {
              key: "method",
              text: translations("frameworkPortfolio.noteMethod"),
            },
            {
              key: "gaps",
              text: translations("frameworkPortfolio.noteGaps"),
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

      {data.frameworks.map((framework) => {
        const gapControls = framework.domains.flatMap((domain) =>
          domain.controls.filter((control) => !control.mapped),
        );
        return (
          <ReportPage
            key={framework.frameworkId}
            fontFamily={fontFamily}
            direction={direction}
          >
            <ReportHeader
              organizationName={data.organizationName}
              title={translations("frameworkPortfolio.title")}
              generatedLabel={data.generatedLabel}
            />
            <ReportSection
              title={`${framework.frameworkName}${framework.frameworkVersion ? ` ${framework.frameworkVersion}` : ""}`}
              description={`${translations("frameworkPortfolio.totalControls")}: ${framework.totalControlCount} · ${translations("frameworkPortfolio.assessedControls")}: ${framework.assessedControlCount} · ${translations("frameworkPortfolio.gapControls")}: ${framework.gapControlCount}`}
            >
              <Text
                style={{
                  fontSize: 9.5,
                  fontWeight: "bold",
                  color: PDF_COLORS.foreground,
                  marginBottom: 4,
                }}
              >
                {translations("frameworkPortfolio.domainCompliance")}
              </Text>
              <ReportTable
                columns={[
                  {
                    key: "domain",
                    header: translations("framework.domain"),
                    width: "30%",
                    render: (
                      domain: FrameworkPortfolioSummary["domains"][number],
                    ) => <Text style={{ fontSize: 8.5 }}>{domain.domain}</Text>,
                  },
                  {
                    key: "controls",
                    header: translations("frameworkPortfolio.controls"),
                    width: "11%",
                    render: (
                      domain: FrameworkPortfolioSummary["domains"][number],
                    ) => (
                      <Text style={{ fontSize: 8.5 }}>
                        {domain.controlCount}
                      </Text>
                    ),
                  },
                  {
                    key: "mapped",
                    header: translations("frameworkPortfolio.mappedControls"),
                    width: "12%",
                    render: (
                      domain: FrameworkPortfolioSummary["domains"][number],
                    ) => (
                      <Text style={{ fontSize: 8.5 }}>
                        {domain.mappedControlCount}
                      </Text>
                    ),
                  },
                  {
                    key: "gaps",
                    header: translations("frameworkPortfolio.gapControls"),
                    width: "11%",
                    render: (
                      domain: FrameworkPortfolioSummary["domains"][number],
                    ) => (
                      <Text style={{ fontSize: 8.5 }}>
                        {domain.gapControlCount}
                      </Text>
                    ),
                  },
                  {
                    key: "assessed",
                    header: translations("frameworkPortfolio.assessedControls"),
                    width: "16%",
                    render: (
                      domain: FrameworkPortfolioSummary["domains"][number],
                    ) => (
                      <Text style={{ fontSize: 8.5 }}>
                        {domain.assessedControlCount}
                      </Text>
                    ),
                  },
                  {
                    key: "compliance",
                    header: translations("framework.compliance"),
                    width: "20%",
                    render: (
                      domain: FrameworkPortfolioSummary["domains"][number],
                    ) => (
                      <Text
                        style={{
                          fontSize: 8.5,
                          color: scoreColor(domain.ratio, data.thresholds),
                        }}
                      >
                        {domain.ratio !== null
                          ? formatPercent(domain.ratio)
                          : translations("framework.ragNone")}
                      </Text>
                    ),
                  },
                ]}
                rows={framework.domains}
                getRowKey={(domain) => domain.domain}
                emptyText={translations("frameworkPortfolio.noControls")}
              />
            </ReportSection>

            <ReportSection
              title={translations("frameworkPortfolio.controlCompliance")}
            >
              <ReportTable
                columns={[
                  {
                    key: "code",
                    header: translations("portfolio.control"),
                    width: "11%",
                    render: (
                      control: FrameworkPortfolioSummary["domains"][number]["controls"][number],
                    ) => (
                      <Text style={{ fontSize: 8, fontFamily: "Courier" }}>
                        {control.code}
                      </Text>
                    ),
                  },
                  {
                    key: "control",
                    header: translations("framework.title"),
                    width: "33%",
                    render: (
                      control: FrameworkPortfolioSummary["domains"][number]["controls"][number],
                    ) => <Text style={{ fontSize: 8.5 }}>{control.title}</Text>,
                  },
                  {
                    key: "domain",
                    header: translations("framework.domain"),
                    width: "18%",
                    render: (
                      control: FrameworkPortfolioSummary["domains"][number]["controls"][number],
                    ) => (
                      <Text style={{ fontSize: 7.5, color: PDF_COLORS.muted }}>
                        {control.domain}
                      </Text>
                    ),
                  },
                  {
                    key: "assessed",
                    header: translations("frameworkPortfolio.vendorsAssessed"),
                    width: "14%",
                    render: (
                      control: FrameworkPortfolioSummary["domains"][number]["controls"][number],
                    ) => (
                      <Text style={{ fontSize: 8.5 }}>
                        {control.assessedVendorCount}
                      </Text>
                    ),
                  },
                  {
                    key: "compliance",
                    header: translations("framework.compliance"),
                    width: "12%",
                    render: (
                      control: FrameworkPortfolioSummary["domains"][number]["controls"][number],
                    ) => (
                      <Text
                        style={{
                          fontSize: 8.5,
                          color: scoreColor(control.ratio, data.thresholds),
                        }}
                      >
                        {control.ratio !== null
                          ? formatPercent(control.ratio)
                          : translations("framework.ragNone")}
                      </Text>
                    ),
                  },
                  {
                    key: "status",
                    header: translations("framework.status"),
                    width: "12%",
                    render: (
                      control: FrameworkPortfolioSummary["domains"][number]["controls"][number],
                    ) => (
                      <Text
                        style={{
                          fontSize: 8.5,
                          color:
                            control.ratio === null
                              ? PDF_COLORS.muted
                              : control.ratio >= data.thresholds.green
                                ? PDF_COLORS.ragGreenText
                                : control.ratio >= data.thresholds.amber
                                  ? PDF_COLORS.ragAmberText
                                  : PDF_COLORS.ragRedText,
                        }}
                      >
                        {ragLabel(control.ratio, data.thresholds, translations)}
                      </Text>
                    ),
                  },
                ]}
                rows={framework.domains.flatMap((domain) => domain.controls)}
                getRowKey={(control) => control.id}
                emptyText={translations("frameworkPortfolio.noControls")}
              />
            </ReportSection>

            <ReportSection
              title={translations("frameworkPortfolio.gapControlsTitle")}
            >
              <ReportTable
                columns={[
                  {
                    key: "code",
                    header: translations("portfolio.control"),
                    width: "14%",
                    render: (
                      control: FrameworkPortfolioSummary["domains"][number]["controls"][number],
                    ) => (
                      <Text style={{ fontSize: 8, fontFamily: "Courier" }}>
                        {control.code}
                      </Text>
                    ),
                  },
                  {
                    key: "title",
                    header: translations("framework.title"),
                    width: "58%",
                    render: (
                      control: FrameworkPortfolioSummary["domains"][number]["controls"][number],
                    ) => <Text style={{ fontSize: 8.5 }}>{control.title}</Text>,
                  },
                  {
                    key: "domain",
                    header: translations("framework.domain"),
                    width: "28%",
                    render: (
                      control: FrameworkPortfolioSummary["domains"][number]["controls"][number],
                    ) => (
                      <Text style={{ fontSize: 7.5, color: PDF_COLORS.muted }}>
                        {control.domain}
                      </Text>
                    ),
                  },
                ]}
                rows={gapControls}
                getRowKey={(control) => control.id}
                emptyText={translations("frameworkPortfolio.noGaps")}
              />
            </ReportSection>

            <ReportFooter
              organizationName={data.organizationName}
              translations={translations}
            />
          </ReportPage>
        );
      })}
    </ReportDocument>
  );
}

export async function generateFrameworkPortfolioReportPdf(): Promise<Buffer> {
  const runtime = await createPdfRuntime();
  const { getFrameworkPortfolioReportData } = await import("@/lib/db/reports");
  const { getOrganizationSettings, getScoringSettings } =
    await import("@/lib/settings");

  const [reportData, organization, scoring] = await Promise.all([
    getFrameworkPortfolioReportData(),
    getOrganizationSettings(),
    getScoringSettings(),
  ]);
  const generatedDate = new Date();
  const data: FrameworkPortfolioReportData = {
    organizationName: organization.name,
    generatedLabel: summarizeGeneratedDate(runtime, generatedDate),
    generatedDate,
    totalVendorCount: reportData.totalVendorCount,
    assessedVendorCount: reportData.assessedVendorCount,
    frameworks: reportData.frameworks,
    thresholds: {
      green: scoring.ragThresholds.green,
      amber: scoring.ragThresholds.amber,
    },
  };

  ensurePdfFontsRegistered();
  return renderToBuffer(
    <FrameworkPortfolioDocument
      data={data}
      translations={runtime.translations}
      fontFamily={runtime.fontFamily}
      direction={runtime.direction}
      formatDate={(value) => runtime.formatDate(value)}
    />,
  );
}
