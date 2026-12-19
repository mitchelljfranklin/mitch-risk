import { Webhook } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { SettingsSection } from "@/components/settings-section";
import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS } from "@/lib/permissions";
import { canManageWebhookData } from "@/lib/webhooks";
import { resolveLandingPath } from "@/lib/landing";
import { listWebhookEndpoints } from "@/lib/db/webhooks";
import { WebhooksForm } from "../webhooks-form";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const translations = await getTranslations("Admin.webhooks");
  return { title: translations("metaTitle") };
}

export default async function AdminWebhooksPage() {
  const user = await requirePermission(PERMISSIONS.WEBHOOKS_MANAGE);
  if (!canManageWebhookData(user.permissions)) {
    redirect(resolveLandingPath(user.permissions));
  }
  const translations = await getTranslations("Admin.webhooks");
  const webhookEndpoints = await listWebhookEndpoints();

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={Webhook}
        title={translations("title")}
        description={translations("subtitle")}
      />

      <SettingsSection
        icon={Webhook}
        title={translations("cardTitle")}
        description={translations("cardDescription")}
      >
        <WebhooksForm endpoints={webhookEndpoints} />
      </SettingsSection>
    </div>
  );
}
