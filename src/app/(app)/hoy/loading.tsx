import { LoadingStatus } from "@/components/layout/loading-status";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/layout/page-header";
import { Skeleton } from "@/components/ui/skeleton";

export default function HoyLoading() {
  return (
    <PageContainer>
      <LoadingStatus />
      {/* La fecha no se sabe aquí (esto se genera al compilar), pero su línea ya
          ocupa sitio: si no, todo bajaría al llegar. */}
      <PageHeader
        title="Hoy"
        description={"\u00a0"}
        action={<Skeleton className="size-11 rounded-full md:hidden" />}
      />
      <div
        className="flex flex-col gap-4 lg:grid lg:grid-cols-2 lg:gap-8"
        aria-hidden
      >
        <div className="flex flex-col gap-4">
          <LoadingBlock titleWidth="w-32" bodyHeight="h-40" />
          <LoadingBlock titleWidth="w-36" bodyHeight="h-28" />
        </div>
        <LoadingBlock titleWidth="w-44" bodyHeight="h-36" />
      </div>
    </PageContainer>
  );
}

/** Un `TodaySection`: el título, que mide 44 px por ser un enlace, y su caja. */
function LoadingBlock({
  titleWidth,
  bodyHeight,
}: {
  titleWidth: string;
  bodyHeight: string;
}) {
  return (
    <div>
      <div className="flex h-11 items-center">
        <Skeleton className={`h-5 ${titleWidth}`} />
      </div>
      <Skeleton className={`w-full rounded-xl ${bodyHeight}`} />
    </div>
  );
}
