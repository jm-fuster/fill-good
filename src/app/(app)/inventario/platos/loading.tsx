import { LoadingStatus } from "@/components/layout/loading-status";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/layout/page-header";
import { Skeleton } from "@/components/ui/skeleton";

export default function PlatosLoading() {
  return (
    <PageContainer>
      <LoadingStatus />
      {/* Aquí no se sabe si se ha entrado desde Menús: la vuelta sale al
          inventario, que es lo habitual, y la página pone la buena. */}
      <PageHeader
        title="Qué puedes cocinar"
        backHref="/inventario"
        backLabel="Inventario"
      />
      <div className="flex flex-col gap-2" aria-hidden>
        <Skeleton className="h-6 w-44" />
        {[0, 1, 2, 3, 4].map((row) => (
          <Skeleton key={row} className="h-18 w-full rounded-xl" />
        ))}
      </div>
    </PageContainer>
  );
}
