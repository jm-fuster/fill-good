import type { Metadata } from "next";
import Link from "next/link";
import { ChefHat } from "lucide-react";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/layout/empty-state";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/layout/page-header";
import { getInventory } from "@/features/inventory/queries";
import { ASSUMED_BASICS_LABEL } from "@/features/menus/ingredient-match";
import { getTodayRecipeIds } from "@/features/menus/queries";
import { groupDishes } from "@/features/recipes/cookable";
import {
  dishesFor,
  getCookingContext,
} from "@/features/recipes/cookable-server";
import { CookableDishes } from "@/features/recipes/components/cookable-dishes";

export const metadata: Metadata = { title: "Qué puedes cocinar" };

/**
 * Los platos que salen con la despensa. Cuelga del inventario porque habla de lo
 * que hay en casa, y tiene otras dos puertas, en Hoy y en Menús («¿Qué hago
 * hoy?»): quien entra por una vuelve a ella.
 */
export default async function PlatosPage({
  searchParams,
}: {
  searchParams: Promise<{ desde?: string }>;
}) {
  const [{ desde }, inventory, context, todayRecipeIds] = await Promise.all([
    searchParams,
    getInventory(),
    getCookingContext(),
    getTodayRecipeIds(),
  ]);
  const groups = groupDishes(dishesFor(context, inventory));
  const back =
    desde === "hoy"
      ? { href: "/hoy", label: "Hoy" }
      : desde === "menus"
        ? { href: "/menus", label: "Menús" }
        : { href: "/inventario", label: "Inventario" };
  const nothingAtHome = inventory.every((i) => i.quantity <= 0);

  return (
    <PageContainer>
      <PageHeader
        title="Qué puedes cocinar"
        backHref={back.href}
        backLabel={back.label}
      />

      {groups.length > 0 ? (
        <div className="flex flex-col gap-6">
          <CookableDishes groups={groups} todayRecipeIds={todayRecipeIds} />
          <div className="flex flex-col gap-2 text-xs text-pretty text-muted-foreground">
            <p>
              Miramos qué hay en el inventario, no cuánto queda, y damos por
              hecho que tienes {ASSUMED_BASICS_LABEL}.
            </p>
            {context.avoids ? (
              <p>
                No salen los platos que sabemos que llevan algo de lo que evitas.
                Con una alergia, mira siempre los ingredientes.
              </p>
            ) : null}
          </div>
        </div>
      ) : (
        <EmptyState
          icon={ChefHat}
          title={
            nothingAtHome
              ? "Primero, lo que tienes en casa"
              : "Todavía no sale ningún plato"
          }
          description={
            nothingAtHome
              ? "Marca lo que hay en tu cocina y aquí verás qué platos salen con ello."
              : "Con lo que hay en el inventario no hacemos nada aún. Añade lo que falte por apuntar y vuelve."
          }
          action={
            <Button asChild>
              <Link href="/inventario">Ir al inventario</Link>
            </Button>
          }
        />
      )}
    </PageContainer>
  );
}
