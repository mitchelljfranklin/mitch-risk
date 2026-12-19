import { ClipboardList } from "lucide-react";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { PageHeader } from "@/components/page-header";
import { SettingsSection } from "@/components/settings-section";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS } from "@/lib/permissions";
import { getTranslations } from "next-intl/server";

import { NewTemplateForm } from "./new-template-form";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const translations = await getTranslations("Templates.new");
  return { title: translations("title") };
}

export default async function NewTemplatePage() {
  await requirePermission(PERMISSIONS.TEMPLATES_CREATE);
  const translations = await getTranslations("Templates.new");
  const builderTranslations = await getTranslations("Templates.builder");

  return (
    <div className="flex w-full flex-col gap-6">
      <Breadcrumbs
        segments={[
          {
            label: builderTranslations("breadcrumbs.templates"),
            href: "/templates",
          },
          { label: translations("breadcrumb") },
        ]}
      />
      <PageHeader icon={ClipboardList} title={translations("title")} />
      <SettingsSection icon={ClipboardList} title={translations("cardTitle")}>
        <NewTemplateForm />
      </SettingsSection>
    </div>
  );
}
