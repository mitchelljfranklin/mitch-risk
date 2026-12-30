import { redirect } from "next/navigation";

import { buildSettingsRedirectHref } from "@/lib/admin-redirect";

export const dynamic = "force-dynamic";

export const metadata = { title: "Settings" };

// The settings area moved to /admin. Map legacy /settings?tab=<x> deep links
// (bookmarks, old emails, pre-rename integrations) to their new sections,
// forwarding any remaining query params (filters, pagination, error toasts).
export default async function LegacySettingsRedirect({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  redirect(buildSettingsRedirectHref(sp.tab, sp));
}
