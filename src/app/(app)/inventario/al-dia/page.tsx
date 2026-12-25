import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/layout/page-header";
import { AddProductDrawer } from "@/features/inventory/components/add-product-drawer";
import { CatchUp } from "@/features/inventory/components/catch-up";
import { HideCatchUpCard } from "@/features/inventory/components/hide-catch-up-card";
import { getCatchUpItems, getCategories } from "@/features/inventory/queries";
import {
  getCookingContext,
  starterDishes,
} from "@/features/recipes/cookable-server";
import { backTo } from "@/lib/back-to";
import { nowMs } from "@/lib/dates";

export const metadata: Metadata = { title: "¿Qué tienes en casa?" };

/**
 * Poner la despensa al día de una vez. Lleva a ella el aviso del shell cuando lleva
 * tiempo parada, y siempre un enlace al final del inventario.
 */
export default async function AlDiaPage({
  searchParams,
}: {
  searchParams: Promise<{ desde?: string }>;
}) {
  const loadedAt = nowMs();
  const [{ desde }, items, cooking, categories] = await Promise.all([
    searchParams,
    getCatchUpItems(),
    getCookingContext(),
    getCategories(),
  ]);
  // Sin nada que repasar, el inventario ya pregunta lo mismo con el catálogo.
  if (items.length === 0) redirect("/inventario");
  const back = backTo(desde);

  return (
    <PageContainer>
      <HideCatchUpCard />
      <PageHeader
        title="¿Qué tienes en casa?"
        description={
          <>
            Marca lo que hay ahora. Lo que dejes sin marcar pasará a agotado.
            {items.some((item) => item.gone)
              ? " Lo que ya no puede seguir bueno va sin marcar."
              : null}
          </>
        }
        // Lo que hay en casa y no está en la lista: al añadirlo sale ya marcado.
        action={
          <AddProductDrawer
            categories={categories}
            productNames={cooking.catalog.map((p) => p.name)}
            fabBottomClass="bottom-fab-in-bar"
          />
        }
        backHref={back.href}
        backLabel={back.label}
      />
      <CatchUp
        items={items}
        dishes={starterDishes(cooking)}
        loadedAt={loadedAt}
        backHref={back.href}
      />
    </PageContainer>
  );
}
