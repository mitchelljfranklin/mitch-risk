import { UserRound } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { PERMISSIONS } from "@/lib/permissions";
import { getUserAuthInfo } from "@/lib/db/users";

import { ProfileForm } from "./profile-form";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const translations = await getTranslations("Profile");
  return { title: translations("metaTitle") };
}

export default async function ProfilePage() {
  const user = await requirePermission(PERMISSIONS.PROFILE_VIEW);
  const translations = await getTranslations("Profile");
  const authInfo = await getUserAuthInfo(user.id);
  const hasLocalPassword = authInfo?.hasLocalPassword ?? true;
  const isSsoUser = authInfo?.isSsoUser ?? false;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={UserRound}
        title={translations("title")}
        description={translations("subtitle")}
      />

      <ProfileForm
        key={`${user.name ?? ""}:${user.email ?? ""}`}
        name={user.name ?? ""}
        email={user.email ?? ""}
        hasLocalPassword={hasLocalPassword}
        isSsoUser={isSsoUser}
      />
    </div>
  );
}
