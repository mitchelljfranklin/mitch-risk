import { Skeleton } from "@/components/ui/skeleton";

export default function NewSelfAssessmentLoading() {
  return (
    <div className="flex w-full flex-col gap-6">
      <Skeleton className="h-8 w-56" />
      <div className="grid gap-4 sm:grid-cols-2">
        <Skeleton className="h-10 w-full rounded-md sm:col-span-2" />
        <Skeleton className="h-10 w-full rounded-md" />
        <Skeleton className="h-10 w-full rounded-md" />
        <Skeleton className="h-10 w-32 rounded-md sm:col-span-2" />
      </div>
    </div>
  );
}
