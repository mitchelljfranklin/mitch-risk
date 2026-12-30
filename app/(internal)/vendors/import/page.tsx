import { Upload } from "lucide-react";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { PageHeader } from "@/components/page-header";
import { SettingsSection } from "@/components/settings-section";
import { getTranslations } from "next-intl/server";
import { requireAnyPermission } from "@/lib/auth";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import { ImportVendorsForm } from "./import-form";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const translations = await getTranslations("VendorImport");
  return { title: translations("metaTitle") };
}

export default async function ImportVendorsPage() {
  const user = await requireAnyPermission([
    PERMISSIONS.VENDORS_CREATE,
    PERMISSIONS.VENDORS_EDIT,
  ]);
  const translations = await getTranslations("VendorImport");
  const shellTranslations = await getTranslations("Shell.workspace");
  const canViewVendors = hasPermission(
    user.permissions,
    PERMISSIONS.VENDORS_VIEW,
  );

  return (
    <div className="flex w-full flex-col gap-6">
      <Breadcrumbs
        segments={[
          {
            label: shellTranslations("vendors"),
            ...(canViewVendors ? { href: "/vendors" } : {}),
          },
          { label: translations("breadcrumb") },
        ]}
      />
      <PageHeader
        icon={Upload}
        title={translations("title")}
        description={translations("subtitle")}
      />
      <SettingsSection icon={Upload} title={translations("cardTitle")}>
        <ImportVendorsForm successHref={canViewVendors ? "/vendors" : null} />
      </SettingsSection>
    </div>
  );
}
