import { PageSkeleton } from "@/components/page-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <PageSkeleton>
      <Skeleton className="h-5 w-48" />
      <Skeleton className="rounded-header h-16 w-full" />
      <div className="border-border/60 bg-card flex flex-col gap-4 rounded-xl border p-6 shadow-sm">
        <div className="grid gap-4 sm:grid-cols-2">
          <Skeleton className="h-10 w-full rounded-md" />
          <Skeleton className="h-10 w-full rounded-md" />
        </div>
        <Skeleton className="h-9 w-32 rounded-md" />
      </div>
    </PageSkeleton>
  );
}
