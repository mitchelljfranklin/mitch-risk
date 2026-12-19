import { PageSkeleton } from "@/components/page-skeleton";

export default function Loading() {
  return (
    <PageSkeleton>
      <PageSkeleton.Breadcrumbs width="w-48" />
      <PageSkeleton.Header titleWidth="w-56" descriptionWidth="w-72" />
      <PageSkeleton.FormCard inputRows={3} />
    </PageSkeleton>
  );
}
