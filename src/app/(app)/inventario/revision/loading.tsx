import { LoadingStatus } from "@/components/layout/loading-status";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/layout/page-header";
import { Skeleton } from "@/components/ui/skeleton";

export default function RevisionLoading() {
  return (
    <PageContainer>
      <LoadingStatus />
      <PageHeader
        title="Qué gastar primero"
        description="Lo fresco de esta compra y lo que suele aguantar. Toca un producto si lo congelas o si su envase trae fecha."
      />
      <div className="flex flex-col gap-2" aria-hidden>
        {[0, 1, 2].map((row) => (
          <Skeleton key={row} className="h-19 w-full rounded-xl" />
        ))}
      </div>
    </PageContainer>
  );
}
