import { Upload } from "lucide-react";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { PageHeader } from "@/components/page-header";
import { SettingsSection } from "@/components/settings-section";
import { FrameworkImportForm } from "./import-form";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS } from "@/lib/permissions";
import { getTranslations } from "next-intl/server";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const translations = await getTranslations("Frameworks.import");
  return { title: translations("metadataTitle") };
}

export default async function ImportFrameworkPage() {
  await requirePermission(PERMISSIONS.FRAMEWORKS_EDIT);
  const translations = await getTranslations("Frameworks.import");
  const listTranslations = await getTranslations("Frameworks.list");

  return (
    <div className="flex w-full flex-col gap-6">
      <Breadcrumbs
        segments={[
          { label: listTranslations("title"), href: "/frameworks" },
          { label: translations("breadcrumb") },
        ]}
      />
      <PageHeader
        icon={Upload}
        title={translations("title")}
        description={translations("subtitle")}
      />
      <SettingsSection icon={Upload} title={translations("cardTitle")}>
        <FrameworkImportForm />
      </SettingsSection>
    </div>
  );
}
