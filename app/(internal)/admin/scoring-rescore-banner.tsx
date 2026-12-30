import { getTranslations } from "next-intl/server";

import { InfoCallout } from "@/components/info-callout";
import { SubmitButton } from "@/components/ui/submit-button";
import { retryScoringRescoreAction } from "./actions";

export async function ScoringRescoreBanner() {
  const translations = await getTranslations("Admin.scoring");

  return (
    <InfoCallout tone="warning" title={translations("rescorePendingTitle")}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span>{translations("rescorePendingDescription")}</span>
        <form action={retryScoringRescoreAction}>
          <SubmitButton type="submit" variant="outline" size="sm">
            {translations("rescoreRetry")}
          </SubmitButton>
        </form>
      </div>
    </InfoCallout>
  );
}
