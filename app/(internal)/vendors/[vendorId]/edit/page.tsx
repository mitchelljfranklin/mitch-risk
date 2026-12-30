import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Building2 } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { Breadcrumbs } from "@/components/breadcrumbs";
import { PageHeader } from "@/components/page-header";
import { SettingsSection } from "@/components/settings-section";
import { VendorForm } from "@/components/vendor-form";
import { updateVendorAction } from "@/lib/actions/vendors";
import { requirePermission } from "@/lib/auth";
import { resolveLandingPath } from "@/lib/landing";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import { getVendor } from "@/lib/db/vendors";
import { listAssignableUsers } from "@/lib/db/users";
import { listVendorAttachments } from "@/lib/db/vendors";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const translations = await getTranslations("Vendors");
  return { title: translations("edit.title") };
}

type EditVendorPageProps = {
  params: Promise<{ vendorId: string }>;
};

export default async function EditVendorPage({ params }: EditVendorPageProps) {
  const user = await requirePermission(PERMISSIONS.VENDORS_EDIT);
  const canViewVendors = hasPermission(
    user.permissions,
    PERMISSIONS.VENDORS_VIEW,
  );
  const { vendorId } = await params;
  const [vendor, assignableOwners, attachmentRows] = await Promise.all([
    getVendor(vendorId),
    listAssignableUsers(),
    listVendorAttachments(vendorId),
  ]);
  if (!vendor) {
    notFound();
  }
  const owners =
    vendor.owner &&
    !assignableOwners.some((owner) => owner.id === vendor.ownerId)
      ? [...assignableOwners, vendor.owner]
      : assignableOwners;

  const attachments = attachmentRows.map((attachment) => ({
    id: attachment.id,
    fileName: attachment.fileName,
    displayName: attachment.displayName,
    sizeBytes: attachment.sizeBytes,
    createdAt: attachment.createdAt.toISOString(),
  }));
  const translations = await getTranslations("Vendors");

  return (
    <div className="flex w-full flex-col gap-6">
      <Breadcrumbs
        segments={[
          {
            label: translations("title"),
            ...(canViewVendors ? { href: "/vendors" } : {}),
          },
          {
            label: vendor.name,
            ...(canViewVendors ? { href: `/vendors/${vendor.id}` } : {}),
          },
          { label: translations("edit.breadcrumb") },
        ]}
      />
      <PageHeader icon={Building2} title={translations("edit.title")} />
      <SettingsSection
        icon={Building2}
        title={translations("edit.cardTitle")}
        description={translations("edit.cardDescription")}
      >
        <VendorForm
          action={updateVendorAction}
          vendorId={vendor.id}
          cancelHref={
            canViewVendors
              ? `/vendors/${vendor.id}`
              : resolveLandingPath(user.permissions)
          }
          owners={owners}
          attachments={attachments}
          defaults={{
            name: vendor.name,
            externalId: vendor.externalId ?? "",
            contactName: vendor.contactName ?? "",
            contactEmail: vendor.contactEmail,
            tier: vendor.tier ?? "",
            website: vendor.website ?? "",
            notes: vendor.notes ?? "",
            serviceDescription: vendor.serviceDescription ?? "",
            dataSensitivity: vendor.dataSensitivity ?? "",
            contractRenewalDate: vendor.contractRenewalDate
              ? vendor.contractRenewalDate.toISOString().slice(0, 10)
              : "",
            contractValue: vendor.contractValue ?? "",
            geographicRisk: vendor.geographicRisk ?? "",
            tags: vendor.tags?.join(", ") ?? "",
            ownerId: vendor.ownerId ?? "",
          }}
        />
      </SettingsSection>
    </div>
  );
}
