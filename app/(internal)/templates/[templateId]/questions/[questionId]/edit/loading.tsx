import { PageSkeleton } from "@/components/page-skeleton";

export default function EditQuestionLoading() {
  return (
    <PageSkeleton>
      <PageSkeleton.Breadcrumbs width="w-64" />
      <PageSkeleton.Header titleWidth="w-56" />
      <PageSkeleton.FormCard inputRows={5} />
    </PageSkeleton>
  );
}
