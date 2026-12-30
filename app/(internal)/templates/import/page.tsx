import { ClipboardList } from "lucide-react";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { PageHeader } from "@/components/page-header";
import { SettingsSection } from "@/components/settings-section";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import { getTranslations } from "next-intl/server";
import { ImportTemplateForm } from "./import-form";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const translations = await getTranslations("Templates.import");
  return { title: translations("metadataTitle") };
}

export default async function ImportTemplatePage() {
  const user = await requirePermission(PERMISSIONS.TEMPLATES_CREATE);
  const translations = await getTranslations("Templates.import");
  const builderTranslations = await getTranslations("Templates.builder");
  const canViewTemplates = hasPermission(
    user.permissions,
    PERMISSIONS.TEMPLATES_VIEW,
  );

  return (
    <div className="flex w-full flex-col gap-6">
      <Breadcrumbs
        segments={[
          {
            label: builderTranslations("breadcrumbs.templates"),
            ...(canViewTemplates ? { href: "/templates" } : {}),
          },
          { label: translations("breadcrumb") },
        ]}
      />
      <PageHeader
        icon={ClipboardList}
        title={translations("title")}
        description={translations("subtitle")}
      />
      <SettingsSection icon={ClipboardList} title={translations("cardTitle")}>
        <ImportTemplateForm
          successHref={canViewTemplates ? "/templates" : null}
        />
      </SettingsSection>
    </div>
  );
}
