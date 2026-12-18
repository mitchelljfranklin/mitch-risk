import { PageSkeleton } from "@/components/page-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

export default function TemplateDetailLoading() {
  return (
    <PageSkeleton>
      <Skeleton className="h-5 w-56" />
      <div className="rounded-header bg-muted/40 flex flex-wrap items-center gap-3 p-3">
        <Skeleton className="size-10 shrink-0 rounded-xl" />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <Skeleton className="h-8 w-72 max-w-full" />
          <Skeleton className="h-4 w-96 max-w-full" />
        </div>
        <Skeleton className="h-9 w-64 shrink-0 rounded-md" />
      </div>
      <Skeleton className="h-16 w-full rounded-lg" />
      <Skeleton className="h-9 w-72 rounded-md" />
      <Skeleton className="h-56 w-full rounded-xl" />
      <Skeleton className="h-48 w-full rounded-xl" />
    </PageSkeleton>
  );
}
