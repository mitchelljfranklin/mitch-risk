import { HardDrive } from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";

import { InfoCallout } from "@/components/info-callout";
import { PageHeader } from "@/components/page-header";
import { SectionCard } from "@/components/section-card";
import { SettingsSection } from "@/components/settings-section";
import { Badge } from "@/components/ui/badge";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS } from "@/lib/permissions";
import {
  getFileSettings,
  getStorageSettingsView,
  getStorageTestResult,
} from "@/lib/settings";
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
  const formTranslations = await getTranslations("Admin.storage.form");
  const formatter = await getFormatter();
  const [storageSettings, files, lastTest] = await Promise.all([
    getStorageSettingsView(),
    getFileSettings(),
    getStorageTestResult(),
  ]);

  const providerLabel = formTranslations(storageSettings.provider);
  const currentProviderTest =
    lastTest && lastTest.provider === storageSettings.provider
      ? lastTest
      : null;
  const testedAt = currentProviderTest
    ? new Date(currentProviderTest.testedAt)
    : null;
  const validTestedAt =
    testedAt && !Number.isNaN(testedAt.getTime()) ? testedAt : null;
  const lastTestForProvider =
    currentProviderTest && validTestedAt
      ? { ...currentProviderTest, testedAt: validTestedAt }
      : null;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={HardDrive}
        title={translations("title")}
        description={translations("subtitle")}
      />

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px] xl:items-start">
        <div className="flex min-w-0 flex-col gap-4">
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

        <aside className="min-w-0">
          <SectionCard title={translations("statusTitle")}>
            <div className="flex flex-col gap-4 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">
                  {translations("statusProvider")}
                </span>
                <Badge variant="secondary">{providerLabel}</Badge>
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-muted-foreground">
                  {translations("statusLastTest")}
                </span>
                {lastTestForProvider ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge
                      className={
                        lastTestForProvider.ok
                          ? "bg-success/10 text-success-text"
                          : "bg-destructive/10 text-destructive-text"
                      }
                    >
                      {lastTestForProvider.ok
                        ? translations("statusTestOk")
                        : translations("statusTestFailed")}
                    </Badge>
                    <span className="text-muted-foreground text-xs tabular-nums">
                      {formatter.dateTime(lastTestForProvider.testedAt, {
                        dateStyle: "medium",
                        timeStyle: "short",
                        timeZone: "UTC",
                      })}
                    </span>
                  </div>
                ) : (
                  <span className="text-muted-foreground text-xs">
                    {translations("statusNeverTested")}
                  </span>
                )}
              </div>
              {storageSettings.provider === "local" ? (
                <p className="text-muted-foreground text-xs">
                  {translations("statusLocalPath")}
                </p>
              ) : null}
              <div className="border-border/60 flex flex-col gap-1 border-t pt-4">
                <p className="font-medium">
                  {translations("statusSweepTitle")}
                </p>
                <p className="text-muted-foreground text-xs">
                  {translations("statusSweepBody")}
                </p>
              </div>
              <InfoCallout tone="warning">
                {formTranslations("migrationNote")}
              </InfoCallout>
            </div>
          </SectionCard>
        </aside>
      </div>
    </div>
  );
}
