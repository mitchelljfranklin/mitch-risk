import { PageSkeleton } from "@/components/page-skeleton";

export default function Loading() {
  return (
    <PageSkeleton>
      <PageSkeleton.Breadcrumbs />
      <PageSkeleton.Title width="w-40" />
      <PageSkeleton.FieldGrid rows={6} />
    </PageSkeleton>
  );
}
