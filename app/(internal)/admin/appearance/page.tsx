import { Palette } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { SettingsSection } from "@/components/settings-section";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS } from "@/lib/permissions";
import { getAppearanceSettings } from "@/lib/settings";
import { AppearanceForm } from "../appearance-form";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const translations = await getTranslations("Admin.appearance");
  return { title: translations("metaTitle") };
}

export default async function AdminAppearancePage() {
  await requirePermission(PERMISSIONS.SETTINGS_MANAGE);
  const translations = await getTranslations("Admin.appearance");
  const appearance = await getAppearanceSettings();

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={Palette}
        title={translations("title")}
        description={translations("subtitle")}
      />

      <SettingsSection
        icon={Palette}
        title={translations("cardTitle")}
        description={translations("cardDescription")}
      >
        <AppearanceForm
          primaryHex={appearance.primaryHex}
          secondaryHex={appearance.secondaryHex}
          hasLogo={Boolean(appearance.logoKey)}
          logoKey={appearance.logoKey ?? ""}
          ragGreenHex={appearance.ragGreenHex}
          ragAmberHex={appearance.ragAmberHex}
          ragRedHex={appearance.ragRedHex}
          ragUnscoredHex={appearance.ragUnscoredHex}
          borderRadius={appearance.borderRadius}
          pageWidth={appearance.pageWidth}
        />
      </SettingsSection>
    </div>
  );
}
