import type { Metadata } from "next";
import Link from "next/link";
import { ChefHat } from "lucide-react";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/layout/empty-state";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/layout/page-header";
import { LivePage } from "@/components/live-page";
import { markPantryHref } from "@/features/inventory/catch-up";
import { getInventory } from "@/features/inventory/queries";
import { isOnHand } from "@/features/inventory/status";
import { HowYouEatLine } from "@/features/menus/components/how-you-eat";
import { ASSUMED_BASICS_LABEL } from "@/features/menus/ingredient-match";
import { getMenuPlan, getMenuPrefs } from "@/features/menus/queries";
import { avoidsAnything } from "@/features/recipes/avoided";
import { groupDishes } from "@/features/recipes/cookable";
import {
  dishesFor,
  getCookingContext,
} from "@/features/recipes/cookable-server";
import { CookableDishes } from "@/features/recipes/components/cookable-dishes";
import { backTo } from "@/lib/back-to";
import { nowMs } from "@/lib/dates";
import { nameList } from "@/lib/name-list";

export const metadata: Metadata = { title: "Qué puedes cocinar" };

const CATCH_UP_HREF = "/inventario/al-dia?desde=platos";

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
  const loadedAt = nowMs();
  const [{ desde }, inventory, context, plan, prefs] = await Promise.all([
    searchParams,
    getInventory(),
    getCookingContext(),
    getMenuPlan(),
    getMenuPrefs(),
  ]);
  const groups = groupDishes(dishesFor(context, inventory));
  const back = backTo(desde);
  const nothingAtHome = !inventory.some(isOnHand);
  // Lo que el inventario enseña y aquí no cuenta: sin decirlo, parecería un fallo.
  const doubtful = inventory
    .filter((i) => i.unseenFor !== null)
    .map((i) => i.productName);
  const doubtfulNote =
    doubtful.length > 0 ? (
      <>
        No contamos con {nameList(doubtful)}: con el tiempo que{" "}
        {doubtful.length === 1 ? "lleva" : "llevan"} sin tocarse, puede que ya no{" "}
        {doubtful.length === 1 ? "quede" : "queden"}.
      </>
    ) : null;

  return (
    <PageContainer>
      <LivePage loadedAt={loadedAt} shows={["pantry", "menu"]} />
      <PageHeader
        title="Qué puedes cocinar"
        backHref={back.href}
        backLabel={back.label}
      />
      <HowYouEatLine
        prefs={prefs}
        asks={!prefs.configured && groups.length > 0}
      />

      {groups.length > 0 ? (
        <div className="flex flex-col gap-6">
          <CookableDishes groups={groups} plan={plan} />
          <div className="flex flex-col gap-2 text-xs text-pretty text-muted-foreground">
            <p>
              Miramos qué hay en el inventario, no cuánto queda, y damos por
              hecho que tienes {ASSUMED_BASICS_LABEL}.
            </p>
            {doubtfulNote ? (
              <p>
                {doubtfulNote}{" "}
                <Link
                  href={CATCH_UP_HREF}
                  className="font-medium whitespace-nowrap text-foreground underline underline-offset-2"
                >
                  Di qué sigue en casa
                </Link>
              </p>
            ) : null}
            {avoidsAnything(context.avoided) ? (
              <p>
                No salen los platos que, por el nombre de sus ingredientes, llevan
                algo que evitas. Con una alergia, mira siempre la etiqueta.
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
            <>
              {nothingAtHome
                ? "Marca lo que hay en tu cocina y aquí verás qué platos salen con ello."
                : "Con lo que hay en el inventario no hacemos nada aún. Añade lo que falte por apuntar y vuelve."}
              {doubtfulNote ? <> {doubtfulNote}</> : null}
            </>
          }
          action={
            <Button asChild>
              {doubtfulNote ? (
                <Link href={CATCH_UP_HREF}>Poner la despensa al día</Link>
              ) : nothingAtHome ? (
                <Link href={markPantryHref(inventory, "platos")}>
                  Marcar lo que tengo
                </Link>
              ) : (
                <Link href="/inventario">Ir al inventario</Link>
              )}
            </Button>
          }
        />
      )}
    </PageContainer>
  );
}
