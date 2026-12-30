import {
  ragBand,
  type RagBand,
  type RagThresholds,
} from "@/lib/dashboard-insights";
import { type RegisterFinding } from "@/lib/db/findings";
import {
  CERTIFICATION_STATUS_LABELS,
  certificationStatus,
  CUSTOMER_RESPONSIBILITY_STATUS_LABELS,
  type CustomerResponsibilityStatus,
} from "@/lib/schemas/certification";
import {
  FINDING_STATUS_LABELS,
  SEVERITY_LABELS,
} from "@/lib/schemas/assessment";
import { DATA_SENSITIVITY_LABELS } from "@/lib/schemas/vendor";
import { RECURRENCE_LABELS } from "@/lib/assessment-csv";
import { CSV_BOM, csvEscape, formatPercent } from "@/lib/utils";
import {
  computeInherentRisk,
  getNextReviewDate,
  inherentRiskLevel,
  type InherentRiskLevel,
} from "@/lib/vendor-detail";

export type VendorExportData = {
  name: string;
  externalId: string | null;
  contactName: string | null;
  contactEmail: string;
  tier: string | null;
  website: string | null;
  notes: string | null;
  serviceDescription: string | null;
  dataSensitivity: string | null;
  contractRenewalDate: Date | null;
  contractValue: string | null;
  geographicRisk: string | null;
  overallScore: number | null;
  lastAssessedAt: Date | null;
  tags: string[];
  owner: { name: string } | null;
  certifications: {
    name: string;
    issuer: string | null;
    issuedDate: Date | null;
    expiresDate: Date;
    notes: string | null;
  }[];
  assessments: {
    title: string;
    status: string;
    score: number | null;
    submittedAt: Date | null;
    dueDate: Date | null;
    recurrence: string;
    nextRunAt: Date | null;
    template: { name: string; version: number } | null;
  }[];
  responsibilityActions: {
    controlCode: string;
    controlTitle: string;
    frameworkName: string;
    status: string;
    assignedTo: { name: string } | null;
    notes: string | null;
    completedAt: Date | null;
  }[];
};

export type VendorExportProfile = {
  trend: "up" | "down" | "stable";
  frameworkCompliance: {
    frameworkName: string;
    frameworkVersion: string;
    domains: {
      domain: string;
      complianceRatio: number;
      controlCount: number;
    }[];
  }[];
};

const RISK_LEVEL_LABELS: Record<string, string> = {
  NONE: "None",
  LOW: "Low",
  MEDIUM: "Medium",
  HIGH: "High",
};

const INHERENT_LEVEL_LABELS: Record<InherentRiskLevel, string> = {
  CRITICAL: "Critical",
  HIGH: "High",
  MEDIUM: "Medium",
  LOW: "Low",
};

const TIER_LABELS: Record<string, string> = {
  CRITICAL: "Critical",
  HIGH: "High",
  MEDIUM: "Medium",
  LOW: "Low",
};

const TREND_LABELS: Record<VendorExportProfile["trend"], string> = {
  up: "Trending up",
  down: "Trending down",
  stable: "Stable",
};

const RAG_BAND_LABELS: Record<RagBand, string> = {
  green: "Green",
  amber: "Amber",
  red: "Red",
  unscored: "",
};

function formatDate(value: Date | null | undefined): string {
  return value ? value.toISOString().slice(0, 10) : "";
}

function formatScore(value: number | null | undefined): string {
  return typeof value === "number" ? formatPercent(value) : "";
}

function buildSummary({
  vendor,
  profile,
  findings,
  thresholds,
  now,
  includeAssessmentData,
}: {
  vendor: VendorExportData;
  profile: VendorExportProfile | null;
  findings: RegisterFinding[];
  thresholds: RagThresholds;
  now: Date;
  includeAssessmentData: boolean;
}): string {
  const responsibilityActions = vendor.responsibilityActions ?? [];
  const completedResponsibility = responsibilityActions.filter(
    (action) =>
      action.status === "COMPLETED" || action.status === "NOT_APPLICABLE",
  ).length;
  const responsibilityPercent =
    responsibilityActions.length > 0
      ? `${Math.round((completedResponsibility / responsibilityActions.length) * 100)}%`
      : "";

  const inherentScore = computeInherentRisk(vendor);
  const inherentLabel = INHERENT_LEVEL_LABELS[inherentRiskLevel(inherentScore)];
  const residualBand =
    vendor.overallScore !== null
      ? RAG_BAND_LABELS[ragBand(vendor.overallScore, thresholds)]
      : "";
  const tierLabel = vendor.tier
    ? (TIER_LABELS[vendor.tier] ?? vendor.tier)
    : "";
  const contractValueLabel = vendor.contractValue
    ? (RISK_LEVEL_LABELS[vendor.contractValue] ?? vendor.contractValue)
    : "";
  const geographicRiskLabel = vendor.geographicRisk
    ? (RISK_LEVEL_LABELS[vendor.geographicRisk] ?? vendor.geographicRisk)
    : "";

  const summaryRows = [
    `Vendor:,${csvEscape(vendor.name)}`,
    `External ID:,${csvEscape(vendor.externalId ?? "")}`,
    `Contact name:,${csvEscape(vendor.contactName ?? "")}`,
    `Contact:,${csvEscape(vendor.contactEmail ?? "")}`,
    `Tier:,${csvEscape(tierLabel)}`,
    `Website:,${csvEscape(vendor.website ?? "")}`,
    `Owner:,${csvEscape(vendor.owner?.name ?? "")}`,
    `Service provided:,${csvEscape(vendor.serviceDescription ?? "")}`,
    `Data sensitivity:,${csvEscape(
      vendor.dataSensitivity
        ? (DATA_SENSITIVITY_LABELS[
            vendor.dataSensitivity as keyof typeof DATA_SENSITIVITY_LABELS
          ] ?? vendor.dataSensitivity)
        : "",
    )}`,
    `Contract renewal:,${csvEscape(formatDate(vendor.contractRenewalDate))}`,
    `Contract value:,${csvEscape(contractValueLabel)}`,
    `Geographic risk:,${csvEscape(geographicRiskLabel)}`,
    `Tags:,${csvEscape(vendor.tags?.length ? vendor.tags.join(", ") : "")}`,
    `Notes:,${csvEscape(vendor.notes ?? "")}`,
    `Inherent risk:,${csvEscape(`${inherentLabel} (${formatPercent(inherentScore)})`)}`,
  ];

  if (includeAssessmentData) {
    summaryRows.push(
      `Overall Score:,${formatScore(vendor.overallScore)}`,
      `Residual band:,${csvEscape(residualBand)}`,
    );
    const trendLabel = profile ? TREND_LABELS[profile.trend] : "";
    const nextReviewDate = getNextReviewDate(vendor.assessments, now);
    const openFindings = findings.filter(
      (finding) => finding.status === "OPEN",
    );
    const openCritical = openFindings.filter(
      (finding) => finding.severity === "CRITICAL",
    ).length;
    const openHigh = openFindings.filter(
      (finding) => finding.severity === "HIGH",
    ).length;
    const openFindingsSummary =
      openFindings.length > 0 && (openCritical > 0 || openHigh > 0)
        ? `${openFindings.length} (${openCritical} critical, ${openHigh} high)`
        : String(openFindings.length);

    summaryRows.push(
      `Trend:,${csvEscape(trendLabel)}`,
      `Next review:,${csvEscape(formatDate(nextReviewDate))}`,
      `Open findings:,${csvEscape(openFindingsSummary)}`,
      `Last assessed:,${csvEscape(formatDate(vendor.lastAssessedAt))}`,
    );
  }

  summaryRows.push(
    `Responsibility Compliance:,${responsibilityPercent} (${completedResponsibility}/${responsibilityActions.length})`,
    "",
  );

  return summaryRows.join("\n");
}

function buildAssessmentsSection(vendor: VendorExportData): string[] {
  const header = [
    csvEscape("Assessment Title"),
    csvEscape("Status"),
    csvEscape("Score"),
    csvEscape("Submitted"),
    csvEscape("Due Date"),
    csvEscape("Recurrence"),
    csvEscape("Next run"),
    csvEscape("Template"),
  ].join(",");
  const rows = vendor.assessments.map((assessment) =>
    [
      csvEscape(assessment.title),
      csvEscape(assessment.status),
      formatScore(assessment.score),
      csvEscape(formatDate(assessment.submittedAt)),
      csvEscape(formatDate(assessment.dueDate)),
      csvEscape(
        RECURRENCE_LABELS[assessment.recurrence] ?? assessment.recurrence,
      ),
      csvEscape(formatDate(assessment.nextRunAt)),
      csvEscape(
        assessment.template?.name
          ? `${assessment.template.name} v${assessment.template.version}`
          : "",
      ),
    ].join(","),
  );
  return ["Assessments", header, ...rows];
}

function buildCertificationsSection(
  vendor: VendorExportData,
  now: Date,
): string[] {
  const header = [
    csvEscape("Certification"),
    csvEscape("Issuer"),
    csvEscape("Issued"),
    csvEscape("Expires"),
    csvEscape("Status"),
    csvEscape("Notes"),
  ].join(",");
  const rows = vendor.certifications.map((certification) =>
    [
      csvEscape(certification.name),
      csvEscape(certification.issuer ?? ""),
      csvEscape(formatDate(certification.issuedDate)),
      csvEscape(formatDate(certification.expiresDate)),
      csvEscape(
        CERTIFICATION_STATUS_LABELS[
          certificationStatus(certification.expiresDate, now)
        ],
      ),
      csvEscape(certification.notes ?? ""),
    ].join(","),
  );
  return ["Certifications", header, ...rows];
}

function buildResponsibilitiesSection(vendor: VendorExportData): string[] {
  const responsibilityActions = vendor.responsibilityActions ?? [];
  const header = [
    csvEscape("Control Code"),
    csvEscape("Control Title"),
    csvEscape("Framework"),
    csvEscape("Status"),
    csvEscape("Assigned To"),
    csvEscape("Notes"),
    csvEscape("Completed"),
  ].join(",");
  const rows = responsibilityActions.map((action) =>
    [
      csvEscape(action.controlCode),
      csvEscape(action.controlTitle),
      csvEscape(action.frameworkName),
      csvEscape(
        CUSTOMER_RESPONSIBILITY_STATUS_LABELS[
          action.status as CustomerResponsibilityStatus
        ] ?? action.status,
      ),
      csvEscape(action.assignedTo?.name ?? ""),
      csvEscape(action.notes ?? ""),
      csvEscape(formatDate(action.completedAt)),
    ].join(","),
  );
  return ["Customer Responsibility", header, ...rows];
}

function buildFrameworkCoverageSection(
  profile: VendorExportProfile | null,
): string[] {
  const header = [
    csvEscape("Framework"),
    csvEscape("Version"),
    csvEscape("Domain"),
    csvEscape("Controls"),
    csvEscape("Compliance"),
  ].join(",");
  const rows: string[] = [];
  for (const framework of profile?.frameworkCompliance ?? []) {
    for (const domain of framework.domains) {
      rows.push(
        [
          csvEscape(framework.frameworkName),
          csvEscape(framework.frameworkVersion),
          csvEscape(domain.domain),
          domain.controlCount,
          csvEscape(formatScore(domain.complianceRatio)),
        ].join(","),
      );
    }
  }
  return ["Framework Coverage", header, ...rows];
}

function buildFindingsSection(findings: RegisterFinding[]): string[] {
  const header = [
    csvEscape("Assessment"),
    csvEscape("Finding"),
    csvEscape("Severity"),
    csvEscape("Status"),
    csvEscape("Controls"),
    csvEscape("Created"),
    csvEscape("Resolved"),
    csvEscape("Resolution Note"),
  ].join(",");
  const rows = findings.map((finding) =>
    [
      csvEscape(finding.assessmentTitle),
      csvEscape(finding.title),
      csvEscape(SEVERITY_LABELS[finding.severity] ?? finding.severity),
      csvEscape(FINDING_STATUS_LABELS[finding.status] ?? finding.status),
      csvEscape(finding.controlCodes.join(", ")),
      csvEscape(formatDate(finding.createdAt)),
      csvEscape(formatDate(finding.resolvedAt)),
      csvEscape(finding.resolutionNote ?? ""),
    ].join(","),
  );
  return ["Findings", header, ...rows];
}

export function buildVendorExportCsv({
  vendor,
  profile,
  findings,
  thresholds,
  includeAssessmentData,
  now = new Date(),
}: {
  vendor: VendorExportData;
  profile: VendorExportProfile | null;
  findings: RegisterFinding[];
  thresholds: RagThresholds;
  includeAssessmentData: boolean;
  now?: Date;
}): string {
  const sections = [
    buildSummary({
      vendor,
      profile,
      findings,
      thresholds,
      now,
      includeAssessmentData,
    }),
  ];

  if (includeAssessmentData) {
    sections.push(buildAssessmentsSection(vendor).join("\n"));
  }

  sections.push(
    "",
    buildCertificationsSection(vendor, now).join("\n"),
    "",
    buildResponsibilitiesSection(vendor).join("\n"),
  );

  if (includeAssessmentData) {
    sections.push(
      "",
      buildFrameworkCoverageSection(profile).join("\n"),
      "",
      buildFindingsSection(findings).join("\n"),
    );
  }

  return `${CSV_BOM}${sections.join("\n")}`;
}
