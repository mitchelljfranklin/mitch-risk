import { ShieldEllipsis } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { SettingsSection } from "@/components/settings-section";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS } from "@/lib/permissions";
import { getTrustCenterSettings } from "@/lib/settings";
import { TrustCenterSettingsForm } from "../trust-center-form";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const translations = await getTranslations("Admin.trustCenter");
  return { title: translations("metaTitle") };
}

export default async function AdminTrustCenterPage() {
  await requirePermission(PERMISSIONS.TRUSTCENTER_MANAGE);
  const translations = await getTranslations("Admin.trustCenter");
  const trustCenter = await getTrustCenterSettings();

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={ShieldEllipsis}
        title={translations("title")}
        description={translations("subtitle")}
      />

      <SettingsSection
        icon={ShieldEllipsis}
        title={translations("cardTitle")}
        description={translations("cardDescription")}
      >
        <TrustCenterSettingsForm
          enabled={trustCenter.enabled}
          intro={trustCenter.intro}
          contactEmail={trustCenter.contactEmail}
          includeInInvites={trustCenter.includeInInvites}
          pageLoadsPerMin={trustCenter.pageLoadsPerMin}
          downloadsPerMin={trustCenter.downloadsPerMin}
        />
      </SettingsSection>
    </div>
  );
}
