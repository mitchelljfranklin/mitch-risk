import { PageSkeleton } from "@/components/page-skeleton";

export default function ImportFrameworkLoading() {
  return (
    <PageSkeleton>
      <PageSkeleton.Breadcrumbs />
      <PageSkeleton.Title width="w-48" />
      <PageSkeleton.FormCard inputRows={3} />
    </PageSkeleton>
  );
}
