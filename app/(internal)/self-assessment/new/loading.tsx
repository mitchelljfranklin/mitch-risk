import { PageSkeleton } from "@/components/page-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

export default function NewSelfAssessmentLoading() {
  return (
    <PageSkeleton>
      <PageSkeleton.Breadcrumbs width="w-52" />
      <PageSkeleton.Title width="w-56" />
      <PageSkeleton.FieldGrid rows={4} />
      <Skeleton className="h-10 w-32 rounded-md" />
    </PageSkeleton>
  );
}
