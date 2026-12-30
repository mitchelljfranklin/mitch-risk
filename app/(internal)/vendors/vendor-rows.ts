export type VendorFindings = {
  openCount: number;
  severityDots: string[];
};

export type VendorRow = {
  id: string;
  name: string;
  contactEmail: string;
  tier: string | null;
  overallScore: number | null;
  tags: string[];
  lastAssessedAt: string | null;
  assessmentCount: number;
};

type VendorRowSource = {
  id: string;
  name: string;
  contactEmail: string;
  tier: string | null;
  overallScore: number | null;
  tags: string[] | null;
  lastAssessedAt: Date | null;
  _count: { assessments: number };
};

export function toVendorRows(
  vendors: VendorRowSource[],
  includeAssessmentData = true,
): VendorRow[] {
  return vendors.map((vendor) => ({
    id: vendor.id,
    name: vendor.name,
    contactEmail: vendor.contactEmail,
    tier: vendor.tier,
    overallScore: includeAssessmentData ? vendor.overallScore : null,
    tags: vendor.tags ?? [],
    lastAssessedAt: includeAssessmentData
      ? (vendor.lastAssessedAt?.toISOString() ?? null)
      : null,
    assessmentCount: includeAssessmentData ? vendor._count.assessments : 0,
  }));
}
