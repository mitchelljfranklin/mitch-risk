import { PageSkeleton } from "@/components/page-skeleton";

export default function HeatmapLoading() {
  return (
    <PageSkeleton>
      <PageSkeleton.Breadcrumbs width="w-32" />
      <PageSkeleton.Title width="w-64" />
      <PageSkeleton.Subtitle width="w-48" />
      <PageSkeleton.Subtitle width="w-40" />
      <PageSkeleton.Cards count={4} height="h-6" columns={2} />
      <PageSkeleton.Content height="h-32" />
      <PageSkeleton.Content height="h-32" />
    </PageSkeleton>
  );
}
