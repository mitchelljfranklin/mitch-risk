import { PageSkeleton } from "@/components/page-skeleton";

export default function Loading() {
  return (
    <PageSkeleton>
      <PageSkeleton.Title width="w-48" />
      <PageSkeleton.Filters widths={["w-48", "w-48"]} />
      <PageSkeleton.Content height="h-80" />
    </PageSkeleton>
  );
}
