import { PageSkeleton } from "@/components/page-skeleton";

export default function AssessmentDetailLoading() {
  return (
    <PageSkeleton>
      <PageSkeleton.Breadcrumbs width="w-32" />
      <PageSkeleton.Title width="w-72" />
      <PageSkeleton.Subtitle width="w-56" />
      <PageSkeleton.Filters widths={["w-28", "w-28"]} />
      <PageSkeleton.Content height="h-32" />
      <PageSkeleton.Content height="h-48" />
      <PageSkeleton.Content height="h-24" />
    </PageSkeleton>
  );
}
