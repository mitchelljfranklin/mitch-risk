import { PageSkeleton } from "@/components/page-skeleton";

export default function Loading() {
  return (
    <PageSkeleton>
      <PageSkeleton.Title width="w-32" />
      <PageSkeleton.Subtitle width="w-48" />
      <PageSkeleton.Cards count={3} height="h-40" columns={2} />
    </PageSkeleton>
  );
}
