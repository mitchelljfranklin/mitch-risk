import { getTranslations } from "next-intl/server";

import { Skeleton } from "@/components/ui/skeleton";

export default async function PortalLoading() {
  const translations = await getTranslations("Portal");

  return (
    <div className="flex min-h-svh flex-col items-center justify-center gap-4 p-6">
      <Skeleton className="size-16 rounded-full" />
      <div className="flex w-full max-w-md flex-col gap-3">
        <Skeleton className="h-7 w-2/3 rounded" />
        <Skeleton className="h-4 w-full rounded" />
        <Skeleton className="h-32 w-full rounded-md border" />
        <div className="flex items-center gap-3">
          <Skeleton className="h-10 flex-1 rounded-md" />
          <Skeleton className="h-10 w-24 rounded-md" />
        </div>
      </div>
      <p className="text-muted-foreground text-xs">{translations("loading")}</p>
    </div>
  );
}
