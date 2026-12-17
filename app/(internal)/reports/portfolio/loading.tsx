import { PageSkeleton } from "@/components/page-skeleton";

export default function Loading() {
  return (
    <PageSkeleton>
      <PageSkeleton.Title />
      <PageSkeleton.StatCards count={4} />
      <PageSkeleton.Cards count={3} height="h-64" />
      <PageSkeleton.Content height="h-56" />
    </PageSkeleton>
  );
}
