import { PageSkeleton } from "@/components/page-skeleton";

export default function VendorEditLoading() {
  return (
    <PageSkeleton>
      <PageSkeleton.Breadcrumbs width="w-40" />
      <PageSkeleton.Title width="w-48" />
      <PageSkeleton.FieldGrid rows={4} textarea />
    </PageSkeleton>
  );
}
