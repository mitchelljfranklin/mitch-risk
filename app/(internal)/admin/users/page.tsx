import { Users } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { SettingsSection } from "@/components/settings-section";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS, arePermissionsSubset } from "@/lib/permissions";
import { listStaffAccounts } from "@/lib/db/users";
import { listRoles } from "@/lib/db/roles";
import { UsersManager } from "../users-manager";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const translations = await getTranslations("Admin.users");
  return { title: translations("metaTitle") };
}

export default async function AdminUsersPage() {
  const user = await requirePermission(PERMISSIONS.USERS_MANAGE);
  const translations = await getTranslations("Admin.users");
  const [staffAccounts, roles] = await Promise.all([
    listStaffAccounts(),
    listRoles(),
  ]);
  const roleOptions = roles
    .filter((role) => arePermissionsSubset(role.permissions, user.permissions))
    .map((role) => ({ id: role.id, name: role.name }));

  const staffViews = staffAccounts.map(({ rolePermissions, ...account }) => ({
    ...account,
    canManage: arePermissionsSubset(rolePermissions, user.permissions),
  }));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={Users}
        title={translations("title")}
        description={translations("subtitle")}
      />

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
