import { HeartPulse } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { PERMISSIONS } from "@/lib/permissions";
import { HealthTab } from "../health-tab";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const translations = await getTranslations("Admin.health");
  return { title: translations("metaTitle") };
}

export default async function AdminHealthPage() {
  await requirePermission(PERMISSIONS.SETTINGS_MANAGE);
  const translations = await getTranslations("Admin.health");

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={HeartPulse}
        title={translations("title")}
        description={translations("subtitle")}
      />
      <HealthTab />
    </div>
  );
}
