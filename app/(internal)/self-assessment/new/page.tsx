import Link from "next/link";
import { ClipboardPenLine, Upload } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { Breadcrumbs } from "@/components/breadcrumbs";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { SettingsSection } from "@/components/settings-section";
import { Button } from "@/components/ui/button";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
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
  const canViewTemplates = hasPermission(
    user.permissions,
    PERMISSIONS.TEMPLATES_VIEW,
  );
  const canImportTemplates = hasPermission(
    user.permissions,
    PERMISSIONS.TEMPLATES_EDIT,
  );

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
      {templates.length === 0 ? (
        <SettingsSection
          icon={ClipboardPenLine}
          title={translations("cardTitle")}
        >
          <div className="flex flex-col items-center gap-4">
            <EmptyState
              icon="templates"
              title={translations("emptyTitle")}
              description={translations("emptyDescription")}
            />
            <div className="flex flex-wrap justify-center gap-2">
              {canViewTemplates ? (
                <Button asChild size="sm">
                  <Link href="/templates">{translations("goToTemplates")}</Link>
                </Button>
              ) : null}
              {canImportTemplates ? (
                <Button asChild variant="outline" size="sm">
                  <Link href="/templates/import">
                    <Upload aria-hidden="true" className="size-4" />
                    {translations("importTemplate")}
                  </Link>
                </Button>
              ) : null}
            </div>
          </div>
        </SettingsSection>
      ) : (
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
      )}
    </div>
  );
}
