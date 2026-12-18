import { PageSkeleton } from "@/components/page-skeleton";

export default function TemplateDetailLoading() {
  return (
    <PageSkeleton>
      <PageSkeleton.Breadcrumbs width="w-56" />
      <PageSkeleton.Header
        titleWidth="w-72"
        descriptionWidth="w-96"
        actionsWidth="w-64"
      />
      <PageSkeleton.Content height="h-16" />
      <PageSkeleton.Subtitle width="w-72" />
      <PageSkeleton.Content height="h-56" />
      <PageSkeleton.Content height="h-48" />
    </PageSkeleton>
  );
}
