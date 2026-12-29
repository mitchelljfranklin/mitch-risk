import { notFound } from "next/navigation";
import { ClipboardCheck } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { Breadcrumbs } from "@/components/breadcrumbs";
import { PageHeader } from "@/components/page-header";
import { SettingsSection } from "@/components/settings-section";
import { NewAssessmentForm } from "@/components/new-assessment-form";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS } from "@/lib/permissions";
import { defaultDueDateInput } from "@/lib/calendar-dates";
import { listPublishedTemplates } from "@/lib/db/templates";
import { listAssignableUsers } from "@/lib/db/users";
import { getVendor } from "@/lib/db/vendors";
import { getAssessmentSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const translations = await getTranslations("Assessments.new");
  return { title: translations("breadcrumb") };
}

type NewAssessmentPageProps = {
  params: Promise<{ vendorId: string }>;
};

export default async function NewAssessmentPage({
  params,
}: NewAssessmentPageProps) {
  await requirePermission(PERMISSIONS.ASSESSMENTS_CREATE);
  await requirePermission(PERMISSIONS.VENDORS_VIEW);
  const translations = await getTranslations("Assessments.new");
  const shellTranslations = await getTranslations("Shell.workspace");
  const { vendorId } = await params;
  const vendor = await getVendor(vendorId);
  if (!vendor) {
    notFound();
  }

  const [templates, users, assessmentSettings] = await Promise.all([
    listPublishedTemplates(),
    listAssignableUsers(),
    getAssessmentSettings(),
  ]);
  const defaultDueDate = defaultDueDateInput(
    new Date(),
    assessmentSettings.defaultDueInDays,
  );

  return (
    <div className="flex w-full flex-col gap-6">
      <Breadcrumbs
        segments={[
          { label: shellTranslations("vendors"), href: "/vendors" },
          { label: vendor.name, href: `/vendors/${vendor.id}` },
          { label: translations("breadcrumb") },
        ]}
      />
      <PageHeader
        icon={ClipboardCheck}
        title={translations("title", { vendorName: vendor.name })}
      />
      <SettingsSection icon={ClipboardCheck} title={translations("cardTitle")}>
        <NewAssessmentForm
          vendorId={vendor.id}
          templates={templates.map((template) => ({
            id: template.id,
            label: `${template.name} v${template.version}`,
          }))}
          reviewers={users.map((user) => ({ id: user.id, label: user.name }))}
          defaultDueDate={defaultDueDate}
          cancelHref={`/vendors/${vendor.id}`}
        />
      </SettingsSection>
    </div>
  );
}
