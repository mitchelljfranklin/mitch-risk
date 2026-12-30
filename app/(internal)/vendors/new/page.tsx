import type { Metadata } from "next";
import { Building2 } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { Breadcrumbs } from "@/components/breadcrumbs";
import { PageHeader } from "@/components/page-header";
import { SettingsSection } from "@/components/settings-section";
import { VendorForm } from "@/components/vendor-form";
import { createVendorAction } from "@/lib/actions/vendors";
import { requirePermission } from "@/lib/auth";
import { resolveLandingPath } from "@/lib/landing";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import { listAssignableUsers } from "@/lib/db/users";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const translations = await getTranslations("Vendors");
  return { title: translations("new.title") };
}

export default async function NewVendorPage() {
  const user = await requirePermission(PERMISSIONS.VENDORS_CREATE);
  const owners = await listAssignableUsers();
  const translations = await getTranslations("Vendors");
  const canViewVendors = hasPermission(
    user.permissions,
    PERMISSIONS.VENDORS_VIEW,
  );

  return (
    <div className="flex w-full flex-col gap-6">
      <Breadcrumbs
        segments={[
          {
            label: translations("title"),
            ...(canViewVendors ? { href: "/vendors" } : {}),
          },
          { label: translations("new.breadcrumb") },
        ]}
      />
      <PageHeader icon={Building2} title={translations("new.title")} />
      <SettingsSection
        icon={Building2}
        title={translations("new.cardTitle")}
        description={translations("new.cardDescription")}
      >
        <VendorForm
          action={createVendorAction}
          owners={owners}
          cancelHref={
            canViewVendors ? "/vendors" : resolveLandingPath(user.permissions)
          }
        />
      </SettingsSection>
    </div>
  );
}
