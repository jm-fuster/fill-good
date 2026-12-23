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

import type { DietStyle } from "./queries";
import { cloneMenu, slotAcceptsRecipe, type MenuStructure } from "./rules";

export type FreshRecipe = { id: string; name: string; mealTypes: string[] };

export type RepeatContext = {
  /** Nombres de los platos recientes (ver `collectRecentDishes`). */
  recentDishes: readonly { name: string }[];
  /** Recetario de temporada, de más a menos recomendable. */
  candidates: readonly FreshRecipe[];
  /** Reglas ACTIVAS del hogar. */
  rules: readonly {
    kind: string;
    recipeId: string | null;
    textRule: string | null;
  }[];
  dietStyle: DietStyle;
  avoidText: string | null;
};

/**
 * ¿Puede la app elegir una receta sin preguntarle al modelo?
 *
 * Solo si no hay nada que ella no sepa comprobar. La dieta, los ingredientes que
 * se evitan y las reglas en texto libre viven en el prompt: ninguna receta dice
 * en la base si lleva gluten, así que en esas casas un plato repetido se queda.
 * Repetir es un fastidio; colar lo que alguien no puede comer es otra cosa.
 */
function canChooseAlone(ctx: RepeatContext): boolean {
  return (
    ctx.dietStyle === "omnivore" &&
    !ctx.avoidText?.trim() &&
    !ctx.rules.some((r) => r.kind === "free_text" && r.textRule?.trim())
  );
}

/**
 * La receta por la que cambiar este plato, o `null` si se queda como está: porque
 * no se repite, porque una regla lo exige o porque no hay ninguna mejor. Un plato
 * repetido es mejor que un hueco.
 *
 * El desayuno no se toca: el propio prompt pide que sea «sencillo y repetible».
 */
export function freshAlternative(
  dish: { savedRecipeId: string | null; name: string },
  slot: string,
  /** Platos que ya están en la semana, para no cambiar una repetición por otra. */
  weekDishNames: Iterable<string>,
  ctx: RepeatContext,
): FreshRecipe | null {
  if (slot === "breakfast" || !canChooseAlone(ctx)) return null;

  const recent = new Set(ctx.recentDishes.map((d) => normalizeName(d.name)));
  if (!recent.has(normalizeName(dish.name))) return null;

  const requiredByRule = ctx.rules.some(
    (r) =>
      r.kind === "recipe_min_week" &&
      r.recipeId !== null &&
      r.recipeId === dish.savedRecipeId,
  );
  if (requiredByRule) return null;

  const taken = new Set([...weekDishNames].map((n) => normalizeName(n)));
  return (
    ctx.candidates.find((c) => {
      const name = normalizeName(c.name);
      return (
        slotAcceptsRecipe(slot, c.mealTypes) &&
        !recent.has(name) &&
        !taken.has(name)
      );
    }) ?? null
  );
}

/**
 * Lo mismo para la semana entera. Va ANTES de `validateAndPatchRules`, para que
 * las reglas del hogar tengan la última palabra. Lo fijado y lo ya vivido no se
 * tocan, pero cuentan como puestos. Devuelve una copia.
 */
export function replaceRecentRepeats(
  menu: MenuStructure,
  ctx: RepeatContext,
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
      if (fresh) meal.dishes[i] = { savedRecipeId: fresh.id, name: fresh.name };
    }
  }
  return next;
}
