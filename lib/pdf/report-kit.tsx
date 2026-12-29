import { AsyncLocalStorage } from "node:async_hooks";
import {
  Document,
  Page,
  StyleSheet,
  Text as BaseText,
  View as BaseView,
  renderToBuffer,
} from "@react-pdf/renderer";
import { type ComponentType, type ReactNode } from "react";

import { type PdfTranslate, translateOrRaw } from "@/lib/pdf-i18n";
import { registerPdfFonts, type PdfFontFamily } from "@/lib/pdf/fonts";
import { PDF_COLORS } from "@/lib/pdf/theme";

export type ReportRagThresholds = {
  green: number;
  amber: number;
};

type PdfDirection = "ltr" | "rtl";

const pdfDirectionStorage = new AsyncLocalStorage<PdfDirection>();

export function getCurrentPdfDirection(): PdfDirection {
  return pdfDirectionStorage.getStore() ?? "ltr";
}

export function renderPdfToBuffer(
  document: Parameters<typeof renderToBuffer>[0],
  direction: PdfDirection,
): Promise<Buffer> {
  return pdfDirectionStorage.run(direction, () => renderToBuffer(document));
}

function flattenPdfStyle(style: unknown): Record<string, unknown> | undefined {
  if (!style || typeof style !== "object") return undefined;
  if (Array.isArray(style)) {
    const merged: Record<string, unknown> = {};
    for (const entry of style) {
      const flattened = flattenPdfStyle(entry);
      if (flattened) Object.assign(merged, flattened);
    }
    return merged;
  }
  return style as Record<string, unknown>;
}

export function resolvePdfTextStyle(
  style: unknown,
  direction: PdfDirection,
): unknown {
  if (direction !== "rtl") return style;
  const flattened = flattenPdfStyle(style);
  const override: Record<string, unknown> = { direction: "rtl" };
  if (flattened?.textAlign === "left") override.textAlign = "right";
  else if (flattened?.textAlign === "right") override.textAlign = "left";
  return [style, override];
}

export function resolvePdfViewStyle(
  style: unknown,
  direction: PdfDirection,
): unknown {
  if (direction !== "rtl") return style;
  const flattened = flattenPdfStyle(style);
  const override: Record<string, unknown> = { direction: "rtl" };
  if (flattened?.flexDirection === "row") {
    override.flexDirection = "row-reverse";
  }
  return [style, override];
}

type PdfPrimitiveProps = {
  style?: unknown;
  children?: ReactNode;
  render?: (props: { pageNumber: number; totalPages: number }) => ReactNode;
  [key: string]: unknown;
};

const BaseTextComponent =
  BaseText as unknown as ComponentType<PdfPrimitiveProps>;
const BaseViewComponent =
  BaseView as unknown as ComponentType<PdfPrimitiveProps>;

export function PdfText({ style, ...props }: PdfPrimitiveProps) {
  const direction = getCurrentPdfDirection();
  return (
    <BaseTextComponent
      {...props}
      style={resolvePdfTextStyle(style, direction)}
    />
  );
}

export function PdfView({ style, ...props }: PdfPrimitiveProps) {
  const direction = getCurrentPdfDirection();
  return (
    <BaseViewComponent
      {...props}
      style={resolvePdfViewStyle(style, direction)}
    />
  );
}

const Text = PdfText;
const View = PdfView;

export const reportStyles = StyleSheet.create({
  page: {
    paddingTop: 58,
    paddingBottom: 48,
    paddingHorizontal: 40,
    fontSize: 9.5,
    fontFamily: "Helvetica",
    color: PDF_COLORS.foreground,
  },
  pageHeader: {
    position: "absolute",
    top: 24,
    left: 40,
    right: 40,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderBottom: `1 solid ${PDF_COLORS.border}`,
    paddingBottom: 6,
  },
  pageHeaderBrand: {
    fontSize: 8.5,
    fontWeight: "bold",
    color: PDF_COLORS.foreground,
  },
  pageHeaderMeta: {
    fontSize: 8.5,
    color: PDF_COLORS.muted,
  },
  footer: {
    position: "absolute",
    bottom: 24,
    left: 40,
    right: 40,
    textAlign: "center",
    fontSize: 8,
    color: PDF_COLORS.muted,
  },
  sectionCard: {
    border: `1 solid ${PDF_COLORS.border}`,
    borderRadius: 8,
    padding: 14,
    marginBottom: 12,
    backgroundColor: PDF_COLORS.background,
  },
  cardTitle: {
    fontSize: 11,
    fontWeight: "bold",
    color: PDF_COLORS.foreground,
    marginBottom: 6,
  },
  cardDescription: {
    fontSize: 8.5,
    color: PDF_COLORS.muted,
    marginBottom: 10,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: "bold",
    color: PDF_COLORS.foreground,
    marginBottom: 8,
    borderBottom: `1 solid ${PDF_COLORS.border}`,
    paddingBottom: 4,
  },
  statGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  statBox: {
    width: "48%",
    border: `1 solid ${PDF_COLORS.border}`,
    borderRadius: 8,
    padding: 12,
    marginBottom: 10,
    backgroundColor: PDF_COLORS.surface,
  },
  statLabel: {
    fontSize: 8.5,
    fontWeight: "bold",
    color: PDF_COLORS.muted,
    marginBottom: 5,
  },
  statValue: {
    fontSize: 18,
    fontWeight: "bold",
    color: PDF_COLORS.foreground,
  },
  statNote: {
    fontSize: 8.5,
    color: PDF_COLORS.muted,
    marginTop: 4,
  },
  summaryLine: {
    fontSize: 8.5,
    color: PDF_COLORS.subtle,
    marginTop: 8,
  },
  warningLine: {
    fontSize: 8.5,
    color: PDF_COLORS.destructiveText,
    marginTop: 6,
    fontWeight: "bold",
  },
  noteText: {
    fontSize: 8.5,
    lineHeight: 1.45,
    color: PDF_COLORS.subtle,
    marginBottom: 8,
  },
  breakdownRow: {
    marginBottom: 8,
  },
  breakdownHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 4,
  },
  breakdownLabelRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    marginHorizontal: 2.5,
  },
  breakdownLabel: {
    fontSize: 9,
    fontWeight: "bold",
    color: PDF_COLORS.foreground,
  },
  breakdownValue: {
    fontSize: 8.5,
    color: PDF_COLORS.muted,
  },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: PDF_COLORS.border,
    overflow: "hidden",
  },
  progressFill: {
    height: 6,
    borderRadius: 3,
  },
  tableHeader: {
    flexDirection: "row",
    alignItems: "center",
    borderBottom: `2 solid ${PDF_COLORS.borderStrong}`,
    backgroundColor: PDF_COLORS.surface,
    paddingVertical: 5,
    paddingHorizontal: 4,
  },
  tableRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    borderBottom: `1 solid ${PDF_COLORS.border}`,
    paddingVertical: 5,
    paddingHorizontal: 4,
  },
  tableCell: {
    paddingHorizontal: 2,
  },
  tableLabel: {
    fontSize: 8,
    fontWeight: "bold",
    color: PDF_COLORS.subtle,
  },
  tableText: {
    fontSize: 8.5,
    color: PDF_COLORS.foreground,
  },
  tableTextMuted: {
    fontSize: 8,
    color: PDF_COLORS.muted,
  },
  tableCode: {
    fontSize: 8,
    color: PDF_COLORS.foreground,
    fontFamily: "Courier",
  },
  emptyText: {
    fontSize: 9,
    color: PDF_COLORS.muted,
    paddingVertical: 4,
  },
  detailGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  detailItem: {
    width: "50%",
    paddingHorizontal: 4,
    marginBottom: 8,
  },
  detailItemFull: {
    width: "100%",
    marginBottom: 8,
  },
  detailLabel: {
    fontSize: 8,
    fontWeight: "bold",
    color: PDF_COLORS.muted,
    marginBottom: 2,
  },
  detailValue: {
    fontSize: 9,
    color: PDF_COLORS.foreground,
    lineHeight: 1.35,
  },
  chip: {
    fontSize: 7.5,
    backgroundColor: PDF_COLORS.surface,
    border: `1 solid ${PDF_COLORS.border}`,
    borderRadius: 3,
    paddingHorizontal: 4,
    paddingVertical: 2,
    marginHorizontal: 1.5,
    marginBottom: 3,
  },
  twoColumn: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  halfColumn: {
    width: "48.5%",
  },
});

export function reportDocumentMetadata({
  title,
  organizationName,
}: {
  title: string;
  organizationName: string;
}) {
  return {
    title: `${organizationName} — ${title}`,
    author: organizationName,
    subject: title,
    creator: organizationName,
    producer: organizationName,
  };
}

export function ReportDocument({
  title,
  organizationName,
  children,
}: {
  title: string;
  organizationName: string;
  children: ReactNode;
}) {
  return (
    <Document {...reportDocumentMetadata({ title, organizationName })}>
      {children}
    </Document>
  );
}

export function ReportPage({
  fontFamily,
  direction,
  children,
}: {
  fontFamily: PdfFontFamily;
  direction: "ltr" | "rtl";
  children: ReactNode;
}) {
  return (
    <Page
      size="A4"
      style={[
        reportStyles.page,
        { fontFamily, ...(direction === "rtl" ? { direction: "rtl" } : {}) },
      ]}
    >
      {children}
    </Page>
  );
}

export function ReportHeader({
  organizationName,
  title,
  generatedLabel,
}: {
  organizationName: string;
  title: string;
  generatedLabel: string;
}) {
  return (
    <View style={reportStyles.pageHeader} fixed>
      <Text style={reportStyles.pageHeaderBrand}>
        {organizationName} · {title}
      </Text>
      <Text style={reportStyles.pageHeaderMeta}>{generatedLabel}</Text>
    </View>
  );
}

export function ReportFooter({
  organizationName,
  translations,
}: {
  organizationName: string;
  translations: PdfTranslate;
}) {
  return (
    <Text
      style={reportStyles.footer}
      render={({ pageNumber, totalPages }) =>
        `${organizationName} · ${translations("common.pageOf", {
          page: pageNumber,
          total: totalPages,
        })}`
      }
      fixed
    />
  );
}

export function ReportSection({
  title,
  description,
  children,
  wrap,
}: {
  title?: string;
  description?: string;
  children: ReactNode;
  wrap?: boolean;
}) {
  return (
    <View style={reportStyles.sectionCard} wrap={wrap}>
      {title ? <Text style={reportStyles.cardTitle}>{title}</Text> : null}
      {description ? (
        <Text style={reportStyles.cardDescription}>{description}</Text>
      ) : null}
      {children}
    </View>
  );
}

export type ReportStat = {
  label: string;
  value: string | number;
  color?: string;
  note?: string;
};

export function ReportStatGrid({ stats }: { stats: ReportStat[] }) {
  return (
    <View style={reportStyles.statGrid}>
      {stats.map((stat) => (
        <View key={stat.label} style={reportStyles.statBox} wrap={false}>
          <Text style={reportStyles.statLabel}>{stat.label}</Text>
          <Text
            style={[
              reportStyles.statValue,
              stat.color ? { color: stat.color } : undefined,
            ]}
          >
            {stat.value}
          </Text>
          {stat.note ? (
            <Text style={reportStyles.statNote}>{stat.note}</Text>
          ) : null}
        </View>
      ))}
    </View>
  );
}

export type ReportTableColumn<Row> = {
  key: string;
  header: string;
  width: string;
  render: (row: Row) => ReactNode;
};

export function ReportTable<Row>({
  columns,
  rows,
  getRowKey,
  emptyText,
}: {
  columns: ReportTableColumn<Row>[];
  rows: Row[];
  getRowKey: (row: Row) => string;
  emptyText: string;
}) {
  if (rows.length === 0) {
    return <Text style={reportStyles.emptyText}>{emptyText}</Text>;
  }
  return (
    <>
      <View style={reportStyles.tableHeader} minPresenceAhead={40}>
        {columns.map((column) => (
          <Text
            key={column.key}
            style={[reportStyles.tableCell, { width: column.width }]}
          >
            <Text style={reportStyles.tableLabel}>{column.header}</Text>
          </Text>
        ))}
      </View>
      {rows.map((row) => (
        <View key={getRowKey(row)} style={reportStyles.tableRow} wrap={false}>
          {columns.map((column) => (
            <View
              key={column.key}
              style={[reportStyles.tableCell, { width: column.width }]}
            >
              {column.render(row)}
            </View>
          ))}
        </View>
      ))}
    </>
  );
}

export function ReportBreakdownRow({
  label,
  value,
  ratio,
  color,
}: {
  label: string;
  value: string;
  ratio: number;
  color: string;
}) {
  const width = `${Math.max(0, Math.min(100, ratio * 100))}%` as const;
  return (
    <View style={reportStyles.breakdownRow} wrap={false}>
      <View style={reportStyles.breakdownHeader}>
        <View style={reportStyles.breakdownLabelRow}>
          <View style={[reportStyles.dot, { backgroundColor: color }]} />
          <Text style={reportStyles.breakdownLabel}>{label}</Text>
        </View>
        <Text style={reportStyles.breakdownValue}>{value}</Text>
      </View>
      <View style={reportStyles.progressTrack}>
        <View
          style={[reportStyles.progressFill, { width, backgroundColor: color }]}
        />
      </View>
    </View>
  );
}

export function ReportDetails({
  items,
}: {
  items: { key: string; label: string; value: string; fullWidth?: boolean }[];
}) {
  return (
    <View style={reportStyles.detailGrid}>
      {items.map((item) => (
        <View
          key={item.key}
          style={
            item.fullWidth
              ? reportStyles.detailItemFull
              : reportStyles.detailItem
          }
        >
          <Text style={reportStyles.detailLabel}>{item.label}</Text>
          <Text style={reportStyles.detailValue}>{item.value}</Text>
        </View>
      ))}
    </View>
  );
}

export function ReportNotes({
  translations,
  notes,
}: {
  translations: PdfTranslate;
  notes: { key: string; text: string }[];
}) {
  return (
    <ReportSection title={translations("portfolio.notesTitle")}>
      {notes.map((note) => (
        <Text key={note.key} style={reportStyles.noteText}>
          {note.text}
        </Text>
      ))}
    </ReportSection>
  );
}

export function scoreColor(
  score: number | null,
  thresholds: ReportRagThresholds,
): string {
  if (score === null) return PDF_COLORS.muted;
  if (score >= thresholds.green) return PDF_COLORS.ragGreenText;
  if (score >= thresholds.amber) return PDF_COLORS.ragAmberText;
  return PDF_COLORS.ragRedText;
}

export function severityTextColor(severity: string): string {
  if (severity === "CRITICAL") return PDF_COLORS.ragRedText;
  if (severity === "HIGH") return PDF_COLORS.ragAmberText;
  if (severity === "MEDIUM") return PDF_COLORS.ragBlueText;
  return PDF_COLORS.ragGreenText;
}

export function complianceTextColor(isCompliant: boolean | null): string {
  if (isCompliant === true) return PDF_COLORS.ragGreenText;
  if (isCompliant === false) return PDF_COLORS.ragRedText;
  return PDF_COLORS.muted;
}

export function percentOf(count: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((count / total) * 100);
}

export function translateTier(
  translations: PdfTranslate,
  tier: string | null,
): string {
  if (!tier) return translations("common.none");
  return translateOrRaw(translations, `tiers.${tier}`, tier);
}

export function translateStatus(
  translations: PdfTranslate,
  status: string,
): string {
  return translateOrRaw(translations, `statuses.${status}`, status);
}

export function relativeDueLabel(
  daysUntil: number,
  translations: PdfTranslate,
): string {
  if (daysUntil < 0) {
    return translations("portfolio.daysOverdue", {
      count: Math.abs(daysUntil),
    });
  }
  if (daysUntil === 0) return translations("portfolio.today");
  return translations("portfolio.inDays", { count: daysUntil });
}

export function relativeDueColor(daysUntil: number): string {
  if (daysUntil < 0) return PDF_COLORS.destructiveText;
  if (daysUntil === 0) return PDF_COLORS.warningText;
  return PDF_COLORS.muted;
}

export function ensurePdfFontsRegistered(): void {
  registerPdfFonts();
}
