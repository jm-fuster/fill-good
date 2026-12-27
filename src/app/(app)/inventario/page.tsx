import type { Metadata } from "next";
import Link from "next/link";
import { Package, RotateCcwClock, ScanLine } from "lucide-react";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/layout/empty-state";
import { PageContainer } from "@/components/layout/page-container";
import { ScreenHeader } from "@/components/layout/screen-header";
import { LivePage } from "@/components/live-page";
import { AddProductDrawer } from "@/features/inventory/components/add-product-drawer";
import { isFirstDay } from "@/features/inventory/catch-up-draft";
import { InventoryList } from "@/features/inventory/components/inventory-list";
import { StarterOrInventory } from "@/features/inventory/components/starter-or-inventory";
import { StarterPicker } from "@/features/inventory/components/starter-picker";
import { isStatusFilter } from "@/features/inventory/status";
import {
  getCategories,
  getInventory,
  getPantryStaleness,
  getPinnedProductIds,
  getStarterCatalog,
} from "@/features/inventory/queries";
import { getHouseholdChains } from "@/features/household/queries";
import { summarizeDishes } from "@/features/recipes/cookable";
import {
  dishesFor,
  getCookingContext,
  starterDishes,
} from "@/features/recipes/cookable-server";
import { CookableCard } from "@/features/recipes/components/cookable-card";
import { nowMs } from "@/lib/dates";
import { getLook, lookViewport } from "@/lib/look-server";

export const metadata: Metadata = { title: "Inventario" };

export const generateViewport = () => lookViewport({ jar: true });

export default async function InventarioPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; estado?: string }>;
}) {
  const loadedAt = nowMs();
  const { q, estado } = await searchParams;
  const estadoParam = estado ?? null;
  const initialFilter = isStatusFilter(estadoParam) ? estadoParam : null;
  const nivel = (await getLook()) === "nivel";
  const [
    entries,
    categories,
    cooking,
    pinnedProductIds,
    householdChains,
    staleness,
  ] = await Promise.all([
    getInventory({ peaks: nivel }),
    getCategories(),
    getCookingContext(),
    getPinnedProductIds(),
    getHouseholdChains(),
    getPantryStaleness(),
  ]);
  // Con la despensa parada, los platos que salen son los de hace meses.
  const cookable = staleness
    ? null
    : summarizeDishes(dishesFor(cooking, entries));
  // El selector "¿Qué tienes ya en casa?" es para empezar. Se manda también con algo ya
  // dentro si es de hoy, por si queda algo marcado sin añadir: eso lo sabe el dispositivo.
  const starterGroups = isFirstDay(entries, loadedAt)
    ? await getStarterCatalog()
    : [];
  const actions = (fabBottomClass?: string) => (
    <div className="flex items-center gap-2">
      <Button
        asChild
        variant="outline"
        size="icon"
        aria-label="Historial de movimientos"
      >
        <Link href="/inventario/historial">
          <RotateCcwClock aria-hidden />
        </Link>
      </Button>
      {/* FAB en móvil, botón en el header en escritorio (mismo modal). */}
      <AddProductDrawer
        categories={categories}
        productNames={cooking.catalog.map((p) => p.name)}
        fabBottomClass={fabBottomClass}
      />
    </div>
  );
  // En Nivel, con algo que medir, la cabecera la pinta el listado.
  const jar =
    nivel && entries.length > 0
      ? {
          actions: actions(),
          intro: cookable ? (
            <CookableCard summary={cookable} className="mb-0" />
          ) : null,
        }
      : undefined;

  // Empujón a la feature diferencial (escaneo con IA), que si no queda oculta tras la
  // bottom nav durante el arranque.
  const scanFirst = (
    <div className="flex flex-col items-center gap-1.5 rounded-xl border border-dashed p-4 text-center">
      <p className="text-sm text-muted-foreground text-pretty">
        ¿Vienes de la compra? La IA añade los productos y sus precios por ti.
      </p>
      <Button asChild variant="outline">
        <Link href="/escanear">
          <ScanLine aria-hidden />
          O escanea tu primer ticket
        </Link>
      </Button>
    </div>
  );

  const inventory =
    entries.length > 0 ? (
      <>
        {jar ? null : <ScreenHeader title="Inventario" action={actions()} />}
        {cookable && !jar ? <CookableCard summary={cookable} /> : null}
        <InventoryList
          jar={jar}
          entries={entries}
          categories={categories}
          householdChains={householdChains.chains}
          onListProductIds={[...cooking.list.productIds]}
          pinnedProductIds={[...pinnedProductIds]}
          initialQuery={q ?? ""}
          initialFilter={initialFilter}
        />
      </>
    ) : (
      <>
        <ScreenHeader title="Inventario" action={actions()} />
        <div className="flex flex-col gap-6 pb-fab md:pb-0">
          <EmptyState
            icon={Package}
            title="Aún no hay productos"
            description="Añade tu primer producto, o escanea un ticket para llenar el inventario de golpe."
          />
          {scanFirst}
        </div>
      </>
    );

  return (
    <PageContainer>
      <LivePage loadedAt={loadedAt} shows={["pantry"]} hasStepper />
      {starterGroups.length > 0 ? (
        <StarterOrInventory
          groups={starterGroups}
          loadedAt={loadedAt}
          isEmpty={entries.length === 0}
          starter={
            <>
              <ScreenHeader
                title="Inventario"
                action={actions("bottom-fab-in-bar")}
              />
              <div className="flex flex-col gap-6 pb-action-bar md:pb-0">
                <StarterPicker
                  groups={starterGroups}
                  dishes={starterDishes(cooking)}
                  loadedAt={loadedAt}
                  already={entries.map(({ productId, productName }) => ({
                    productId,
                    productName,
                  }))}
                />
                {scanFirst}
              </div>
            </>
          }
        >
          {inventory}
        </StarterOrInventory>
      ) : (
        inventory
      )}
    </PageContainer>
  );
}
