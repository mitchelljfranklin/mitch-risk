import { Building2 } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import { getAppearanceSettings, getOrganizationSettings } from "@/lib/settings";
import { OrganizationForm } from "../organization-form";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const translations = await getTranslations("Admin.general");
  return { title: translations("metaTitle") };
}

export default async function AdminGeneralPage() {
  const user = await requirePermission(PERMISSIONS.SETTINGS_MANAGE);
  const translations = await getTranslations("Admin.general");
  const [organization, appearance] = await Promise.all([
    getOrganizationSettings(),
    getAppearanceSettings(),
  ]);
  const canManageEmail = hasPermission(
    user.permissions,
    PERMISSIONS.SECURITY_MANAGE,
  );
  const canManageTrustCenter = hasPermission(
    user.permissions,
    PERMISSIONS.TRUSTCENTER_MANAGE,
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={Building2}
        title={translations("title")}
        description={translations("subtitle")}
      />

      <OrganizationForm
        name={organization.name}
        supportEmail={organization.supportEmail}
        defaultLocale={organization.defaultLocale}
        hasLogo={Boolean(appearance.logoKey)}
        logoKey={appearance.logoKey ?? ""}
        canManageEmail={canManageEmail}
        canManageTrustCenter={canManageTrustCenter}
      />
    </div>
  );
}
