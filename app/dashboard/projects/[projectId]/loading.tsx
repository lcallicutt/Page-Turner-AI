import { Skeleton } from "@/components/ui/skeleton";

export default function ProjectLoading() {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <Skeleton className="h-9 w-2/3" />
      <Skeleton className="h-6 w-40" />
      <Skeleton className="h-72" />
    </div>
  );
}
