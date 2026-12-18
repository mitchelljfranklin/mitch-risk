import { PageSkeleton } from "@/components/page-skeleton";

export default function ImportVendorsLoading() {
  return (
    <PageSkeleton>
      <PageSkeleton.Breadcrumbs width="w-32" />
      <PageSkeleton.Title width="w-48" />
      <PageSkeleton.FormCard inputRows={2} />
    </PageSkeleton>
  );
}
