import { ClipboardCheck } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { Breadcrumbs } from "@/components/breadcrumbs";
import { PageHeader } from "@/components/page-header";
import { SettingsSection } from "@/components/settings-section";
import { NewAssessmentForm } from "@/components/new-assessment-form";
import { requirePermission } from "@/lib/auth";
import { resolveLandingPath } from "@/lib/landing";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import { defaultDueDateInput } from "@/lib/calendar-dates";
import { listPublishedTemplates } from "@/lib/db/templates";
import { listAssignableUsers } from "@/lib/db/users";
import { listVendorOptions } from "@/lib/db/vendors";
import { getAssessmentSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const translations = await getTranslations("Assessments.new");
  return { title: translations("breadcrumb") };
}

export default async function NewAssessmentPage() {
  const user = await requirePermission(PERMISSIONS.ASSESSMENTS_CREATE);
  await requirePermission(PERMISSIONS.VENDORS_VIEW);
  const translations = await getTranslations("Assessments.new");
  const shellTranslations = await getTranslations("Shell.workspace");
  const canViewAssessments = hasPermission(
    user.permissions,
    PERMISSIONS.ASSESSMENTS_VIEW,
  );

  const [vendors, templates, users, assessmentSettings] = await Promise.all([
    listVendorOptions(),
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
          {
            label: shellTranslations("assessments"),
            ...(canViewAssessments ? { href: "/assessments" } : {}),
          },
          { label: translations("breadcrumb") },
        ]}
      />
      <PageHeader icon={ClipboardCheck} title={translations("titleGeneric")} />
      <SettingsSection icon={ClipboardCheck} title={translations("cardTitle")}>
        <NewAssessmentForm
          vendors={vendors.map((vendor) => ({
            id: vendor.id,
            label: vendor.name,
          }))}
          templates={templates.map((template) => ({
            id: template.id,
            label: `${template.name} v${template.version}`,
          }))}
          reviewers={users.map((user) => ({ id: user.id, label: user.name }))}
          defaultReviewerId={user.id}
          defaultDueDate={defaultDueDate}
          cancelHref={
            canViewAssessments
              ? "/assessments"
              : resolveLandingPath(user.permissions)
          }
        />
      </SettingsSection>
    </div>
  );
}
