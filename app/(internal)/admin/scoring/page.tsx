import { Target } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { FlashToast } from "@/components/flash-toast";
import { PageHeader } from "@/components/page-header";
import { SettingsSection } from "@/components/settings-section";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS } from "@/lib/permissions";
import { coerceSearchParams, type RawSearchParams } from "@/lib/search-params";
import { getScoringRescorePending, getScoringSettings } from "@/lib/settings";
import { ScoringForm } from "../scoring-form";
import { ScoringRescoreBanner } from "../scoring-rescore-banner";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const translations = await getTranslations("Admin.scoring");
  return { title: translations("metaTitle") };
}

export default async function AdminScoringPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  await requirePermission(PERMISSIONS.SETTINGS_MANAGE);
  const [translations, scoring, rescorePending, rawSearchParams] =
    await Promise.all([
      getTranslations("Admin.scoring"),
      getScoringSettings(),
      getScoringRescorePending(),
      searchParams,
    ]);
  const searchParameters = coerceSearchParams(rawSearchParams);
  const rescoreResult = searchParameters.rescore;

  return (
    <div className="flex flex-col gap-6">
      {rescoreResult === "completed" ? (
        <FlashToast
          message={translations("rescoreRetrySuccess")}
          clearQueryParams={["rescore"]}
        />
      ) : null}
      {rescoreResult === "pending" ? (
        <FlashToast
          variant="info"
          message={translations("rescoreRetryPending")}
          clearQueryParams={["rescore"]}
        />
      ) : null}
      {rescoreResult === "failed" ? (
        <FlashToast
          variant="error"
          message={translations("rescoreRetryFailed")}
          clearQueryParams={["rescore"]}
        />
      ) : null}
      <PageHeader
        icon={Target}
        title={translations("title")}
        description={translations("subtitle")}
      />

      {rescorePending ? <ScoringRescoreBanner /> : null}

      <SettingsSection
        icon={Target}
        title={translations("cardTitle")}
        description={translations("cardDescription")}
      >
        <ScoringForm
          riskWeightCritical={scoring?.riskWeights.CRITICAL ?? 10}
          riskWeightHigh={scoring?.riskWeights.HIGH ?? 6}
          riskWeightMedium={scoring?.riskWeights.MEDIUM ?? 3}
          riskWeightLow={scoring?.riskWeights.LOW ?? 1}
          ragAmber={scoring?.ragThresholds.amber ?? 0.6}
          ragGreen={scoring?.ragThresholds.green ?? 0.85}
        />
      </SettingsSection>
    </div>
  );
}
