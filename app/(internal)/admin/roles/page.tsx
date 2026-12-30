import { coerceSearchParams, type RawSearchParams } from "@/lib/search-params";
import { ShieldCheck } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { SettingsSection } from "@/components/settings-section";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS } from "@/lib/permissions";
import { listRoles } from "@/lib/db/roles";
import { FlashToast } from "@/components/flash-toast";
import { RolesManager } from "../roles-manager";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const translations = await getTranslations("Admin.roles");
  return { title: translations("metaTitle") };
}

export default async function AdminRolesPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const user = await requirePermission(PERMISSIONS.ROLES_MANAGE);
  const translations = await getTranslations("Admin.roles");
  const sp = coerceSearchParams(await searchParams);
  const roles = await listRoles();
  const roleViews = roles.map((role) => ({
    id: role.id,
    name: role.name,
    description: role.description,
    permissions: role.permissions,
    isSystem: role.isSystem,
    userCount: role._count.users,
  }));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={ShieldCheck}
        title={translations("title")}
        description={translations("subtitle")}
      />

      {sp.roleError ? (
        <FlashToast
          key={sp.roleErrorId ?? sp.roleError}
          variant="error"
          message={sp.roleError}
          clearQueryParams={["roleError", "roleErrorId"]}
        />
      ) : null}
      <SettingsSection
        icon={ShieldCheck}
        title={translations("cardTitle")}
        description={translations("cardDescription")}
      >
        <RolesManager
          roles={roleViews}
          actorPermissions={user.permissions}
          actorRoleId={user.roleId}
        />
      </SettingsSection>
    </div>
  );
}
