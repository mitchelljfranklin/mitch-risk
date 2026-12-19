import { PageSkeleton } from "@/components/page-skeleton";

export default function ImportTemplateLoading() {
  return (
    <PageSkeleton>
      <PageSkeleton.Breadcrumbs width="w-48" />
      <PageSkeleton.Header titleWidth="w-56" descriptionWidth="w-80" />
      <PageSkeleton.FormCard inputRows={4} />
    </PageSkeleton>
  );
}
