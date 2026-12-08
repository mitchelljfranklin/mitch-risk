import { notFound } from "next/navigation";
import { ClipboardPenLine } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { Breadcrumbs } from "@/components/breadcrumbs";
import { PageHeader } from "@/components/page-header";
import { SettingsSection } from "@/components/settings-section";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS } from "@/lib/permissions";
import { listPublishedTemplates } from "@/lib/db/templates";
import { findOrCreateInternalVendor } from "@/lib/db/vendors";

import { NewSelfAssessmentForm } from "./new-self-assessment-form";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const translations = await getTranslations("SelfAssessment.new");
  return { title: translations("metaTitle") };
}

export default async function NewSelfAssessmentPage() {
  const user = await requirePermission(PERMISSIONS.ASSESSMENTS_CREATE);
  const translations = await getTranslations("SelfAssessment.new");
  const listTranslations = await getTranslations("SelfAssessment");

  const vendor = await findOrCreateInternalVendor(user.id, "My Organization");

  const templates = await listPublishedTemplates();

  if (templates.length === 0) {
    notFound();
  }

  return (
    <div className="flex w-full flex-col gap-6">
      <Breadcrumbs
        segments={[
          {
            label: listTranslations("title"),
            href: "/self-assessment",
          },
          { label: translations("breadcrumb") },
        ]}
      />
      <PageHeader icon={ClipboardPenLine} title={translations("title")} />
      <SettingsSection
        icon={ClipboardPenLine}
        title={translations("cardTitle")}
      >
        <NewSelfAssessmentForm
          vendorId={vendor.id}
          templates={templates.map((template) => ({
            id: template.id,
            label: `${template.name} v${template.version}`,
          }))}
        />
      </SettingsSection>
    </div>
  );
}
