import { Skeleton } from "@/components/ui/skeleton";

export default function VendorEditLoading() {
  return (
    <div className="flex w-full flex-col gap-6">
      <Skeleton className="h-8 w-48" />
      <div className="grid gap-4 sm:grid-cols-2">
        {[...Array(4)].map((_, index) => (
          <Skeleton key={index} className="h-10 w-full rounded-md" />
        ))}
        <Skeleton className="h-24 w-full rounded-md sm:col-span-2" />
        <Skeleton className="h-10 w-32 rounded-md sm:col-span-2" />
      </div>
    </div>
  );
}
