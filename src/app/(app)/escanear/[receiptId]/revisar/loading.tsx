import { LoadingStatus } from "@/components/layout/loading-status";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/layout/page-header";
import { Skeleton } from "@/components/ui/skeleton";

export default function RevisarLoading() {
  return (
    <PageContainer>
      <LoadingStatus />
      <PageHeader
        title="Revisar ticket"
        description="Esto es lo que hemos leído. Toca un producto si hay algo que corregir."
        backHref="/escanear"
        backLabel="Añadir ticket"
      />
      <div className="flex flex-col gap-5 pb-4" aria-hidden>
        <Skeleton className="h-19 w-full rounded-xl" />
        <div className="flex flex-col gap-2">
          <Skeleton className="h-6 w-32" />
          <div className="divide-y rounded-xl border bg-card">
            {[0, 1, 2, 3, 4, 5].map((line) => (
              <div key={line} className="flex items-start gap-3 p-3">
                <Skeleton className="mt-0.5 size-5" />
                <div className="flex flex-1 flex-col gap-1.5">
                  <Skeleton className="h-5 w-2/3" />
                  <Skeleton className="h-4 w-1/3" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </PageContainer>
  );
}
