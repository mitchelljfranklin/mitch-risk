import {
  Document,
  Page,
  StyleSheet,
  renderToBuffer,
} from "@react-pdf/renderer";
import { formatPercent } from "@/lib/utils";
import { summarizeAttention, type AttentionCounts } from "@/lib/attention";
import { type Locale } from "@/lib/i18n/config";
import { type PdfFontFamily } from "@/lib/pdf/fonts";
import {
  PdfDirectionProvider,
  PdfText as Text,
  PdfView as View,
  reportDocumentMetadata,
} from "@/lib/pdf/report-kit";
import { ASSESSMENT_STATUS_PDF_COLORS, PDF_COLORS } from "@/lib/pdf/theme";
import {
  createPdfRuntime,
  createPdfRuntimeForLocale,
  type PdfRuntime,
} from "@/lib/pdf/runtime";
import {
  type PdfFormatter,
  type PdfTranslate,
  translateOrRaw,
} from "@/lib/pdf-i18n";

type RagThresholds = {
  green: number;
  amber: number;
};

type RagThresholdDisplay = RagThresholds & {
  greenPercent: number;
  amberPercent: number;
};

type ScoreDistribution = {
  green: number;
  amber: number;
  red: number;
  unscored: number;
};

type FindingSeverity = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";

type FindingSummaryLike = {
  open: number;
  remediated: number;
  riskAccepted: number;
  openBySeverity: Record<FindingSeverity, number>;
};

type CoverageLike = {
  totalVendors: number;
  assessedInLast12Months: number;
  notAssessedInLast12Months: number;
  neverAssessed: number;
  mappedToFramework: number;
};

type ObligationLike = {
  id: string;
  type: "Certification" | "Contract";
  label: string;
  vendorName: string;
  date: Date;
  daysUntil: number;
};

type ReassessmentLike = {
  id: string;
  label: string;
  vendorName: string;
  date: Date;
  daysUntil: number;
};

type OpenFindingsByVendor = Record<string, { openCount: number }>;

type PortfolioPdfData = {
  organizationName: string;
  generatedDate: string;
  ragThresholds: RagThresholdDisplay;
  vendorCount: number;
  averageScore: number | null;
  needsAttention: number;
  needsAttentionBreakdown: AttentionCounts;
  showFailedEmails: boolean;
  submittedAwaitingReview: number;
  scoreDistribution: ScoreDistribution;
  findings: {
    open: number;
    remediated: number;
    riskAccepted: number;
    openBySeverity: Record<FindingSeverity, number>;
  };
  coverage: CoverageLike;
  riskByTier: {
    tier: string;
    green: number;
    amber: number;
    red: number;
    unscored: number;
    total: number;
  }[];
  assessmentStatuses: { key: string; count: number }[];
  totalAssessments: number;
  overdueAssessments: number;
  needsAttentionDetails: {
    overdue: {
      vendorName: string;
      overdueCount: number;
      mostOverdueDate: Date | null;
    }[];
    belowThreshold: { vendorName: string; score: number | null }[];
  };
  vendors: {
    id: string;
    name: string;
    tier: string | null;
    overallScore: number | null;
    lastAssessedAt: Date | null;
    assessmentCount: number;
    overdueCount: number;
    openFindings: number;
  }[];
  reassessments: ReassessmentLike[];
  topControls: {
    code: string;
    title: string;
    vendorCount: number;
    frameworkName: string | null;
    frameworkVersion: string | null;
    domain: string | null;
  }[];
  obligations: ObligationLike[];
};

const ASSESSMENT_STATUS_KEYS = [
  "DRAFT",
  "SENT",
  "IN_PROGRESS",
  "SUBMITTED",
  "UNDER_REVIEW",
  "COMPLETED",
] as const;

const TIER_LABELS: Record<string, string> = {
  CRITICAL: "Critical",
  HIGH: "High",
  MEDIUM: "Medium",
  LOW: "Low",
  Unspecified: "Unspecified",
};

const styles = StyleSheet.create({
  page: {
    paddingTop: 58,
    paddingBottom: 48,
    paddingHorizontal: 40,
    fontSize: 9.5,
    fontFamily: "Helvetica",
    color: PDF_COLORS.foreground,
  },
  coverPage: {
    padding: 40,
    fontSize: 10,
    fontFamily: "Helvetica",
    color: PDF_COLORS.foreground,
    justifyContent: "center",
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
  coverAccent: {
    width: 48,
    height: 4,
    borderRadius: 2,
    backgroundColor: PDF_COLORS.primary,
    alignSelf: "center",
    marginBottom: 18,
  },
  orgName: {
    fontSize: 13,
    color: PDF_COLORS.muted,
    textAlign: "center",
    marginBottom: 8,
  },
  coverTitle: {
    fontSize: 26,
    fontWeight: "bold",
    color: PDF_COLORS.foreground,
    textAlign: "center",
    marginBottom: 8,
  },
  coverSubtitle: {
    fontSize: 11,
    color: PDF_COLORS.subtle,
    textAlign: "center",
    marginBottom: 28,
  },
  coverThresholds: {
    fontSize: 9,
    color: PDF_COLORS.muted,
    textAlign: "center",
    marginTop: 10,
  },
  statGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    marginTop: 4,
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
  sectionCard: {
    border: `1 solid ${PDF_COLORS.border}`,
    borderRadius: 8,
    padding: 14,
    marginBottom: 12,
    backgroundColor: PDF_COLORS.background,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: "bold",
    color: PDF_COLORS.foreground,
    marginBottom: 8,
    borderBottom: `1 solid ${PDF_COLORS.border}`,
    paddingBottom: 4,
  },
  cardTitle: {
    fontSize: 11,
    fontWeight: "bold",
    color: PDF_COLORS.foreground,
    marginBottom: 2,
  },
  cardDescription: {
    fontSize: 8.5,
    color: PDF_COLORS.muted,
    marginBottom: 10,
  },
  summaryLine: {
    fontSize: 8.5,
    color: PDF_COLORS.subtle,
    marginTop: 8,
  },
  summaryRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    fontSize: 9,
    color: PDF_COLORS.foreground,
    marginTop: 5,
  },
  warningLine: {
    fontSize: 8.5,
    color: PDF_COLORS.destructiveText,
    marginTop: 6,
    fontWeight: "bold",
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
  stackedTrack: {
    height: 10,
    borderRadius: 5,
    backgroundColor: PDF_COLORS.border,
    flexDirection: "row",
    overflow: "hidden",
    marginBottom: 10,
  },
  stackedSegment: {
    height: 10,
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
  emptyText: {
    fontSize: 9,
    color: PDF_COLORS.muted,
    paddingVertical: 4,
  },
  colVendor: { width: "25%", fontSize: 8.5 },
  colTier: { width: "11%", fontSize: 8.5 },
  colScore: { width: "9%", fontSize: 8.5 },
  colLastAssessed: { width: "18%", fontSize: 8.5 },
  colAssessmentCount: { width: "12%", fontSize: 8.5 },
  colOpenFindings: { width: "13%", fontSize: 8.5 },
  colOverdue: { width: "12%", fontSize: 8.5 },
  colControlCode: { width: "11%", fontSize: 8.5, fontFamily: "Courier" },
  colControlTitle: { width: "43%", fontSize: 8.5 },
  colControlFramework: { width: "26%", fontSize: 8.5 },
  colControlAffected: { width: "20%", fontSize: 8.5 },
  colOverdueVendor: { width: "46%", fontSize: 8.5 },
  colOverdueCount: { width: "22%", fontSize: 8.5 },
  colOldestDue: { width: "32%", fontSize: 8.5 },
  colThresholdVendor: { width: "72%", fontSize: 8.5 },
  colThresholdScore: { width: "28%", fontSize: 8.5 },
  colReassessmentVendor: { width: "28%", fontSize: 8.5 },
  colReassessmentTitle: { width: "34%", fontSize: 8.5 },
  colReassessmentDate: { width: "20%", fontSize: 8.5 },
  colReassessmentStatus: { width: "18%", fontSize: 8.5 },
  colTierName: { width: "25%", fontSize: 8.5 },
  colRagCount: { width: "13%", fontSize: 8.5 },
  colTierTotal: { width: "23%", fontSize: 8.5 },
  colObligationItem: { width: "32%", fontSize: 8.5 },
  colObligationVendor: { width: "28%", fontSize: 8.5 },
  colObligationDate: { width: "20%", fontSize: 8.5 },
  colObligationStatus: { width: "20%", fontSize: 8.5 },
  colRegisterVendor: { width: "70%", fontSize: 8.5 },
  colRegisterTier: { width: "30%", fontSize: 8.5 },
  noteText: {
    fontSize: 8.5,
    lineHeight: 1.45,
    color: PDF_COLORS.subtle,
    marginBottom: 8,
  },
});

function percentOf(count: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((count / total) * 100);
}

function scoreColor(
  score: number | null,
  ragThresholds: RagThresholds,
): string {
  if (score === null) return PDF_COLORS.muted;
  if (score >= ragThresholds.green) return PDF_COLORS.ragGreenText;
  if (score >= ragThresholds.amber) return PDF_COLORS.ragAmberText;
  return PDF_COLORS.ragRedText;
}

function relativeDueLabel(
  daysUntil: number,
  translations: PdfTranslate,
): string {
  if (daysUntil < 0) {
    return translations("portfolio.daysOverdue", {
      count: Math.abs(daysUntil),
    });
  }
  if (daysUntil === 0) {
    return translations("portfolio.today");
  }
  return translations("portfolio.inDays", { count: daysUntil });
}

function relativeDueColor(daysUntil: number): string {
  if (daysUntil < 0) return PDF_COLORS.destructiveText;
  if (daysUntil === 0) return PDF_COLORS.warningText;
  return PDF_COLORS.muted;
}

function formatGeneratedDate(
  data: PortfolioPdfData,
  dateFormatter: PdfFormatter,
  translations: PdfTranslate,
): string {
  return translations("common.generated", {
    date: dateFormatter.dateTime(new Date(data.generatedDate), {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    }),
  });
}

function PageHeader({
  data,
  translations,
  dateFormatter,
}: {
  data: PortfolioPdfData;
  translations: PdfTranslate;
  dateFormatter: PdfFormatter;
}) {
  return (
    <View style={styles.pageHeader} fixed>
      <Text style={styles.pageHeaderBrand}>
        {data.organizationName} · {translations("portfolio.title")}
      </Text>
      <Text style={styles.pageHeaderMeta}>
        {formatGeneratedDate(data, dateFormatter, translations)}
      </Text>
    </View>
  );
}

function PageFooter({
  data,
  translations,
}: {
  data: PortfolioPdfData;
  translations: PdfTranslate;
}) {
  return (
    <Text
      style={styles.footer}
      render={({ pageNumber, totalPages }) =>
        `${data.organizationName} · ${translations("common.pageOf", {
          page: pageNumber,
          total: totalPages,
        })}`
      }
      fixed
    />
  );
}

function SummaryStats({
  data,
  translations,
  includeAssessmentData,
}: {
  data: PortfolioPdfData;
  translations: PdfTranslate;
  includeAssessmentData: boolean;
}) {
  const criticalOpen = data.findings.openBySeverity.CRITICAL;
  const vendorStat = (
    <View style={styles.statBox}>
      <Text style={styles.statLabel}>{translations("portfolio.vendors")}</Text>
      <Text style={styles.statValue}>{data.vendorCount}</Text>
    </View>
  );
  if (!includeAssessmentData) {
    return (
      <View style={styles.statGrid}>
        {vendorStat}
        <View style={styles.statBox}>
          <Text style={styles.statLabel}>
            {translations("portfolio.certificatesContracts")}
          </Text>
          <Text style={styles.statValue}>{data.obligations.length}</Text>
          <Text style={styles.statNote}>
            {translations("portfolio.certificatesContractsWindow")}
          </Text>
        </View>
      </View>
    );
  }
  return (
    <View style={styles.statGrid}>
      {vendorStat}
      <View style={styles.statBox}>
        <Text style={styles.statLabel}>
          {translations("portfolio.averageScore")}
        </Text>
        <Text
          style={[
            styles.statValue,
            { color: scoreColor(data.averageScore, data.ragThresholds) },
          ]}
        >
          {data.averageScore !== null
            ? formatPercent(data.averageScore)
            : translations("common.notScored")}
        </Text>
      </View>
      <View style={styles.statBox}>
        <Text style={styles.statLabel}>
          {translations("portfolio.openFindings")}
        </Text>
        <Text
          style={[
            styles.statValue,
            {
              color:
                data.findings.open > 0
                  ? PDF_COLORS.warningText
                  : PDF_COLORS.foreground,
            },
          ]}
        >
          {data.findings.open}
        </Text>
        <Text style={styles.statNote}>
          {translations("portfolio.criticalOpen", { count: criticalOpen })}
        </Text>
      </View>
      <View style={styles.statBox}>
        <Text style={styles.statLabel}>
          {translations("portfolio.needsAttention")}
        </Text>
        <Text style={[styles.statValue, { color: PDF_COLORS.warningText }]}>
          {data.needsAttention}
        </Text>
        <Text style={styles.statNote}>
          {translations("portfolio.overdueCount", {
            count: data.overdueAssessments,
          })}
        </Text>
      </View>
    </View>
  );
}

function StackedBar({
  segments,
}: {
  segments: { key: string; value: number; color: string }[];
}) {
  const total = segments.reduce((sum, segment) => sum + segment.value, 0);
  if (total <= 0) {
    return <View style={styles.stackedTrack} />;
  }
  return (
    <View style={styles.stackedTrack}>
      {segments
        .filter((segment) => segment.value > 0)
        .map((segment) => (
          <View
            key={segment.key}
            style={[
              styles.stackedSegment,
              {
                width: `${(segment.value / total) * 100}%`,
                backgroundColor: segment.color,
              },
            ]}
          />
        ))}
    </View>
  );
}

function BreakdownRow({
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
    <View style={styles.breakdownRow} wrap={false}>
      <View style={styles.breakdownHeader}>
        <View style={styles.breakdownLabelRow}>
          <View style={[styles.dot, { backgroundColor: color }]} />
          <Text style={styles.breakdownLabel}>{label}</Text>
        </View>
        <Text style={styles.breakdownValue}>{value}</Text>
      </View>
      <View style={styles.progressTrack}>
        <View
          style={[styles.progressFill, { width, backgroundColor: color }]}
        />
      </View>
    </View>
  );
}

function ScoreDistributionCard({
  data,
  translations,
}: {
  data: PortfolioPdfData;
  translations: PdfTranslate;
}) {
  const distribution = data.scoreDistribution;
  const total =
    distribution.green +
    distribution.amber +
    distribution.red +
    distribution.unscored;
  const bands = [
    {
      key: "green",
      label: translations("portfolio.green", {
        green: data.ragThresholds.greenPercent,
      }),
      count: distribution.green,
      color: PDF_COLORS.ragGreen,
    },
    {
      key: "amber",
      label: translations("portfolio.amber", {
        amber: data.ragThresholds.amberPercent,
      }),
      count: distribution.amber,
      color: PDF_COLORS.ragAmber,
    },
    {
      key: "red",
      label: translations("portfolio.red", {
        amber: data.ragThresholds.amberPercent,
      }),
      count: distribution.red,
      color: PDF_COLORS.ragRed,
    },
    {
      key: "unscored",
      label: translations("portfolio.unscored"),
      count: distribution.unscored,
      color: PDF_COLORS.ragUnscored,
    },
  ];
  return (
    <View style={styles.sectionCard}>
      <Text style={styles.cardTitle}>
        {translations("portfolio.scoreDistribution")}
      </Text>
      <Text style={styles.cardDescription}>
        {translations("portfolio.ragThresholds", {
          green: data.ragThresholds.greenPercent,
          amber: data.ragThresholds.amberPercent,
        })}
      </Text>
      {total === 0 ? (
        <Text style={styles.emptyText}>
          {translations("portfolio.noVendors")}
        </Text>
      ) : (
        <>
          <StackedBar
            segments={bands.map((band) => ({
              key: band.key,
              value: band.count,
              color: band.color,
            }))}
          />
          {bands.map((band) => (
            <View key={band.key} style={styles.breakdownHeader}>
              <View style={styles.breakdownLabelRow}>
                <View style={[styles.dot, { backgroundColor: band.color }]} />
                <Text style={styles.breakdownLabel}>{band.label}</Text>
              </View>
              <Text style={styles.breakdownValue}>
                {translations("portfolio.countPercent", {
                  count: band.count,
                  percent: percentOf(band.count, total),
                })}
              </Text>
            </View>
          ))}
        </>
      )}
    </View>
  );
}

function FindingsBreakdownCard({
  data,
  translations,
}: {
  data: PortfolioPdfData;
  translations: PdfTranslate;
}) {
  const severities: {
    key: FindingSeverity;
    color: string;
  }[] = [
    { key: "CRITICAL", color: PDF_COLORS.ragRed },
    { key: "HIGH", color: PDF_COLORS.ragAmber },
    { key: "MEDIUM", color: PDF_COLORS.ragBlue },
    { key: "LOW", color: PDF_COLORS.ragGreen },
  ];
  const totalOpen = data.findings.open;
  return (
    <View style={styles.sectionCard}>
      <Text style={styles.cardTitle}>
        {translations("portfolio.openFindingsBySeverity")}
      </Text>
      {severities.map((severity) => {
        const count = data.findings.openBySeverity[severity.key];
        return (
          <BreakdownRow
            key={severity.key}
            label={translateOrRaw(
              translations,
              `tiers.${severity.key}`,
              severity.key,
            )}
            value={translations("portfolio.countPercent", {
              count,
              percent: percentOf(count, totalOpen),
            })}
            ratio={totalOpen > 0 ? count / totalOpen : 0}
            color={severity.color}
          />
        );
      })}
      <Text style={styles.summaryLine}>
        {translations("portfolio.findingsSummary", {
          open: data.findings.open,
          remediated: data.findings.remediated,
          accepted: data.findings.riskAccepted,
        })}
      </Text>
    </View>
  );
}

function CoverageCard({
  data,
  translations,
}: {
  data: PortfolioPdfData;
  translations: PdfTranslate;
}) {
  const coverage = data.coverage;
  const total = coverage.totalVendors;
  const rows = [
    {
      key: "assessed",
      label: translations("portfolio.assessedInLast12Months"),
      count: coverage.assessedInLast12Months,
      color: PDF_COLORS.ragGreen,
    },
    {
      key: "stale",
      label: translations("portfolio.notAssessedInLast12Months"),
      count: coverage.notAssessedInLast12Months,
      color: PDF_COLORS.ragAmber,
    },
    {
      key: "never",
      label: translations("portfolio.neverAssessed"),
      count: coverage.neverAssessed,
      color: PDF_COLORS.ragRed,
    },
    {
      key: "mapped",
      label: translations("portfolio.mappedToFramework"),
      count: coverage.mappedToFramework,
      color: PDF_COLORS.muted,
    },
  ];
  return (
    <View style={styles.sectionCard}>
      <Text style={styles.cardTitle}>{translations("portfolio.coverage")}</Text>
      {rows.map((row) => (
        <BreakdownRow
          key={row.key}
          label={row.label}
          value={translations("portfolio.ofTotalPercent", {
            covered: row.count,
            total,
            percent: percentOf(row.count, total),
          })}
          ratio={total > 0 ? row.count / total : 0}
          color={row.color}
        />
      ))}
    </View>
  );
}

function RiskByTierCard({
  data,
  translations,
}: {
  data: PortfolioPdfData;
  translations: PdfTranslate;
}) {
  return (
    <View style={styles.sectionCard}>
      <Text style={styles.cardTitle}>
        {translations("portfolio.vendorsByTier")}
      </Text>
      {data.riskByTier.length === 0 ? (
        <Text style={styles.emptyText}>
          {translations("portfolio.noVendors")}
        </Text>
      ) : (
        <>
          <View style={styles.tableHeader} minPresenceAhead={24}>
            <Text style={styles.colTierName}>
              <Text style={styles.tableLabel}>
                {translations("portfolio.tier")}
              </Text>
            </Text>
            <Text style={styles.colRagCount}>
              <Text style={styles.tableLabel}>
                {translations("framework.ragGreen")}
              </Text>
            </Text>
            <Text style={styles.colRagCount}>
              <Text style={styles.tableLabel}>
                {translations("framework.ragAmber")}
              </Text>
            </Text>
            <Text style={styles.colRagCount}>
              <Text style={styles.tableLabel}>
                {translations("framework.ragRed")}
              </Text>
            </Text>
            <Text style={styles.colRagCount}>
              <Text style={styles.tableLabel}>
                {translations("portfolio.unscored")}
              </Text>
            </Text>
            <Text style={styles.colTierTotal}>
              <Text style={styles.tableLabel}>
                {translations("portfolio.total")}
              </Text>
            </Text>
          </View>
          {data.riskByTier.map((row) => (
            <View key={row.tier} style={styles.tableRow} wrap={false}>
              <Text style={styles.colTierName}>
                {translateOrRaw(
                  translations,
                  `tiers.${row.tier}`,
                  TIER_LABELS[row.tier] ?? row.tier,
                )}
              </Text>
              <Text style={styles.colRagCount}>{row.green}</Text>
              <Text style={styles.colRagCount}>{row.amber}</Text>
              <Text style={styles.colRagCount}>{row.red}</Text>
              <Text style={styles.colRagCount}>{row.unscored}</Text>
              <Text style={styles.colTierTotal}>{row.total}</Text>
            </View>
          ))}
        </>
      )}
    </View>
  );
}

function AssessmentStatusCard({
  data,
  translations,
}: {
  data: PortfolioPdfData;
  translations: PdfTranslate;
}) {
  const total = data.totalAssessments;
  return (
    <View style={styles.sectionCard}>
      <Text style={styles.cardTitle}>
        {translations("portfolio.assessmentsByStatus")}
      </Text>
      {data.assessmentStatuses.map((status) => (
        <BreakdownRow
          key={status.key}
          label={translateOrRaw(
            translations,
            `statuses.${status.key}`,
            status.key,
          )}
          value={translations("portfolio.countPercent", {
            count: status.count,
            percent: percentOf(status.count, total),
          })}
          ratio={total > 0 ? status.count / total : 0}
          color={ASSESSMENT_STATUS_PDF_COLORS[status.key] ?? PDF_COLORS.muted}
        />
      ))}
      <Text style={styles.summaryLine}>
        {translations("portfolio.totalAssessments", { count: total })}
      </Text>
      {data.overdueAssessments > 0 ? (
        <Text style={styles.warningLine}>
          {translations("portfolio.overdueCount", {
            count: data.overdueAssessments,
          })}
        </Text>
      ) : null}
    </View>
  );
}

function NeedsAttentionPageContents({
  data,
  translations,
  dateFormatter,
}: {
  data: PortfolioPdfData;
  translations: PdfTranslate;
  dateFormatter: PdfFormatter;
}) {
  const overdueTotal = data.needsAttentionDetails.overdue.reduce(
    (sum, entry) => sum + entry.overdueCount,
    0,
  );
  const belowThreshold = data.needsAttentionDetails.belowThreshold;
  const breakdown = data.needsAttentionBreakdown;
  const breakdownLines: { label: string; count: number }[] = [
    {
      label: translations("portfolio.unreviewedSubmissions"),
      count: breakdown.unreviewed,
    },
    {
      label: translations("portfolio.overdueAssessmentsLabel"),
      count: breakdown.overdueAssessments,
    },
    {
      label: translations("portfolio.belowThresholdLabel"),
      count: breakdown.belowThreshold,
    },
    {
      label: translations("portfolio.reassessmentsLabel"),
      count: breakdown.reassessments,
    },
    {
      label: translations("portfolio.clarificationsLabel"),
      count: breakdown.clarifications,
    },
  ];
  if (data.showFailedEmails) {
    breakdownLines.push({
      label: translations("portfolio.failedEmailsLabel"),
      count: breakdown.failedEmails,
    });
  }
  return (
    <>
      <View style={styles.sectionCard} wrap={false}>
        <Text style={styles.cardTitle}>
          {translations("portfolio.needsAttentionBreakdown")}
        </Text>
        {breakdownLines.map((line) => (
          <View key={line.label} style={styles.summaryRow}>
            <Text>{line.label}</Text>
            <Text>{line.count}</Text>
          </View>
        ))}
      </View>
      <View style={styles.sectionCard} wrap={false}>
        <Text style={styles.cardTitle}>
          {translations("portfolio.submittedAwaitingReview", {
            count: data.submittedAwaitingReview,
          })}
        </Text>
        <Text style={styles.cardDescription}>
          {translations("portfolio.submittedAwaitingReviewDescription")}
        </Text>
      </View>
      <View style={styles.sectionCard}>
        <Text style={styles.cardTitle}>
          {translations("portfolio.overdueAssessmentsTitle", {
            count: overdueTotal,
          })}
        </Text>
        {data.needsAttentionDetails.overdue.length === 0 ? (
          <Text style={styles.emptyText}>
            {translations("portfolio.noOverdueAssessments")}
          </Text>
        ) : (
          <>
            <View style={styles.tableHeader} minPresenceAhead={24}>
              <Text style={styles.colOverdueVendor}>
                <Text style={styles.tableLabel}>
                  {translations("portfolio.vendor")}
                </Text>
              </Text>
              <Text style={styles.colOverdueCount}>
                <Text style={styles.tableLabel}>
                  {translations("portfolio.overdue")}
                </Text>
              </Text>
              <Text style={styles.colOldestDue}>
                <Text style={styles.tableLabel}>
                  {translations("portfolio.oldestDue")}
                </Text>
              </Text>
            </View>
            {data.needsAttentionDetails.overdue.map((entry, index) => (
              <View
                key={`${entry.vendorName}-${index}`}
                style={styles.tableRow}
                wrap={false}
              >
                <Text style={styles.colOverdueVendor}>{entry.vendorName}</Text>
                <Text style={styles.colOverdueCount}>{entry.overdueCount}</Text>
                <Text style={styles.colOldestDue}>
                  {entry.mostOverdueDate
                    ? dateFormatter.dateTime(entry.mostOverdueDate, {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                        timeZone: "UTC",
                      })
                    : translations("common.none")}
                </Text>
              </View>
            ))}
          </>
        )}
      </View>
      <View style={styles.sectionCard}>
        <Text style={styles.cardTitle}>
          {translations("portfolio.belowThresholdTitle", {
            count: belowThreshold.length,
          })}
        </Text>
        {belowThreshold.length === 0 ? (
          <Text style={styles.emptyText}>
            {translations("portfolio.noBelowThresholdVendors")}
          </Text>
        ) : (
          <>
            <View style={styles.tableHeader} minPresenceAhead={24}>
              <Text style={styles.colThresholdVendor}>
                <Text style={styles.tableLabel}>
                  {translations("portfolio.vendor")}
                </Text>
              </Text>
              <Text style={styles.colThresholdScore}>
                <Text style={styles.tableLabel}>
                  {translations("portfolio.score")}
                </Text>
              </Text>
            </View>
            {belowThreshold.map((entry, index) => (
              <View
                key={`${entry.vendorName}-${index}`}
                style={styles.tableRow}
                wrap={false}
              >
                <Text style={styles.colThresholdVendor}>
                  {entry.vendorName}
                </Text>
                <Text
                  style={[
                    styles.colThresholdScore,
                    { color: scoreColor(entry.score, data.ragThresholds) },
                  ]}
                >
                  {entry.score !== null
                    ? formatPercent(entry.score)
                    : translations("common.notScored")}
                </Text>
              </View>
            ))}
          </>
        )}
      </View>
      <View style={styles.sectionCard}>
        <Text style={styles.cardTitle}>
          {translations("portfolio.reassessmentsTitle", {
            count: data.reassessments.length,
          })}
        </Text>
        {data.reassessments.length === 0 ? (
          <Text style={styles.emptyText}>
            {translations("portfolio.noReassessments")}
          </Text>
        ) : (
          <>
            <View style={styles.tableHeader} minPresenceAhead={24}>
              <Text style={styles.colReassessmentVendor}>
                <Text style={styles.tableLabel}>
                  {translations("portfolio.vendor")}
                </Text>
              </Text>
              <Text style={styles.colReassessmentTitle}>
                <Text style={styles.tableLabel}>
                  {translations("portfolio.assessment")}
                </Text>
              </Text>
              <Text style={styles.colReassessmentDate}>
                <Text style={styles.tableLabel}>
                  {translations("portfolio.dueDate")}
                </Text>
              </Text>
              <Text style={styles.colReassessmentStatus}>
                <Text style={styles.tableLabel}>
                  {translations("framework.status")}
                </Text>
              </Text>
            </View>
            {data.reassessments.map((reassessment) => (
              <View key={reassessment.id} style={styles.tableRow} wrap={false}>
                <Text style={styles.colReassessmentVendor}>
                  {reassessment.vendorName}
                </Text>
                <Text style={styles.colReassessmentTitle}>
                  {reassessment.label}
                </Text>
                <Text style={styles.colReassessmentDate}>
                  {dateFormatter.dateTime(reassessment.date, {
                    day: "2-digit",
                    month: "short",
                    year: "numeric",
                    timeZone: "UTC",
                  })}
                </Text>
                <Text
                  style={[
                    styles.colReassessmentStatus,
                    { color: relativeDueColor(reassessment.daysUntil) },
                  ]}
                >
                  {relativeDueLabel(reassessment.daysUntil, translations)}
                </Text>
              </View>
            ))}
          </>
        )}
      </View>
    </>
  );
}

function VendorsTable({
  data,
  translations,
  dateFormatter,
}: {
  data: PortfolioPdfData;
  translations: PdfTranslate;
  dateFormatter: PdfFormatter;
}) {
  const sortedVendors = [...data.vendors].sort((firstVendor, secondVendor) => {
    if (
      firstVendor.overallScore === null &&
      secondVendor.overallScore === null
    ) {
      return firstVendor.name.localeCompare(secondVendor.name);
    }
    if (firstVendor.overallScore === null) return 1;
    if (secondVendor.overallScore === null) return -1;
    if (firstVendor.overallScore !== secondVendor.overallScore) {
      return firstVendor.overallScore - secondVendor.overallScore;
    }
    return firstVendor.name.localeCompare(secondVendor.name);
  });

  return (
    <View style={styles.sectionCard}>
      <Text style={styles.cardTitle}>
        {translations("portfolio.vendorsCount", { count: data.vendorCount })}
      </Text>
      <View style={styles.tableHeader} minPresenceAhead={24}>
        <Text style={styles.colVendor}>
          <Text style={styles.tableLabel}>
            {translations("portfolio.vendor")}
          </Text>
        </Text>
        <Text style={styles.colTier}>
          <Text style={styles.tableLabel}>
            {translations("portfolio.tier")}
          </Text>
        </Text>
        <Text style={styles.colScore}>
          <Text style={styles.tableLabel}>
            {translations("portfolio.score")}
          </Text>
        </Text>
        <Text style={styles.colLastAssessed}>
          <Text style={styles.tableLabel}>
            {translations("portfolio.lastAssessed")}
          </Text>
        </Text>
        <Text style={styles.colAssessmentCount}>
          <Text style={styles.tableLabel}>
            {translations("portfolio.assessments")}
          </Text>
        </Text>
        <Text style={styles.colOpenFindings}>
          <Text style={styles.tableLabel}>
            {translations("portfolio.openFindings")}
          </Text>
        </Text>
        <Text style={styles.colOverdue}>
          <Text style={styles.tableLabel}>
            {translations("portfolio.overdue")}
          </Text>
        </Text>
      </View>
      {sortedVendors.map((vendor) => (
        <View key={vendor.id} style={styles.tableRow} wrap={false}>
          <Text style={styles.colVendor}>{vendor.name}</Text>
          <Text style={[styles.colTier, styles.tableText]}>
            {vendor.tier
              ? translateOrRaw(
                  translations,
                  `tiers.${vendor.tier}`,
                  TIER_LABELS[vendor.tier] ?? vendor.tier,
                )
              : translations("common.none")}
          </Text>
          <Text
            style={[
              styles.colScore,
              { color: scoreColor(vendor.overallScore, data.ragThresholds) },
            ]}
          >
            {vendor.overallScore !== null
              ? formatPercent(vendor.overallScore)
              : translations("common.notScored")}
          </Text>
          <Text style={[styles.colLastAssessed, styles.tableText]}>
            {vendor.lastAssessedAt
              ? dateFormatter.dateTime(vendor.lastAssessedAt, {
                  day: "2-digit",
                  month: "short",
                  year: "numeric",
                  timeZone: "UTC",
                })
              : translations("portfolio.notAssessed")}
          </Text>
          <Text style={styles.colAssessmentCount}>
            {vendor.assessmentCount}
          </Text>
          <Text style={styles.colOpenFindings}>{vendor.openFindings}</Text>
          <Text
            style={[
              styles.colOverdue,
              vendor.overdueCount > 0
                ? { color: PDF_COLORS.destructiveText, fontWeight: "bold" }
                : undefined,
            ]}
          >
            {vendor.overdueCount}
          </Text>
        </View>
      ))}
    </View>
  );
}

function VendorRegisterTable({
  data,
  translations,
}: {
  data: PortfolioPdfData;
  translations: PdfTranslate;
}) {
  const sortedVendors = [...data.vendors].sort((firstVendor, secondVendor) =>
    firstVendor.name.localeCompare(secondVendor.name),
  );
  return (
    <View style={styles.sectionCard}>
      <Text style={styles.cardTitle}>
        {translations("portfolio.vendorsCount", { count: data.vendorCount })}
      </Text>
      {sortedVendors.length === 0 ? (
        <Text style={styles.emptyText}>
          {translations("portfolio.noVendors")}
        </Text>
      ) : (
        <>
          <View style={styles.tableHeader} minPresenceAhead={24}>
            <Text style={styles.colRegisterVendor}>
              <Text style={styles.tableLabel}>
                {translations("portfolio.vendor")}
              </Text>
            </Text>
            <Text style={styles.colRegisterTier}>
              <Text style={styles.tableLabel}>
                {translations("portfolio.tier")}
              </Text>
            </Text>
          </View>
          {sortedVendors.map((vendor) => (
            <View key={vendor.id} style={styles.tableRow} wrap={false}>
              <Text style={styles.colRegisterVendor}>{vendor.name}</Text>
              <Text style={[styles.colRegisterTier, styles.tableText]}>
                {vendor.tier
                  ? translateOrRaw(
                      translations,
                      `tiers.${vendor.tier}`,
                      TIER_LABELS[vendor.tier] ?? vendor.tier,
                    )
                  : translations("common.none")}
              </Text>
            </View>
          ))}
        </>
      )}
    </View>
  );
}

function TopControlsCard({
  data,
  translations,
}: {
  data: PortfolioPdfData;
  translations: PdfTranslate;
}) {
  return (
    <View style={styles.sectionCard}>
      <Text style={styles.cardTitle}>
        {translations("portfolio.topDeficientControls", {
          count: data.topControls.length,
        })}
      </Text>
      {data.topControls.length === 0 ? (
        <Text style={styles.emptyText}>
          {translations("portfolio.noDeficientControls")}
        </Text>
      ) : (
        <>
          <View style={styles.tableHeader} minPresenceAhead={24}>
            <Text style={styles.colControlCode}>
              <Text style={styles.tableLabel}>
                {translations("portfolio.control")}
              </Text>
            </Text>
            <Text style={styles.colControlTitle}>
              <Text style={styles.tableLabel}>
                {translations("framework.title")}
              </Text>
            </Text>
            <Text style={styles.colControlFramework}>
              <Text style={styles.tableLabel}>
                {translations("portfolio.frameworkDomain")}
              </Text>
            </Text>
            <Text style={styles.colControlAffected}>
              <Text style={styles.tableLabel}>
                {translations("portfolio.vendorsAffected")}
              </Text>
            </Text>
          </View>
          {data.topControls.map((control) => (
            <View
              key={`${control.code}-${control.frameworkName ?? ""}-${control.domain ?? ""}-${control.title}`}
              style={styles.tableRow}
              wrap={false}
            >
              <Text style={styles.colControlCode}>{control.code}</Text>
              <Text style={styles.colControlTitle}>{control.title}</Text>
              <View style={styles.colControlFramework}>
                <Text style={styles.tableText}>
                  {control.frameworkName ?? translations("common.none")}
                  {control.frameworkVersion
                    ? ` ${control.frameworkVersion}`
                    : ""}
                </Text>
                {control.domain ? (
                  <Text style={styles.tableTextMuted}>{control.domain}</Text>
                ) : null}
              </View>
              <Text style={styles.colControlAffected}>
                {translations("portfolio.ofTotalPercent", {
                  covered: control.vendorCount,
                  total: data.vendorCount,
                  percent: percentOf(control.vendorCount, data.vendorCount),
                })}
              </Text>
            </View>
          ))}
        </>
      )}
    </View>
  );
}

function ObligationsCard({
  data,
  translations,
  dateFormatter,
}: {
  data: PortfolioPdfData;
  translations: PdfTranslate;
  dateFormatter: PdfFormatter;
}) {
  return (
    <View style={styles.sectionCard}>
      <Text style={styles.cardTitle}>
        {translations("portfolio.certificatesContracts")}
      </Text>
      <Text style={styles.cardDescription}>
        {translations("portfolio.certificatesContractsWindow")}
      </Text>
      {data.obligations.length === 0 ? (
        <Text style={styles.emptyText}>
          {translations("portfolio.noObligations")}
        </Text>
      ) : (
        <>
          <View style={styles.tableHeader} minPresenceAhead={24}>
            <Text style={styles.colObligationItem}>
              <Text style={styles.tableLabel}>
                {translations("portfolio.item")}
              </Text>
            </Text>
            <Text style={styles.colObligationVendor}>
              <Text style={styles.tableLabel}>
                {translations("portfolio.vendor")}
              </Text>
            </Text>
            <Text style={styles.colObligationDate}>
              <Text style={styles.tableLabel}>
                {translations("portfolio.date")}
              </Text>
            </Text>
            <Text style={styles.colObligationStatus}>
              <Text style={styles.tableLabel}>
                {translations("framework.status")}
              </Text>
            </Text>
          </View>
          {data.obligations.map((obligation) => {
            const title =
              obligation.type === "Contract"
                ? translations("portfolio.contract")
                : obligation.label;
            return (
              <View
                key={`${obligation.type}-${obligation.id}`}
                style={styles.tableRow}
                wrap={false}
              >
                <Text style={styles.colObligationItem}>{title}</Text>
                <Text style={styles.colObligationVendor}>
                  {obligation.vendorName}
                </Text>
                <Text style={styles.colObligationDate}>
                  {dateFormatter.dateTime(obligation.date, {
                    day: "2-digit",
                    month: "short",
                    year: "numeric",
                    timeZone: "UTC",
                  })}
                </Text>
                <Text
                  style={[
                    styles.colObligationStatus,
                    { color: relativeDueColor(obligation.daysUntil) },
                  ]}
                >
                  {relativeDueLabel(obligation.daysUntil, translations)}
                </Text>
              </View>
            );
          })}
        </>
      )}
    </View>
  );
}

function NotesCard({
  data,
  translations,
  dateFormatter,
  includeAssessmentData,
}: {
  data: PortfolioPdfData;
  translations: PdfTranslate;
  dateFormatter: PdfFormatter;
  includeAssessmentData: boolean;
}) {
  return (
    <View style={styles.sectionCard}>
      <Text style={styles.cardTitle}>
        {translations("portfolio.notesTitle")}
      </Text>
      {includeAssessmentData ? (
        <>
          <Text style={styles.noteText}>
            {translations("portfolio.noteScoring", {
              green: data.ragThresholds.greenPercent,
              amber: data.ragThresholds.amberPercent,
            })}
          </Text>
          <Text style={styles.noteText}>
            {translations("portfolio.noteScope")}
          </Text>
          <Text style={styles.noteText}>
            {translations("portfolio.noteAttention")}
          </Text>
          <Text style={styles.noteText}>
            {translations("portfolio.noteCoverage")}
          </Text>
          <Text style={styles.noteText}>
            {translations("portfolio.noteControls")}
          </Text>
        </>
      ) : (
        <Text style={styles.noteText}>
          {translations("portfolio.noteRestricted")}
        </Text>
      )}
      <Text style={styles.noteText}>
        {translations("portfolio.noteObligations")}
      </Text>
      <Text style={styles.noteText}>
        {translations("portfolio.noteSnapshot", {
          orgName: data.organizationName,
          date: dateFormatter.dateTime(new Date(data.generatedDate), {
            day: "2-digit",
            month: "short",
            year: "numeric",
            timeZone: "UTC",
          }),
        })}
      </Text>
    </View>
  );
}

function PortfolioPdfDocument({
  data,
  translations,
  dateFormatter,
  fontFamily,
  direction,
  includeAssessmentData,
}: {
  data: PortfolioPdfData;
  translations: PdfTranslate;
  dateFormatter: PdfFormatter;
  fontFamily: PdfFontFamily;
  direction: "ltr" | "rtl";
  includeAssessmentData: boolean;
}) {
  return (
    <PdfDirectionProvider direction={direction}>
      <Document
        {...reportDocumentMetadata({
          organizationName: data.organizationName,
          title: translations("portfolio.title"),
        })}
      >
        <Page size="A4" style={[styles.coverPage, { fontFamily }]}>
          <View style={styles.coverAccent} />
          <Text style={styles.orgName}>{data.organizationName}</Text>
          <Text style={styles.coverTitle}>
            {translations("portfolio.title")}
          </Text>
          <Text style={styles.coverSubtitle}>
            {formatGeneratedDate(data, dateFormatter, translations)}
          </Text>
          <SummaryStats
            data={data}
            translations={translations}
            includeAssessmentData={includeAssessmentData}
          />
          {includeAssessmentData ? (
            <Text style={styles.coverThresholds}>
              {translations("portfolio.ragThresholds", {
                green: data.ragThresholds.greenPercent,
                amber: data.ragThresholds.amberPercent,
              })}
            </Text>
          ) : null}
          <PageFooter data={data} translations={translations} />
        </Page>

        {includeAssessmentData ? (
          <>
            <Page size="A4" style={[styles.page, { fontFamily, direction }]}>
              <PageHeader
                data={data}
                translations={translations}
                dateFormatter={dateFormatter}
              />
              <ScoreDistributionCard data={data} translations={translations} />
              <FindingsBreakdownCard data={data} translations={translations} />
              <CoverageCard data={data} translations={translations} />
              <PageFooter data={data} translations={translations} />
            </Page>

            <Page size="A4" style={[styles.page, { fontFamily, direction }]}>
              <PageHeader
                data={data}
                translations={translations}
                dateFormatter={dateFormatter}
              />
              <RiskByTierCard data={data} translations={translations} />
              <AssessmentStatusCard data={data} translations={translations} />
              <PageFooter data={data} translations={translations} />
            </Page>

            <Page size="A4" style={[styles.page, { fontFamily, direction }]}>
              <PageHeader
                data={data}
                translations={translations}
                dateFormatter={dateFormatter}
              />
              <Text style={styles.sectionTitle}>
                {translations("portfolio.needsAttention")}
              </Text>
              <NeedsAttentionPageContents
                data={data}
                translations={translations}
                dateFormatter={dateFormatter}
              />
              <PageFooter data={data} translations={translations} />
            </Page>

            <Page size="A4" style={[styles.page, { fontFamily, direction }]}>
              <PageHeader
                data={data}
                translations={translations}
                dateFormatter={dateFormatter}
              />
              <VendorsTable
                data={data}
                translations={translations}
                dateFormatter={dateFormatter}
              />
              <PageFooter data={data} translations={translations} />
            </Page>

            <Page size="A4" style={[styles.page, { fontFamily, direction }]}>
              <PageHeader
                data={data}
                translations={translations}
                dateFormatter={dateFormatter}
              />
              <TopControlsCard data={data} translations={translations} />
              <ObligationsCard
                data={data}
                translations={translations}
                dateFormatter={dateFormatter}
              />
              <PageFooter data={data} translations={translations} />
            </Page>

            <Page size="A4" style={[styles.page, { fontFamily, direction }]}>
              <PageHeader
                data={data}
                translations={translations}
                dateFormatter={dateFormatter}
              />
              <NotesCard
                data={data}
                translations={translations}
                dateFormatter={dateFormatter}
                includeAssessmentData={true}
              />
              <PageFooter data={data} translations={translations} />
            </Page>
          </>
        ) : (
          <>
            <Page size="A4" style={[styles.page, { fontFamily, direction }]}>
              <PageHeader
                data={data}
                translations={translations}
                dateFormatter={dateFormatter}
              />
              <VendorRegisterTable data={data} translations={translations} />
              <PageFooter data={data} translations={translations} />
            </Page>

            <Page size="A4" style={[styles.page, { fontFamily, direction }]}>
              <PageHeader
                data={data}
                translations={translations}
                dateFormatter={dateFormatter}
              />
              <ObligationsCard
                data={data}
                translations={translations}
                dateFormatter={dateFormatter}
              />
              <PageFooter data={data} translations={translations} />
            </Page>

            <Page size="A4" style={[styles.page, { fontFamily, direction }]}>
              <PageHeader
                data={data}
                translations={translations}
                dateFormatter={dateFormatter}
              />
              <NotesCard
                data={data}
                translations={translations}
                dateFormatter={dateFormatter}
                includeAssessmentData={false}
              />
              <PageFooter data={data} translations={translations} />
            </Page>
          </>
        )}
      </Document>
    </PdfDirectionProvider>
  );
}

type PortfolioDashboardInput = {
  vendorCount: number;
  averageScore: number | null;
  needsAttention: number;
  attentionBreakdown?: AttentionCounts;
  scoreDistribution: ScoreDistribution;
  assessmentStatusCounts: Record<string, number>;
  vendors: {
    id: string;
    name: string;
    tier: string | null;
    overallScore: number | null;
    lastAssessedAt: Date | null;
    assessmentCount: number;
    overdueCount: number;
  }[];
  riskByTier: {
    tier: string;
    green: number;
    amber: number;
    red: number;
    unscored: number;
  }[];
  attentionGroups: {
    overdue: {
      vendorName: string;
      overdueCount: number;
      mostOverdueDate: Date | null;
    }[];
    belowThreshold: {
      vendorName: string;
      score: number | null;
    }[];
  };
  topDeficientControls: {
    code: string;
    title: string;
    vendorCount: number;
    frameworkName?: string | null;
    frameworkVersion?: string | null;
    domain?: string | null;
  }[];
};

type PortfolioPdfOptions = {
  findings: FindingSummaryLike;
  coverage: CoverageLike;
  openFindingsByVendor: OpenFindingsByVendor;
  obligations: ObligationLike[];
  reassessments: ReassessmentLike[];
  includeFailedEmails?: boolean;
};

export function buildPortfolioPdfData(
  dashboard: PortfolioDashboardInput,
  organizationName: string,
  generatedDate: string,
  ragThresholds: RagThresholds,
  options: PortfolioPdfOptions,
): PortfolioPdfData {
  const overdueAssessments = dashboard.assessmentStatusCounts.OVERDUE ?? 0;
  const assessmentStatuses = ASSESSMENT_STATUS_KEYS.map((key) => ({
    key,
    count: dashboard.assessmentStatusCounts[key] ?? 0,
  }));
  const totalAssessments = assessmentStatuses.reduce(
    (sum, status) => sum + status.count,
    0,
  );
  const submittedAwaitingReview =
    assessmentStatuses.find((status) => status.key === "SUBMITTED")?.count ?? 0;
  const riskByTier = dashboard.riskByTier.map((row) => ({
    ...row,
    total: row.green + row.amber + row.red + row.unscored,
  }));
  const ragThresholdDisplay: RagThresholdDisplay = {
    green: ragThresholds.green,
    amber: ragThresholds.amber,
    greenPercent: Math.round(ragThresholds.green * 100),
    amberPercent: Math.round(ragThresholds.amber * 100),
  };
  const showFailedEmails = options.includeFailedEmails ?? true;
  const fallbackBreakdown: AttentionCounts = {
    unreviewed: submittedAwaitingReview,
    overdueAssessments: overdueAssessments,
    belowThreshold: dashboard.attentionGroups.belowThreshold.length,
    reassessments: options.reassessments.length,
    clarifications: 0,
    failedEmails: 0,
  };
  const rawBreakdown = dashboard.attentionBreakdown ?? fallbackBreakdown;
  const needsAttentionBreakdown: AttentionCounts = showFailedEmails
    ? { ...rawBreakdown }
    : { ...rawBreakdown, failedEmails: 0 };
  const needsAttention = summarizeAttention(needsAttentionBreakdown).totalItems;

  return {
    organizationName,
    generatedDate,
    ragThresholds: ragThresholdDisplay,
    vendorCount: dashboard.vendorCount,
    averageScore: dashboard.averageScore,
    needsAttention,
    needsAttentionBreakdown,
    showFailedEmails,
    submittedAwaitingReview,
    scoreDistribution: dashboard.scoreDistribution,
    findings: {
      open: options.findings.open,
      remediated: options.findings.remediated,
      riskAccepted: options.findings.riskAccepted,
      openBySeverity: options.findings.openBySeverity,
    },
    coverage: options.coverage,
    riskByTier,
    assessmentStatuses,
    totalAssessments,
    overdueAssessments,
    needsAttentionDetails: {
      overdue: dashboard.attentionGroups.overdue
        .map((entry) => ({
          vendorName: entry.vendorName,
          overdueCount: entry.overdueCount,
          mostOverdueDate: entry.mostOverdueDate,
        }))
        .sort((firstEntry, secondEntry) => {
          const firstDate = firstEntry.mostOverdueDate?.getTime() ?? Infinity;
          const secondDate = secondEntry.mostOverdueDate?.getTime() ?? Infinity;
          if (firstDate !== secondDate) return firstDate - secondDate;
          return firstEntry.vendorName.localeCompare(secondEntry.vendorName);
        }),
      belowThreshold: dashboard.attentionGroups.belowThreshold
        .map((entry) => ({
          vendorName: entry.vendorName,
          score: entry.score,
        }))
        .sort((firstEntry, secondEntry) => {
          const firstScore = firstEntry.score ?? Infinity;
          const secondScore = secondEntry.score ?? Infinity;
          if (firstScore !== secondScore) return firstScore - secondScore;
          return firstEntry.vendorName.localeCompare(secondEntry.vendorName);
        }),
    },
    vendors: dashboard.vendors.map((vendor) => ({
      id: vendor.id,
      name: vendor.name,
      tier: vendor.tier,
      overallScore: vendor.overallScore,
      lastAssessedAt: vendor.lastAssessedAt,
      assessmentCount: vendor.assessmentCount,
      overdueCount: vendor.overdueCount,
      openFindings: options.openFindingsByVendor[vendor.id]?.openCount ?? 0,
    })),
    reassessments: options.reassessments.map((reassessment) => ({
      id: reassessment.id,
      label: reassessment.label,
      vendorName: reassessment.vendorName,
      date: reassessment.date,
      daysUntil: reassessment.daysUntil,
    })),
    topControls: dashboard.topDeficientControls.map((control) => ({
      code: control.code,
      title: control.title,
      vendorCount: control.vendorCount,
      frameworkName: control.frameworkName ?? null,
      frameworkVersion: control.frameworkVersion ?? null,
      domain: control.domain ?? null,
    })),
    obligations: options.obligations.map((obligation) => ({
      id: obligation.id,
      type: obligation.type,
      label: obligation.label,
      vendorName: obligation.vendorName,
      date: obligation.date,
      daysUntil: obligation.daysUntil,
    })),
  };
}

type GeneratePortfolioPdfOptions = {
  includeAssessmentData: boolean;
  includeFailedEmails?: boolean;
};

function buildVendorOnlyDashboard(
  vendors: { id: string; name: string; tier: string | null }[],
): PortfolioDashboardInput {
  return {
    vendorCount: vendors.length,
    averageScore: null,
    needsAttention: 0,
    scoreDistribution: { green: 0, amber: 0, red: 0, unscored: vendors.length },
    assessmentStatusCounts: {},
    vendors: vendors.map((vendor) => ({
      id: vendor.id,
      name: vendor.name,
      tier: vendor.tier,
      overallScore: null,
      lastAssessedAt: null,
      assessmentCount: 0,
      overdueCount: 0,
    })),
    riskByTier: [],
    attentionGroups: {
      overdue: [],
      belowThreshold: [],
    },
    topDeficientControls: [],
  };
}

async function loadPortfolioPdfData(
  includeAssessmentData: boolean,
  includeFailedEmails: boolean,
): Promise<PortfolioPdfData> {
  const { getDashboardData } = await import("@/lib/db/compliance");
  const { listVendorDirectory } = await import("@/lib/db/vendors");
  const { listUpcomingKeyDates } = await import("@/lib/db/dashboard");
  const { getOrganizationSettings, getScoringSettings } =
    await import("@/lib/settings");

  const now = new Date();
  const [organization, scoring, keyDates, dashboard] = await Promise.all([
    getOrganizationSettings(),
    getScoringSettings(),
    listUpcomingKeyDates(
      60,
      null,
      includeAssessmentData ? undefined : ["Certification", "Contract"],
      now,
    ),
    includeAssessmentData
      ? getDashboardData({ includeFailedEmails, now })
      : listVendorDirectory().then((vendors) =>
          buildVendorOnlyDashboard(vendors),
        ),
  ]);

  let findingSummary: FindingSummaryLike = {
    open: 0,
    remediated: 0,
    riskAccepted: 0,
    openBySeverity: { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0 },
  };
  let coverage: CoverageLike = {
    totalVendors: dashboard.vendorCount,
    assessedInLast12Months: 0,
    notAssessedInLast12Months: 0,
    neverAssessed: 0,
    mappedToFramework: 0,
  };
  let openFindingsByVendor: OpenFindingsByVendor = {};

  if (includeAssessmentData) {
    const [
      { getFindingSummary, getOpenFindingsSummaryByVendor },
      { getPortfolioCoverage },
    ] = await Promise.all([
      import("@/lib/db/findings"),
      import("@/lib/db/dashboard-overview"),
    ]);
    const [loadedFindingSummary, loadedCoverage] = await Promise.all([
      getFindingSummary(),
      getPortfolioCoverage({ now }),
    ]);
    findingSummary = loadedFindingSummary;
    coverage = loadedCoverage;
    openFindingsByVendor = await getOpenFindingsSummaryByVendor(
      dashboard.vendors.map((vendor) => vendor.id),
    );
  }

  const today = now.toISOString().slice(0, 10);
  return buildPortfolioPdfData(
    dashboard,
    organization.name,
    today,
    {
      green: scoring.ragThresholds.green,
      amber: scoring.ragThresholds.amber,
    },
    {
      findings: findingSummary,
      coverage,
      openFindingsByVendor,
      obligations: keyDates.flatMap((obligation) =>
        obligation.type === "Certification" || obligation.type === "Contract"
          ? [
              {
                id: obligation.id,
                type: obligation.type,
                label: obligation.label,
                vendorName: obligation.vendorName,
                date: obligation.date,
                daysUntil: obligation.daysUntil,
              },
            ]
          : [],
      ),
      reassessments: includeAssessmentData
        ? keyDates.flatMap((entry) =>
            entry.type === "Reassessment"
              ? [
                  {
                    id: entry.id,
                    label: entry.label,
                    vendorName: entry.vendorName,
                    date: entry.date,
                    daysUntil: entry.daysUntil,
                  },
                ]
              : [],
          )
        : [],
      includeFailedEmails,
    },
  );
}

async function renderPortfolioPdf(
  data: PortfolioPdfData,
  runtime: PdfRuntime,
  includeAssessmentData: boolean,
): Promise<Buffer> {
  return renderToBuffer(
    <PortfolioPdfDocument
      data={data}
      translations={runtime.translations}
      dateFormatter={runtime.dateFormatter}
      fontFamily={runtime.fontFamily}
      direction={runtime.direction}
      includeAssessmentData={includeAssessmentData}
    />,
  );
}

export async function generatePortfolioPdf(
  options: GeneratePortfolioPdfOptions,
): Promise<Buffer> {
  const runtime = await createPdfRuntime();
  const data = await loadPortfolioPdfData(
    options.includeAssessmentData,
    options.includeFailedEmails ?? true,
  );
  return renderPortfolioPdf(data, runtime, options.includeAssessmentData);
}

export async function generatePortfolioPdfForLocale(
  locale: Locale,
  options: GeneratePortfolioPdfOptions,
): Promise<Buffer> {
  const runtime = await createPdfRuntimeForLocale(locale);
  const data = await loadPortfolioPdfData(
    options.includeAssessmentData,
    options.includeFailedEmails ?? true,
  );
  return renderPortfolioPdf(data, runtime, options.includeAssessmentData);
}
