import { PageSkeleton } from "@/components/page-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

export default function ImportTemplateLoading() {
  return (
    <PageSkeleton>
      <Skeleton className="h-5 w-48" />
      <div className="rounded-header bg-muted/40 flex flex-wrap items-center gap-3 p-3">
        <Skeleton className="size-10 shrink-0 rounded-xl" />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <Skeleton className="h-8 w-56 max-w-full" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
      </div>
      <div className="border-border/60 bg-card flex flex-col gap-4 rounded-xl border p-6 shadow-sm">
        <Skeleton className="h-8 w-64 rounded-md" />
        <Skeleton className="h-10 w-full rounded-md" />
        <Skeleton className="h-10 w-full rounded-md" />
        <Skeleton className="h-24 w-full rounded-md" />
        <Skeleton className="h-9 w-32 rounded-md" />
      </div>
    </PageSkeleton>
  );
}
