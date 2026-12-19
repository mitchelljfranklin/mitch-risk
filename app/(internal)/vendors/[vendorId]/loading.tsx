import { PageSkeleton } from "@/components/page-skeleton";

export default function VendorDetailLoading() {
  return (
    <PageSkeleton>
      <PageSkeleton.Title width="w-64" />
      <PageSkeleton.Subtitle width="w-48" />
      <PageSkeleton.Content height="h-28" />
      <PageSkeleton.Content height="h-40" />
      <PageSkeleton.Cards count={2} height="h-24" columns={2} />
      <PageSkeleton.Content height="h-64" />
    </PageSkeleton>
  );
}
