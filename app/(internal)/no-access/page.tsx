import { getTranslations } from "next-intl/server";

import { requireUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function NoAccessPage() {
  await requireUser();
  const translations = await getTranslations("Shell.noAccess");

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-center">
      <h1 className="text-2xl font-semibold tracking-tight">
        {translations("title")}
      </h1>
      <p className="text-muted-foreground max-w-md text-sm">
        {translations("description")}
      </p>
    </div>
  );
}
