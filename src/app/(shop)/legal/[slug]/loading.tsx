import { Skeleton } from "@/components/ui/skeleton";

/** Suspense boundary for the awaited `params` (required for prerendering with Cache Components). */
export default function LegalLoading() {
  return (
    <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-10 sm:px-6">
      <div className="max-w-3xl space-y-4 lg:ml-[284px]">
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-4 w-40" />
        <div className="space-y-3 pt-8">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-4 w-full" />
          ))}
        </div>
      </div>
    </main>
  );
}
