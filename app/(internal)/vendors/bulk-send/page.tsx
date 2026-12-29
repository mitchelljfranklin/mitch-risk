import { Send } from "lucide-react";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { PageHeader } from "@/components/page-header";

import { getTranslations } from "next-intl/server";
import { requirePermission } from "@/lib/auth";
import { defaultDueDateInput } from "@/lib/calendar-dates";
import { PERMISSIONS } from "@/lib/permissions";
import { listPublishedTemplates } from "@/lib/db/templates";
import { listAllVendorsBasic } from "@/lib/db/vendors";
import { listAssignableUsers } from "@/lib/db/users";
import { getAssessmentSettings } from "@/lib/settings";

import { BulkSendForm } from "./bulk-send-form";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const translations = await getTranslations("BulkSend");
  return { title: translations("metaTitle") };
}

export default async function BulkSendPage() {
  await requirePermission(PERMISSIONS.ASSESSMENTS_CREATE);
  await requirePermission(PERMISSIONS.VENDORS_VIEW);
  const translations = await getTranslations("BulkSend");
  const shellTranslations = await getTranslations("Shell.workspace");

  const [vendors, templates, users, assessmentSettings] = await Promise.all([
    listAllVendorsBasic(),
    listPublishedTemplates(),
    listAssignableUsers(),
    getAssessmentSettings(),
  ]);
  const defaultDueDate = defaultDueDateInput(
    new Date(),
    assessmentSettings.defaultDueInDays,
  );

  const reviewers = users.map((user) => ({ id: user.id, label: user.name }));
  const templateOptions = templates.map((template) => ({
    id: template.id,
    label: `${template.name} v${template.version}`,
  }));

  return (
    <div className="flex flex-col gap-6">
      <Breadcrumbs
        segments={[
          { label: shellTranslations("vendors"), href: "/vendors" },
          { label: translations("breadcrumb") },
        ]}
      />
      <PageHeader
        icon={Send}
        title={translations("title")}
        description={translations("subtitle")}
      />

      <BulkSendForm
        vendors={vendors.map((vendor) => ({
          id: vendor.id,
          name: vendor.name,
          contactEmail: vendor.contactEmail,
          tier: vendor.tier,
        }))}
        templates={templateOptions}
        reviewers={reviewers}
        defaultDueDate={defaultDueDate}
      />
    </div>
  );
}
