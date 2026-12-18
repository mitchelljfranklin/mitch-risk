import { PageSkeleton } from "@/components/page-skeleton";

export default function VendorCompareLoading() {
  return (
    <PageSkeleton>
      <PageSkeleton.Breadcrumbs width="w-32" />
      <PageSkeleton.Title width="w-56" />
      <PageSkeleton.Cards count={2} height="h-20" columns={2} />
      <PageSkeleton.Content height="h-64" />
    </PageSkeleton>
  );
}
