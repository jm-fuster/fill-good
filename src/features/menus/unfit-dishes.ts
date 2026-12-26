/**
 * Cambia los platos de la IA que llevan algo que no se come en casa.
 *
 * El prompt ya le dice la dieta y lo que se evita, pero un prompt es una petición, y hasta
 * dic-2026 nadie miraba lo que contestaba. Va antes de los repetidos (`recent-repeats.ts`)
 * y de las reglas de frecuencia, que tienen la última palabra: un plato que una regla pide
 * por su nombre se queda, lleve lo que lleve.
 *
 * Módulo PURO (sin I/O), como `rules.ts`: lo fija `npm run check:menu`. Qué choca con qué
 * lo decide `recipes/avoided.ts`, y eso lo fija `check:evita`.
 */
import {
  avoidsAnything,
  isAllKnown,
  whatClashes,
  type Avoided,
  type DishContents,
} from "@/features/recipes/avoided";
import { normalizeName } from "@/lib/normalize";
import {
  cloneMenu,
  slotAcceptsRecipe,
  type MenuDish,
  type MenuStructure,
} from "./rules";

/** Una receta que se puede poner en lugar de otro plato, y el plato que hay que poner. */
export type Substitute = DishContents & {
  mealTypes: readonly string[];
  dish: MenuDish;
};

/** Lo que hay que saber del hogar para cambiar un plato por otro. */
export type SwapContext = {
  avoided: Avoided;
  /** Lo que lleva un plato de la IA. */
  contentsOf: (dish: MenuDish) => DishContents;
  /** Sus recetas de temporada, de más a menos recomendable. */
  own: readonly Substitute[];
  /** Las que trae la app, para las casas que tienen pocas. */
  pack: readonly Substitute[];
  /** Nombres de los platos recientes (ver `collectRecentDishes`). */
  recentDishes: readonly { name: string }[];
  /** Reglas ACTIVAS del hogar. */
  rules: readonly {
    kind: string;
    recipeId: string | null;
    textRule: string | null;
  }[];
};

/**
 * ¿Sabe la app comprobar todo lo que pide esta casa? Lo que se escribe a mano solo lo lee
 * la IA: una regla libre puede decir «somos celíacos», y con ella por medio la app no pone
 * platos que no haya guardado el propio hogar.
 */
export function canCheckAll({ avoided, rules }: SwapContext): boolean {
  return (
    avoided.unclear.length === 0 &&
    !rules.some((r) => r.kind === "free_text" && r.textRule?.trim())
  );
}

/** ¿Vale para esta casa, seguro? Si no se evita nada, vale cualquiera. */
export function fitsForSure(recipe: DishContents, avoided: Avoided): boolean {
  if (!avoidsAnything(avoided)) return true;
  return whatClashes(recipe, avoided) === null && isAllKnown(recipe);
}

/** ¿Pide una regla que esta receta salga cada semana? */
export function isRequired(dish: MenuDish, { rules }: SwapContext): boolean {
  return rules.some(
    (r) =>
      r.kind === "recipe_min_week" &&
      r.recipeId !== null &&
      r.recipeId === dish.savedRecipeId,
  );
}

/** ¿Lleva este plato algo que no se come en casa? */
export function isUnfit(dish: MenuDish, ctx: SwapContext): boolean {
  return (
    !isRequired(dish, ctx) &&
    whatClashes(ctx.contentsOf(dish), ctx.avoided) !== null
  );
}

/**
 * El plato que se pone en su lugar, o `null` si no hay ninguno que valga seguro. Mejor uno
 * que no se haya comido hace poco, y si no queda, uno repetido. El desayuno puede ser el
 * mismo todos los días.
 */
export function fitAlternative(
  slot: string,
  weekDishNames: Iterable<string>,
  ctx: SwapContext,
): MenuDish | null {
  const inWeek = new Set([...weekDishNames].map(normalizeName));
  const recent = new Set(ctx.recentDishes.map((d) => normalizeName(d.name)));
  const valid = [...ctx.own, ...(canCheckAll(ctx) ? ctx.pack : [])].filter(
    (r) =>
      slotAcceptsRecipe(slot, r.mealTypes) &&
      (slot === "breakfast" || !inWeek.has(normalizeName(r.name))) &&
      fitsForSure(r, ctx.avoided),
  );
  const best = valid.find((r) => !recent.has(normalizeName(r.name))) ?? valid[0];
  return best ? { ...best.dish } : null;
}

export type UnfitResult = {
  menu: MenuStructure;
  /** Los que se han cambiado por otro. */
  swapped: number;
  /** Los que se han quitado sin poner nada, porque no había qué. */
  dropped: number;
};

/** Lo mismo para la semana entera. Lo fijado y lo ya vivido no se tocan. */
export function replaceUnfitDishes(
  menu: MenuStructure,
  ctx: SwapContext,
): UnfitResult {
  const next = cloneMenu(menu);
  const meals = next.days.flatMap((day) => day.meals);
  let swapped = 0;
  let dropped = 0;

  for (const meal of meals) {
    if (meal.locked) continue;
    for (const dish of [...meal.dishes]) {
      if (dish.immutable || !isUnfit(dish, ctx)) continue;
      const names = meals.flatMap((m) => m.dishes.map((d) => d.name));
      const other = fitAlternative(meal.slot, names, ctx);
      meal.dishes.splice(meal.dishes.indexOf(dish), 1, ...(other ? [other] : []));
      if (other) swapped += 1;
      else dropped += 1;
    }
  }
  return { menu: next, swapped, dropped };
}

const dishes = (count: number) => (count === 1 ? "1 plato" : `${count} platos`);

/** Lo que se le cuenta a quien ha pedido la semana, o nada si no se ha cambiado nada. */
export function unfitNote({
  swapped,
  dropped,
}: Pick<UnfitResult, "swapped" | "dropped">): string | undefined {
  const total = swapped + dropped;
  if (total === 0) return undefined;
  const why = `que ${total === 1 ? "llevaba" : "llevaban"} algo que evitas`;
  if (dropped === 0) return `Hemos cambiado ${dishes(swapped)} ${why}.`;
  if (swapped === 0) return `Hemos quitado ${dishes(dropped)} ${why}.`;
  return `Hemos cambiado ${dishes(swapped)} y quitado ${dropped}, porque llevaban algo que evitas.`;
}
