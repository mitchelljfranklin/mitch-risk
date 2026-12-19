import { PageSkeleton } from "@/components/page-skeleton";

export default function TemplatePreviewLoading() {
  return (
    <PageSkeleton>
      <PageSkeleton.Breadcrumbs width="w-72" />
      <PageSkeleton.Header titleWidth="w-64" descriptionWidth="w-96" />
      <PageSkeleton.Content height="h-48" />
      <PageSkeleton.Content height="h-48" />
    </PageSkeleton>
  );
}
