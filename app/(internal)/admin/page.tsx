import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { requireUser } from "@/lib/auth";
import { canAccessAdminArea, firstAccessibleAdminHref } from "@/lib/admin-nav";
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
  const user = await requireUser();
  if (!canAccessAdminArea(user.permissions)) {
    redirect(resolveLandingPath(user.permissions));
  }

  const target =
    firstAccessibleAdminHref(user.permissions) ??
    resolveLandingPath(user.permissions);
  redirect(target);
}
