import { Gauge } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { SettingsSection } from "@/components/settings-section";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS } from "@/lib/permissions";
import { getAssessmentSettings } from "@/lib/settings";
import { RateLimitsForm } from "../rate-limits-form";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const translations = await getTranslations("Admin.rateLimits");
  return { title: translations("metaTitle") };
}

export default async function AdminRateLimitsPage() {
  await requirePermission(PERMISSIONS.SETTINGS_MANAGE);
  const translations = await getTranslations("Admin.rateLimits");
  const assessment = await getAssessmentSettings();

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={Gauge}
        title={translations("title")}
        description={translations("subtitle")}
      />

      <SettingsSection
        icon={Gauge}
        title={translations("cardTitle")}
        description={translations("cardDescription")}
      >
        <RateLimitsForm
          portalPageLoadsPerMin={assessment.portalPageLoadsPerMin}
          portalUploadsPerMin={assessment.portalUploadsPerMin}
          portalSubmitPerMin={assessment.portalSubmitPerMin}
          portalCommentPerMin={assessment.portalCommentPerMin}
          portalPasswordAttemptsPerMin={assessment.portalPasswordAttemptsPerMin}
          passwordResetPerMin={assessment.passwordResetPerMin}
          breakGlassPerMin={assessment.breakGlassPerMin}
        />
      </SettingsSection>
    </div>
  );
}
