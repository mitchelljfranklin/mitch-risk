import { PageSkeleton } from "@/components/page-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

export default function EditQuestionLoading() {
  return (
    <PageSkeleton>
      <Skeleton className="h-5 w-64" />
      <div className="rounded-header bg-muted/40 flex flex-wrap items-center gap-3 p-3">
        <Skeleton className="size-10 shrink-0 rounded-xl" />
        <Skeleton className="h-8 w-56 max-w-full" />
      </div>
      <div className="border-border/60 bg-card flex flex-col gap-5 rounded-xl border p-6 shadow-sm">
        <Skeleton className="h-10 w-full rounded-md" />
        <Skeleton className="h-52 w-full rounded-md" />
        <div className="grid gap-4 sm:grid-cols-2">
          <Skeleton className="h-10 w-full rounded-md" />
          <Skeleton className="h-10 w-full rounded-md" />
        </div>
        <Skeleton className="h-24 w-full rounded-md" />
        <Skeleton className="h-9 w-32 rounded-md" />
      </div>
    </PageSkeleton>
  );
}
