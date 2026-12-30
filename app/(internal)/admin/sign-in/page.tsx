import { KeyRound, ShieldCheck } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { SettingsSection } from "@/components/settings-section";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS, arePermissionsSubset } from "@/lib/permissions";
import {
  getAssessmentSettings,
  getBreakGlassHash,
  getSsoSettings,
  getSsoSecretConfigured,
} from "@/lib/settings";
import { listRoles } from "@/lib/db/roles";
import { SsoForm } from "../sso-form";
import { SignInSecurityForm } from "../sign-in-security-form";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const translations = await getTranslations("Admin.signIn");
  return { title: translations("metaTitle") };
}

export default async function AdminSignInPage() {
  const user = await requirePermission(PERMISSIONS.SECURITY_MANAGE);
  const translations = await getTranslations("Admin.signIn");

  const [sso, ssoSecrets, roles, assessment] = await Promise.all([
    getSsoSettings(),
    getSsoSecretConfigured(),
    listRoles(),
    getAssessmentSettings(),
  ]);
  const roleOptions = roles
    .filter((role) => arePermissionsSubset(role.permissions, user.permissions))
    .map((role) => ({ id: role.id, name: role.name }));
  const storedAutoProvisionRole = roles.find(
    (role) => role.id === sso.autoProvisionRoleId,
  );
  const autoProvisionRoleLocked = Boolean(
    storedAutoProvisionRole &&
    !arePermissionsSubset(
      storedAutoProvisionRole.permissions,
      user.permissions,
    ),
  );
  const selectableAutoProvisionRoleId = roleOptions.some(
    (role) => role.id === sso.autoProvisionRoleId,
  )
    ? sso.autoProvisionRoleId
    : "";
  const breakGlassConfigured = (await getBreakGlassHash()) !== null;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={KeyRound}
        title={translations("title")}
        description={translations("subtitle")}
      />

      <SettingsSection
        icon={KeyRound}
        title={translations("ssoTitle")}
        description={translations("ssoDescription")}
      >
        <SsoForm
          entraIdEnabled={sso.entraIdEnabled}
          entraIdClientId={sso.entraIdClientId}
          entraIdSecretConfigured={ssoSecrets.entraId}
          googleEnabled={sso.googleEnabled}
          googleClientId={sso.googleClientId}
          googleSecretConfigured={ssoSecrets.google}
          oidcEnabled={sso.oidcEnabled}
          oidcName={sso.oidcName}
          oidcIssuer={sso.oidcIssuer}
          oidcClientId={sso.oidcClientId}
          oidcSecretConfigured={ssoSecrets.oidc}
          autoProvisionRoleId={selectableAutoProvisionRoleId}
          autoProvisionRoleLocked={autoProvisionRoleLocked}
          autoProvisionRoleName={storedAutoProvisionRole?.name ?? ""}
          roles={roleOptions}
          allowedDomain={sso.allowedDomain}
          disableLocalAuth={sso.disableLocalAuth}
          breakGlassConfigured={breakGlassConfigured}
        />
      </SettingsSection>

      <SettingsSection
        icon={ShieldCheck}
        title={translations("sessionsTitle")}
        description={translations("sessionsDescription")}
      >
        <SignInSecurityForm
          loginRateLimitPerMin={assessment.loginRateLimitPerMin}
          sessionTimeoutMinutes={assessment.sessionTimeoutMinutes}
        />
      </SettingsSection>
    </div>
  );
}
