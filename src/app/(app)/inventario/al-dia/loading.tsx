import { LoadingStatus } from "@/components/layout/loading-status";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/layout/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { HideCatchUpCard } from "@/features/inventory/components/hide-catch-up-card";

/** Anchos de nombre, para que se parezca a lo que viene. */
const NAMES = ["w-24", "w-40", "w-32", "w-48", "w-20", "w-36", "w-44", "w-28"];

export default function AlDiaLoading() {
  return (
    <PageContainer>
      <LoadingStatus />
      <HideCatchUpCard />
      {/* No se sabe de dónde se viene: la página pone la vuelta buena. */}
      <PageHeader
        title="¿Qué tienes en casa?"
        description="Marca lo que hay ahora. Lo que dejes sin marcar pasará a agotado."
        backHref="/inventario"
        backLabel="Inventario"
      />
      <div className="flex flex-col gap-6" aria-hidden>
        {[0, 1].map((place) => (
          <div key={place} className="flex flex-col gap-2">
            <Skeleton className="h-6 w-32" />
            <div className="grid gap-x-2 rounded-xl border bg-card p-1 sm:grid-cols-2 xl:grid-cols-3">
              {NAMES.map((width) => (
                <div key={width} className="flex min-h-11 items-center gap-3 px-2">
                  <Skeleton className="size-5" />
                  <Skeleton className={`h-4 ${width}`} />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </PageContainer>
  );
}
