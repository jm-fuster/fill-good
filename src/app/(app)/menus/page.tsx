import type { Metadata } from "next";
import Link from "next/link";
import { BookOpen } from "lucide-react";

import { Button } from "@/components/ui/button";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/layout/page-header";
import { LivePage } from "@/components/live-page";
import { MenuView } from "@/features/menus/components/menu-view";
import { MenuShareActions } from "@/features/menus/components/menu-share-actions";
import {
  getCookableRecipeIds,
  getEntryClashes,
  getMenuPrefs,
  getMenuRules,
  getPendingCheckinEntries,
  getWeekMenusWithEntries,
} from "@/features/menus/queries";
import { activeSlots } from "@/features/menus/slots";
import {
  assessWeekBudget,
  servingsFactor,
} from "@/features/menus/week-budget";
import { getCurrentHousehold } from "@/features/household/queries";
import { readAvoided, unclearNote } from "@/features/recipes/avoided";
import { getRecipeCostsForIds, getSavedRecipes } from "@/features/recipes/queries";
import { getWeekStart, nowMs, shiftWeek, todayLocalISO } from "@/lib/dates";

export const metadata: Metadata = { title: "Menús" };

export default async function MenusPage({
  searchParams,
}: {
  searchParams: Promise<{ week?: string }>;
}) {
  const loadedAt = nowMs();
  const sp = await searchParams;
  const weekStart =
    sp.week && /^\d{4}-\d{2}-\d{2}$/.test(sp.week)
      ? getWeekStart(new Date(`${sp.week}T00:00:00`))
      : getWeekStart();

  // La semana visible, la anterior y la que viene en una sola tanda; getMenuRules/
  // recipes/prefs van en paralelo. Antes: getWeekMenu → entradas → (si vacío) menú
  // anterior → sus entradas, hasta 5 tandas secuenciales.
  const prevWeekStart = shiftWeek(weekStart, -1);
  const nextWeekStart = shiftWeek(weekStart, 1);
  // `getCurrentHousehold` va en `cache()` y las otras queries ya lo llaman: es
  // gratis en este request y da el nombre del hogar para la hoja impresa.
  const [menusByWeek, rules, recipes, prefs, household, pendingCheckin] =
    await Promise.all([
      getWeekMenusWithEntries([weekStart, prevWeekStart, nextWeekStart]),
      getMenuRules(),
      getSavedRecipes(),
      getMenuPrefs(),
      getCurrentHousehold(),
      // Pendientes de repaso (R2): van en la misma tanda, no añaden latencia.
      // El rango cruza semanas, así que no se derivan de `entries`.
      getPendingCheckinEntries(),
    ]);
  const menu = menusByWeek.get(weekStart)?.menu ?? null;
  const entries = menusByWeek.get(weekStart)?.entries ?? [];
  const slots = activeSlots(prefs.planBreakfast);
  const nextWeekHasDishes =
    (menusByWeek.get(nextWeekStart)?.entries.length ?? 0) > 0;

  // "Copiar la semana anterior" (N5): solo si la visible está vacía y la
  // anterior tiene platos. Se decide en memoria con lo ya cargado.
  const canCopyPrevious =
    entries.length === 0 &&
    (menusByWeek.get(prevWeekStart)?.entries.length ?? 0) > 0;

  // Coste estimado de la semana (M7): suma de los platos con receta, escalado a
  // las raciones del hogar (`servingsFactor`: una receta para 2 en una casa de 4
  // cuesta el doble). Es parcial si algún plato no tiene precio de todos sus
  // ingredientes o no tiene receta.
  const recipeIds = entries
    .map((e) => e.recipeId)
    .filter((id): id is string => Boolean(id));
  // Cuáles de las recetas de HOY se pueden cocinar paso a paso (la tira de hoy
  // solo ofrece el modo cocinado en esas). Van con el coste en la misma tanda, y
  // solo las del día: la consulta lee la columna `steps`, que a propósito no
  // viaja en la de la semana.
  const todayRecipeIds = entries
    .filter((e) => e.date === todayLocalISO())
    .map((e) => e.recipeId)
    .filter((id): id is string => Boolean(id));
  const avoided = readAvoided(prefs);
  const [costMap, cookableRecipeIds, clashes] = await Promise.all([
    getRecipeCostsForIds(recipeIds),
    getCookableRecipeIds(todayRecipeIds),
    getEntryClashes(entries, avoided),
  ]);
  let weekCostTotal = 0;
  let weekCostComplete = true;
  let weekCostAny = false;
  for (const e of entries) {
    if (!e.recipeId) {
      weekCostComplete = false; // texto libre: sin coste conocido
      continue;
    }
    const c = costMap.get(e.recipeId);
    if (c && c.pricedCount > 0) {
      weekCostTotal += c.total * servingsFactor(c.servings, prefs.servings);
      weekCostAny = true;
      if (!c.complete) weekCostComplete = false;
    } else {
      weekCostComplete = false;
    }
  }
  const weekCost = weekCostAny
    ? { total: weekCostTotal, complete: weekCostComplete }
    : null;

  // La suma la hace la app, nunca la IA: el prompt lleva el objetivo como guía,
  // pero quien dice si la semana se pasa es esta cuenta, con los precios reales
  // del histórico. Solo avisa cuando se pasa; ver `week-budget.ts`.
  const budgetWarning = assessWeekBudget(
    weekCost,
    household?.monthlyBudget ?? null,
  );

  // Huecos que el hogar no planifica, resueltos aquí a claves `día|hueco` para
  // que la vista solo tenga que pintarlos. Solo las reglas ACTIVAS: desactivar
  // una sin borrarla tiene que devolver el hueco a la normalidad.
  const skippedSlots = rules
    .filter(
      (r) =>
        r.active &&
        r.kind === "skip_slot" &&
        r.weekday !== null &&
        r.mealSlot !== null,
    )
    .map((r) => `${r.weekday}|${r.mealSlot}`);

  return (
    <PageContainer>
      <LivePage loadedAt={loadedAt} shows={["menu"]} />
      {/* Al imprimir, la cabecera de la hoja la pone MenuView (D5). */}
      <div className="print:hidden">
        <PageHeader
          title="Menús"
          action={
            <div className="flex items-center gap-2">
              {/*
                El recetario era una pestaña «Semana | Recetario» encima del
                contenido, en esta página y en /recetas. Presentaba como
                hermanas de igual peso dos cosas que no se usan igual: la
                semana se mira a diario y el recetario se visita de tanto en
                tanto para añadir o retocar recetas. Esa fila costaba ~54px
                sobre el pliegue en las dos páginas para decir con palabras
                algo que ahora dice este icono, igual que el historial de
                movimientos en el inventario (misma jerarquía: la página
                principal manda y su herramienta cuelga del header).
              */}
              <Button
                asChild
                variant="outline"
                size="icon"
                aria-label="Mis recetas"
              >
                <Link href="/recetas">
                  <BookOpen aria-hidden />
                </Link>
              </Button>
              {menu && entries.length > 0 ? (
                <MenuShareActions menuId={menu.id} />
              ) : null}
            </div>
          }
        />
      </div>
      <MenuView
        weekStart={weekStart}
        menuId={menu?.id ?? null}
        entries={entries}
        pendingCheckin={pendingCheckin}
        weekCost={weekCost}
        budgetWarning={budgetWarning}
        skippedSlots={skippedSlots}
        slots={slots}
        canCopyPrevious={canCopyPrevious}
        nextWeekHasDishes={nextWeekHasDishes}
        cookableRecipeIds={cookableRecipeIds}
        clashes={clashes}
        // El mismo recetario que usan las reglas: sirve al buscador del «+».
        recipes={recipes}
        householdName={household?.name ?? null}
        // Preferencias y reglas ya no son dos secciones al final de la página:
        // viajan con el botón de generar, que es lo que condicionan. La vista
        // monta `MenuSettings` porque el menú de ese icono dispara además el
        // «rehacer todo», que es suyo.
        prefs={prefs}
        avoidNote={unclearNote(avoided)}
        rules={rules}
      />
    </PageContainer>
  );
}
