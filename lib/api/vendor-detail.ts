import { getVendor } from "@/lib/db/vendors";
import { getVendorProfile } from "@/lib/db/compliance";
import { getCustomerResponsibilityCompliance } from "@/lib/db/customer-responsibility";

type VendorWithRelations = NonNullable<Awaited<ReturnType<typeof getVendor>>>;
type VendorAttachment = {
  id: string;
  fileName: string;
  displayName: string | null;
  mimeType: string;
  sizeBytes: number;
  createdAt: Date;
};

export function buildVendorDetailResponse(
  vendor: VendorWithRelations,
  profile: Awaited<ReturnType<typeof getVendorProfile>>,
  responsibilityCompliance: Awaited<
    ReturnType<typeof getCustomerResponsibilityCompliance>
  >,
  options: {
    includeAssessmentData: boolean;
    attachments: readonly VendorAttachment[];
  },
) {
  return {
    id: vendor.id,
    name: vendor.name,
    externalId: vendor.externalId,
    contactName: vendor.contactName,
    contactEmail: vendor.contactEmail,
    tier: vendor.tier,
    website: vendor.website,
    notes: vendor.notes,
    serviceDescription: vendor.serviceDescription,
    dataSensitivity: vendor.dataSensitivity,
    contractRenewalDate: vendor.contractRenewalDate,
    contractValue: vendor.contractValue,
    geographicRisk: vendor.geographicRisk,
    tags: vendor.tags ?? [],
    ownerId: vendor.ownerId,
    owner: vendor.owner
      ? { id: vendor.owner.id, name: vendor.owner.name }
      : null,
    attachments: options.attachments.map((attachment) => ({
      id: attachment.id,
      fileName: attachment.fileName,
      displayName: attachment.displayName,
      mimeType: attachment.mimeType,
      sizeBytes: attachment.sizeBytes,
      createdAt: attachment.createdAt,
    })),
    overallScore: options.includeAssessmentData ? vendor.overallScore : null,
    lastAssessedAt: options.includeAssessmentData
      ? vendor.lastAssessedAt
      : null,
    assessments: options.includeAssessmentData
      ? vendor.assessments.map((assessment) => ({
          id: assessment.id,
          title: assessment.title,
          status: assessment.status,
          score: assessment.score,
          templateName: assessment.template?.name ?? null,
          templateVersion: assessment.template?.version ?? null,
        }))
      : [],
    domainBreakdown: options.includeAssessmentData
      ? (profile?.domainBreakdown ?? [])
      : [],
    history: options.includeAssessmentData ? (profile?.history ?? []) : [],
    customerResponsibilityCompliance: responsibilityCompliance,
  };
}
