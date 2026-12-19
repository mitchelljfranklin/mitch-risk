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

export function toVendorRows(vendors: VendorRowSource[]): VendorRow[] {
  return vendors.map((vendor) => ({
    id: vendor.id,
    name: vendor.name,
    contactEmail: vendor.contactEmail,
    tier: vendor.tier,
    overallScore: vendor.overallScore,
    tags: vendor.tags ?? [],
    lastAssessedAt: vendor.lastAssessedAt?.toISOString() ?? null,
    assessmentCount: vendor._count.assessments,
  }));
}
