import { Building2 } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { SettingsSection } from "@/components/settings-section";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS } from "@/lib/permissions";
import { getOrganizationSettings } from "@/lib/settings";
import { OrganizationForm } from "../organization-form";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const translations = await getTranslations("Admin.general");
  return { title: translations("metaTitle") };
}

export default async function AdminGeneralPage() {
  await requirePermission(PERMISSIONS.SETTINGS_MANAGE);
  const translations = await getTranslations("Admin.general");
  const organization = await getOrganizationSettings();

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={Building2}
        title={translations("title")}
        description={translations("subtitle")}
      />

      <SettingsSection
        icon={Building2}
        title={translations("cardTitle")}
        description={translations("cardDescription")}
      >
        <OrganizationForm
          name={organization.name}
          supportEmail={organization.supportEmail}
          defaultLocale={organization.defaultLocale}
        />
      </SettingsSection>
    </div>
  );
}
