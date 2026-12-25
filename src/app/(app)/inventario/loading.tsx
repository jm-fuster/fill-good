import { LoadingStatus } from "@/components/layout/loading-status";
import { PageContainer } from "@/components/layout/page-container";
import { ScreenHeader } from "@/components/layout/screen-header";
import { Skeleton } from "@/components/ui/skeleton";

export default function InventarioLoading() {
  return (
    <PageContainer>
      <LoadingStatus />
      <ScreenHeader title="Inventario" loading />
      <div className="flex flex-col gap-6" aria-hidden>
        {[0, 1].map((group) => (
          <div key={group}>
            <Skeleton className="mb-2 h-4 w-32 nivel:mb-3 nivel:h-7" />
            <div className="flex flex-col gap-2">
              {[0, 1, 2].map((row) => (
                <Skeleton
                  key={row}
                  className="h-16 w-full rounded-xl nivel:h-19.5"
                />
              ))}
            </div>
          </div>
        ))}
      </div>
    </PageContainer>
  );
}
