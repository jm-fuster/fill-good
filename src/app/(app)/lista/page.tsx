import type { Metadata } from "next";
import { ShoppingCart } from "lucide-react";

import { EmptyState } from "@/components/layout/empty-state";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/layout/page-header";
import { RetryButton } from "@/components/layout/retry-button";
import { ScreenHeader } from "@/components/layout/screen-header";
import {
  getChainAisleOrders,
  getStoreCategories,
} from "@/features/categories/queries";
import { getHouseholdChains } from "@/features/household/queries";
import { ShoppingListView } from "@/features/shopping-list/components/shopping-list-view";
import {
  getActiveList,
  getListItems,
  getProductCatalog,
  getStockLabels,
  getSuggestions,
  getTripPendingTicket,
} from "@/features/shopping-list/queries";
import { nowMs } from "@/lib/dates";
import { getLook, lookViewport } from "@/lib/look-server";

export const metadata: Metadata = { title: "Lista de la compra" };

export const generateViewport = () => lookViewport({ jar: true });

export default async function ListaPage() {
  // Nada de esto depende de list.id → todo en la primera tanda junto a
  // getActiveList (antes el catálogo esperaba a tener la lista: waterfall
  // innecesario). Los pasillos y las tiendas viajan aquí porque el orden de
  // pasillos —el que se guarda por supermercado— se edita desde el modo
  // reordenar de esta pantalla; son unas pocas filas. Los artículos, que sí
  // dependen de ella, salen en cuanto se sabe cuál es.
  //
  // La hora se toma ANTES de leer: el móvil la compara con la de lo último que
  // ha guardado para saber cuál de las dos listas es más nueva.
  const loadedAt = nowMs();
  const listPromise = getActiveList();
  const [
    list,
    items,
    suggestions,
    stock,
    catalog,
    pendingTicket,
    categories,
    aisleOrders,
    { chains },
  ] = await Promise.all([
    listPromise,
    listPromise.then((l) => (l ? getListItems(l.id) : [])),
    getSuggestions(),
    getStockLabels(),
    getProductCatalog(),
    getTripPendingTicket(),
    getStoreCategories(),
    getChainAisleOrders(),
    getHouseholdChains(),
  ]);

  if (!list) {
    return (
      <PageContainer>
        <ScreenHeader title="Lista de la compra" jarTitle="Lista" />
        <EmptyState
          icon={ShoppingCart}
          title="No se pudo cargar la lista"
          description="Ha habido un problema al cargar tu lista de la compra. Vuelve a intentarlo."
          action={<RetryButton />}
        />
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      {/* En Nivel la cabecera va dentro de la lista, que sabe cuánto falta. */}
      {(await getLook()) === "nivel" ? null : (
        <PageHeader title="Lista de la compra" />
      )}
      <ShoppingListView
        key={list.id}
        listId={list.id}
        initialItems={items}
        loadedAt={loadedAt}
        suggestions={suggestions}
        stock={stock}
        catalog={catalog}
        pendingTicket={pendingTicket}
        categories={categories}
        aisleOrders={aisleOrders}
        chains={chains}
      />
    </PageContainer>
  );
}
