import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { requireAnyPermission } from "@/lib/auth";
import {
  ADMIN_AREA_PERMISSIONS,
  firstAccessibleAdminHref,
} from "@/lib/admin-nav";
import { resolveLandingPath } from "@/lib/landing";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const translations = await getTranslations("Admin");
  return { title: translations("metaTitle") };
}

// Landing route: send the user to the first admin section their role can
// see. Full admins land on General; a users-only admin lands on Users; an
// audit-only custom role lands on the audit log.
export default async function AdminIndexPage() {
  const user = await requireAnyPermission([...ADMIN_AREA_PERMISSIONS]);

  const target =
    firstAccessibleAdminHref(user.permissions) ??
    resolveLandingPath(user.permissions);
  redirect(target);
}
