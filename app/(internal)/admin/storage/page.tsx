import { HardDrive } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { SettingsSection } from "@/components/settings-section";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS } from "@/lib/permissions";
import { getFileSettings, getStorageSettingsView } from "@/lib/settings";
import { StorageForm } from "../storage-form";
import { UploadsForm } from "../uploads-form";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const translations = await getTranslations("Admin.storage");
  return { title: translations("metaTitle") };
}

export default async function AdminStoragePage() {
  await requirePermission(PERMISSIONS.SETTINGS_MANAGE);
  const translations = await getTranslations("Admin.storage");
  const storageSettings = await getStorageSettingsView();
  const files = await getFileSettings();

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={HardDrive}
        title={translations("title")}
        description={translations("subtitle")}
      />

      <SettingsSection
        icon={HardDrive}
        title={translations("fileStorageTitle")}
        description={translations("fileStorageDescription")}
      >
        <StorageForm defaults={storageSettings} />
      </SettingsSection>

      <SettingsSection
        icon={HardDrive}
        title={translations("uploadConstraintsTitle")}
        description={translations("uploadConstraintsDescription")}
      >
        <UploadsForm
          maxUploadMb={files.maxUploadMb}
          allowedExtensions={files.allowedExtensions}
        />
      </SettingsSection>
    </div>
  );
}
