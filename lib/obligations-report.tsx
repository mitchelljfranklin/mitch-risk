import { renderToBuffer } from "@react-pdf/renderer";

import { type UpcomingKeyDate } from "@/lib/db/dashboard";
import { type PdfFontFamily } from "@/lib/pdf/fonts";
import { type PdfTranslate } from "@/lib/pdf-i18n";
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
  relativeDueColor,
  relativeDueLabel,
  PdfText as Text,
} from "@/lib/pdf/report-kit";
import { createPdfRuntime, summarizeGeneratedDate } from "@/lib/pdf/runtime";

type ObligationsReportData = {
  organizationName: string;
  generatedLabel: string;
  generatedDate: Date;
  includeReassessments: boolean;
  certifications: UpcomingKeyDate[];
  contracts: UpcomingKeyDate[];
  reassessments: UpcomingKeyDate[];
};

function ObligationTable({
  items,
  translations,
  formatDate,
  contractLabel,
}: {
  items: UpcomingKeyDate[];
  translations: PdfTranslate;
  formatDate: (value: Date) => string;
  contractLabel?: string;
}) {
  return (
    <ReportTable
      columns={[
        {
          key: "item",
          header: translations("portfolio.item"),
          width: "38%",
          render: (item: UpcomingKeyDate) => (
            <Text style={{ fontSize: 8.5 }}>
              {contractLabel && item.type === "Contract"
                ? contractLabel
                : item.label}
            </Text>
          ),
        },
        {
          key: "vendor",
          header: translations("portfolio.vendor"),
          width: "28%",
          render: (item: UpcomingKeyDate) => (
            <Text style={{ fontSize: 8.5 }}>{item.vendorName}</Text>
          ),
        },
        {
          key: "date",
          header: translations("portfolio.date"),
          width: "19%",
          render: (item: UpcomingKeyDate) => (
            <Text style={{ fontSize: 8.5 }}>{formatDate(item.date)}</Text>
          ),
        },
        {
          key: "status",
          header: translations("framework.status"),
          width: "15%",
          render: (item: UpcomingKeyDate) => (
            <Text
              style={{
                fontSize: 8.5,
                color: relativeDueColor(item.daysUntil),
              }}
            >
              {relativeDueLabel(item.daysUntil, translations)}
            </Text>
          ),
        },
      ]}
      rows={items}
      getRowKey={(item) => `${item.type}-${item.id}`}
      emptyText={translations("portfolio.noObligations")}
    />
  );
}

function ObligationsReportDocument({
  data,
  translations,
  fontFamily,
  direction,
  formatDate,
}: {
  data: ObligationsReportData;
  translations: PdfTranslate;
  fontFamily: PdfFontFamily;
  direction: "ltr" | "rtl";
  formatDate: (value: Date) => string;
}) {
  const stats = [
    {
      label: translations("obligationsReport.certifications"),
      value: data.certifications.length,
    },
    {
      label: translations("obligationsReport.contracts"),
      value: data.contracts.length,
    },
  ];
  if (data.includeReassessments) {
    stats.push({
      label: translations("obligationsReport.reassessments"),
      value: data.reassessments.length,
    });
  }

  return (
    <ReportDocument
      title={translations("obligationsReport.title")}
      organizationName={data.organizationName}
    >
      <ReportPage fontFamily={fontFamily} direction={direction}>
        <ReportHeader
          organizationName={data.organizationName}
          title={translations("obligationsReport.title")}
          generatedLabel={data.generatedLabel}
        />
        <ReportStatGrid stats={stats} />

        <ReportSection title={translations("obligationsReport.certifications")}>
          <ObligationTable
            items={data.certifications}
            translations={translations}
            formatDate={formatDate}
          />
        </ReportSection>

        <ReportSection title={translations("obligationsReport.contracts")}>
          <ObligationTable
            items={data.contracts}
            translations={translations}
            formatDate={formatDate}
            contractLabel={translations("portfolio.contract")}
          />
        </ReportSection>

        {data.includeReassessments ? (
          <ReportSection
            title={translations("obligationsReport.reassessments")}
          >
            <ReportTable
              columns={[
                {
                  key: "assessment",
                  header: translations("portfolio.assessment"),
                  width: "38%",
                  render: (item: UpcomingKeyDate) => (
                    <Text style={{ fontSize: 8.5 }}>{item.label}</Text>
                  ),
                },
                {
                  key: "vendor",
                  header: translations("portfolio.vendor"),
                  width: "28%",
                  render: (item: UpcomingKeyDate) => (
                    <Text style={{ fontSize: 8.5 }}>{item.vendorName}</Text>
                  ),
                },
                {
                  key: "date",
                  header: translations("portfolio.dueDate"),
                  width: "19%",
                  render: (item: UpcomingKeyDate) => (
                    <Text style={{ fontSize: 8.5 }}>
                      {formatDate(item.date)}
                    </Text>
                  ),
                },
                {
                  key: "status",
                  header: translations("framework.status"),
                  width: "15%",
                  render: (item: UpcomingKeyDate) => (
                    <Text
                      style={{
                        fontSize: 8.5,
                        color: relativeDueColor(item.daysUntil),
                      }}
                    >
                      {relativeDueLabel(item.daysUntil, translations)}
                    </Text>
                  ),
                },
              ]}
              rows={data.reassessments}
              getRowKey={(item) => item.id}
              emptyText={translations("obligationsReport.noReassessments")}
            />
          </ReportSection>
        ) : null}

        <ReportNotes
          translations={translations}
          notes={[
            {
              key: "window",
              text: translations("portfolio.noteObligations"),
            },
            ...(data.includeReassessments
              ? [
                  {
                    key: "reassessments",
                    text: translations("obligationsReport.noteReassessments"),
                  },
                ]
              : [
                  {
                    key: "restricted",
                    text: translations(
                      "obligationsReport.reassessmentsRestricted",
                    ),
                  },
                ]),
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

export async function generateObligationsReportPdf(options: {
  includeReassessments: boolean;
}): Promise<Buffer> {
  const runtime = await createPdfRuntime();
  const { getObligationsReportData } = await import("@/lib/db/reports");
  const { getOrganizationSettings } = await import("@/lib/settings");

  const generatedDate = new Date();
  const [reportData, organization] = await Promise.all([
    getObligationsReportData({
      includeReassessments: options.includeReassessments,
      now: generatedDate,
    }),
    getOrganizationSettings(),
  ]);
  const data: ObligationsReportData = {
    organizationName: organization.name,
    generatedLabel: summarizeGeneratedDate(runtime, generatedDate),
    generatedDate,
    includeReassessments: options.includeReassessments,
    certifications: reportData.certifications,
    contracts: reportData.contracts,
    reassessments: reportData.reassessments,
  };

  ensurePdfFontsRegistered();
  return renderToBuffer(
    <ObligationsReportDocument
      data={data}
      translations={runtime.translations}
      fontFamily={runtime.fontFamily}
      direction={runtime.direction}
      formatDate={(value) => runtime.formatDate(value)}
    />,
  );
}
