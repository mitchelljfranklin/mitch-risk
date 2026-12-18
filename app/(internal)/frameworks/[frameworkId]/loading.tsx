import { PageSkeleton } from "@/components/page-skeleton";

export default function FrameworkDetailLoading() {
  return (
    <PageSkeleton>
      <PageSkeleton.Breadcrumbs width="w-56" />
      <PageSkeleton.Header
        titleWidth="w-64"
        descriptionWidth="w-80"
        actionsWidth="w-36"
      />
      <PageSkeleton.Content height="h-20" />
      <PageSkeleton.Content height="h-16" />
      <PageSkeleton.Content height="h-32" />
      <PageSkeleton.Content height="h-32" />
      <PageSkeleton.Content height="h-32" />
    </PageSkeleton>
  );
}
