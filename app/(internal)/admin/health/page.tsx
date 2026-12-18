import Link from "next/link";
import { ArrowRight, HeartPulse } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import { HealthTab } from "../health-tab";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const translations = await getTranslations("Admin.health");
  return { title: translations("metaTitle") };
}

export default async function AdminHealthPage() {
  const user = await requirePermission(PERMISSIONS.SETTINGS_MANAGE);
  const translations = await getTranslations("Admin.health");
  const canConfigureBoardPack =
    hasPermission(user.permissions, PERMISSIONS.ASSESSMENTS_VIEW) &&
    hasPermission(user.permissions, PERMISSIONS.VENDORS_VIEW);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={HeartPulse}
        title={translations("title")}
        description={translations("subtitle")}
        actions={
          <Button asChild variant="outline" size="sm">
            <Link href="/admin/scheduling">
              {translations("openScheduling")}
              <ArrowRight
                aria-hidden="true"
                className="size-4 rtl:rotate-180"
              />
            </Link>
          </Button>
        }
      />
      <HealthTab canConfigureBoardPack={canConfigureBoardPack} />
    </div>
  );
}
