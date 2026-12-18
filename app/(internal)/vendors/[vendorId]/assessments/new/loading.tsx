import { PageSkeleton } from "@/components/page-skeleton";

export default function NewAssessmentLoading() {
  return (
    <PageSkeleton>
      <PageSkeleton.Breadcrumbs width="w-52" />
      <PageSkeleton.Title width="w-56" />
      <PageSkeleton.FieldGrid rows={4} />
    </PageSkeleton>
  );
}
