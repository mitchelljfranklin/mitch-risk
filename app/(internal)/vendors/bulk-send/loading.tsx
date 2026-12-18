import { PageSkeleton } from "@/components/page-skeleton";

export default function Loading() {
  return (
    <PageSkeleton>
      <PageSkeleton.Title width="w-40" />
      <PageSkeleton.FieldGrid rows={3} columns={3} />
      <PageSkeleton.Table />
    </PageSkeleton>
  );
}
