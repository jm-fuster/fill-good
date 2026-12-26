/**
 * Cambia por otra receta del hogar los platos que la IA repite de las semanas
 * anteriores.
 *
 * El prompt ya le prohíbe repetirlos, pero un prompt es una petición: medido en
 * dic-2026, `gemini-3.5-flash-lite` repite uno o dos en cada semana que genera.
 * Las reglas de frecuencia tenían su red determinista (`rules.ts`) y esto no.
 *
 * Módulo PURO (sin I/O), como `rules.ts`: lo fija `npm run check:menu`.
 */
import { normalizeName } from "@/lib/normalize";

import {
  cloneMenu,
  slotAcceptsRecipe,
  type MenuDish,
  type MenuStructure,
} from "./rules";
import {
  canCheckAll,
  fitsForSure,
  isRequired,
  type SwapContext,
} from "./unfit-dishes";

/**
 * El plato por el que cambiar este, o `null` si se queda como está: porque no se
 * repite, porque una regla lo exige o porque no hay ninguno mejor. Un plato repetido
 * es mejor que un hueco.
 *
 * Donde el hogar pide algo que la app no sabe comprobar, no se elige ninguno: repetir
 * es un fastidio; colar lo que alguien no puede comer es otra cosa.
 *
 * El desayuno no se toca: el propio prompt pide que sea «sencillo y repetible».
 */
export function freshAlternative(
  dish: MenuDish,
  slot: string,
  /** Platos que ya están en la semana, para no cambiar una repetición por otra. */
  weekDishNames: Iterable<string>,
  ctx: SwapContext,
): MenuDish | null {
  if (slot === "breakfast" || !canCheckAll(ctx)) return null;

  const recent = new Set(ctx.recentDishes.map((d) => normalizeName(d.name)));
  if (!recent.has(normalizeName(dish.name))) return null;

  if (isRequired(dish, ctx)) return null;

  const taken = new Set([...weekDishNames].map((n) => normalizeName(n)));
  const fresh = ctx.own.find((r) => {
    const name = normalizeName(r.name);
    return (
      slotAcceptsRecipe(slot, r.mealTypes) &&
      !recent.has(name) &&
      !taken.has(name) &&
      fitsForSure(r, ctx.avoided)
    );
  });
  return fresh ? { ...fresh.dish } : null;
}

/**
 * Lo mismo para la semana entera. Va ANTES de `validateAndPatchRules`, para que
 * las reglas del hogar tengan la última palabra. Lo fijado y lo ya vivido no se
 * tocan, pero cuentan como puestos. Devuelve una copia.
 */
export function replaceRecentRepeats(
  menu: MenuStructure,
  ctx: SwapContext,
): MenuStructure {
  const next = cloneMenu(menu);
  const meals = next.days.flatMap((day) => day.meals);

  for (const meal of meals) {
    if (meal.locked) continue;
    for (const [i, dish] of meal.dishes.entries()) {
      if (dish.immutable) continue;
      const fresh = freshAlternative(
        dish,
        meal.slot,
        meals.flatMap((m) => m.dishes.map((d) => d.name)),
        ctx,
      );
      if (fresh) meal.dishes[i] = fresh;
    }
  }
  return next;
}
