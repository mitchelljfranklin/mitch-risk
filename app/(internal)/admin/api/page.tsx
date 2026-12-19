import { Braces } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { SettingsSection } from "@/components/settings-section";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { ApiForm } from "../api-form";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const translations = await getTranslations("Admin.api");
  return { title: translations("metaTitle") };
}

export default async function AdminApiPage() {
  const user = await requirePermission(PERMISSIONS.API_MANAGE);
  const translations = await getTranslations("Admin.api");

  const [apiKeys, apiEnabled] = await Promise.all([
    prisma.apiKey.findMany({
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        prefix: true,
        disabled: true,
        expiresAt: true,
        lastUsedAt: true,
        requestCount: true,
        allowedIps: true,
        rateLimitPerMin: true,
        permissions: true,
        createdAt: true,
      },
    }),
    prisma.appSetting
      .findUnique({ where: { key: "api.enabled" } })
      .then((settingsResult) => settingsResult?.value === true),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={Braces}
        title={translations("title")}
        description={translations("subtitle")}
      />

      <SettingsSection
        icon={Braces}
        title={translations("cardTitle")}
        description={translations("cardDescription")}
      >
        <ApiForm
          enabled={apiEnabled}
          keys={apiKeys}
          allowedPermissions={user.permissions}
        />
      </SettingsSection>
    </div>
  );
}
