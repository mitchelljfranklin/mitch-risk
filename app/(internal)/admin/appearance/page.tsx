import { Palette } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS } from "@/lib/permissions";
import { getAppearanceSettings, getOrganizationSettings } from "@/lib/settings";
import { AppearanceForm } from "../appearance-form";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const translations = await getTranslations("Admin.appearance");
  return { title: translations("metaTitle") };
}

export default async function AdminAppearancePage() {
  await requirePermission(PERMISSIONS.SETTINGS_MANAGE);
  const translations = await getTranslations("Admin.appearance");
  const [appearance, organization] = await Promise.all([
    getAppearanceSettings(),
    getOrganizationSettings(),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={Palette}
        title={translations("title")}
        description={translations("subtitle")}
      />

      <AppearanceForm
        primaryHex={appearance.primaryHex}
        secondaryHex={appearance.secondaryHex}
        hasLogo={Boolean(appearance.logoKey)}
        logoKey={appearance.logoKey ?? ""}
        borderRadius={appearance.borderRadius}
        pageWidth={appearance.pageWidth}
        orgName={organization.name}
      />
    </div>
  );
}
