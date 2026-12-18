import { PageSkeleton } from "@/components/page-skeleton";

export default function ControlDetailLoading() {
  return (
    <PageSkeleton>
      <PageSkeleton.Breadcrumbs width="w-52" />
      <PageSkeleton.Title width="w-48" />
      <PageSkeleton.Subtitle width="w-32" />
      <PageSkeleton.Content height="h-24" />
      <PageSkeleton.Subtitle width="w-40" />
      <PageSkeleton.Content height="h-20" />
      <PageSkeleton.Content height="h-20" />
    </PageSkeleton>
  );
}
