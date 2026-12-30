import { coerceSearchParams, type RawSearchParams } from "@/lib/search-params";
import { Users } from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { SettingsSection } from "@/components/settings-section";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS, arePermissionsSubset } from "@/lib/permissions";
import { listStaffAccounts } from "@/lib/db/users";
import { listRoles } from "@/lib/db/roles";
import { FlashToast } from "@/components/flash-toast";
import { UsersManager } from "../users-manager";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const translations = await getTranslations("Admin.users");
  return { title: translations("metaTitle") };
}

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const user = await requirePermission(PERMISSIONS.USERS_MANAGE);
  const translations = await getTranslations("Admin.users");
  const dateFormatter = await getFormatter();
  const sp = coerceSearchParams(await searchParams);
  const [staffAccounts, roles] = await Promise.all([
    listStaffAccounts(),
    listRoles(),
  ]);
  const roleOptions = roles
    .filter((role) => arePermissionsSubset(role.permissions, user.permissions))
    .map((role) => ({ id: role.id, name: role.name }));

  const now = new Date().getTime();
  const staffViews = staffAccounts.map(({ rolePermissions, ...account }) => {
    const created = new Date(account.createdAt).getTime();
    const lastActive = new Date(account.lastActiveAt).getTime();
    const neverSignedIn = lastActive <= created;
    const status: "active" | "invited" | "disabled" = account.disabled
      ? "disabled"
      : neverSignedIn
        ? "invited"
        : "active";

    let lastActiveLabel = translations("neverSignedIn");
    if (!neverSignedIn) {
      const elapsed = now - lastActive;
      if (elapsed < 60_000) {
        lastActiveLabel = translations("now");
      } else if (elapsed < 24 * 60 * 60 * 1000) {
        lastActiveLabel = dateFormatter.relativeTime(new Date(lastActive), now);
      } else if (elapsed < 48 * 60 * 60 * 1000) {
        lastActiveLabel = translations("yesterday");
      } else {
        lastActiveLabel = dateFormatter.dateTime(new Date(lastActive), {
          day: "2-digit",
          month: "short",
          year: "numeric",
        });
      }
    }

    return {
      ...account,
      canManage: arePermissionsSubset(rolePermissions, user.permissions),
      status,
      lastActiveLabel,
    };
  });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={Users}
        title={translations("title")}
        description={translations("subtitle")}
      />

      {sp.userError ? (
        <FlashToast
          key={sp.userErrorId ?? sp.userError}
          variant="error"
          message={sp.userError}
          clearQueryParams={["userError", "userErrorId"]}
        />
      ) : null}

      <SettingsSection
        icon={Users}
        title={translations("cardTitle")}
        description={translations("cardDescription")}
      >
        <UsersManager
          users={staffViews}
          roles={roleOptions}
          currentUserId={user.id}
        />
      </SettingsSection>
    </div>
  );
}
