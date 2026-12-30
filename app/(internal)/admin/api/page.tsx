import { Braces } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { SettingsSection } from "@/components/settings-section";
import { canManageApiKey } from "@/lib/api-key-policy";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS } from "@/lib/permissions";
import { listApiKeysForAdmin } from "@/lib/db/api-keys";
import { getApiEnabled } from "@/lib/settings";
import { ApiForm } from "../api-form";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const translations = await getTranslations("Admin.api");
  return { title: translations("metaTitle") };
}

export default async function AdminApiPage() {
  const user = await requirePermission(PERMISSIONS.API_MANAGE);
  const translations = await getTranslations("Admin.api");

  const [allApiKeys, apiEnabled] = await Promise.all([
    listApiKeysForAdmin(),
    getApiEnabled(),
  ]);
  const apiKeys = allApiKeys
    .filter((apiKey) =>
      canManageApiKey({
        actorPermissions: user.permissions,
        key: apiKey,
      }),
    )
    .map((apiKey) => ({
      id: apiKey.id,
      name: apiKey.name,
      prefix: apiKey.prefix,
      disabled: apiKey.disabled,
      expiresAt: apiKey.expiresAt,
      lastUsedAt: apiKey.lastUsedAt,
      requestCount: apiKey.requestCount,
      allowedIps: apiKey.allowedIps,
      rateLimitPerMin: apiKey.rateLimitPerMin,
      permissions: apiKey.permissions,
      createdAt: apiKey.createdAt,
    }));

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
