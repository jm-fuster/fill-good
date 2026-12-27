/**
 * Qué se puede cocinar con lo que hay en casa (puro, sin I/O y sin IA). De aquí
 * salen la pantalla «Qué puedes cocinar», el aviso del inventario que lleva a
 * ella y lo que contesta «¿Qué hago hoy?» en Menús.
 *
 * Existe porque apuntar la despensa no devolvía nada en el momento. Medido el
 * 24-dic-2026: tres hogares marcaron 18, 31 y 57 productos al crear la casa y
 * ninguno volvió a apuntar nada pasados los tres primeros minutos. Lo primero
 * que la app hace con esos productos tiene que verse ahí mismo.
 *
 * Dónde está cada ingrediente NO se decide aquí: lo dice `classifyIngredients`
 * (`menus/missing.ts`), la misma cuenta que llena la lista de la compra y que lee
 * el generador de menús. Este módulo solo agrupa y ordena.
 *
 * Las cantidades no se miran, y la pantalla lo avisa. Lo que se marca al empezar
 * entra con un 1 que no ha contado nadie: comparándolo con la receta, a quien
 * acaba de marcar los huevos le faltarían huevos para la tortilla.
 */
import type { Season } from "@/lib/dates";
import { normalizeName } from "@/lib/normalize";
import type { UnitType } from "@/lib/supabase/types";
import {
  dueOf,
  isOnHand,
  type Due,
  type FreshnessEstimate,
} from "@/features/inventory/status";
import { isAssumedBasic } from "@/features/menus/ingredient-match";
import {
  classifyIngredients,
  resolveIngredient,
  together,
  varietiesOf,
  type CatalogIndex,
  type ClassifiedIngredient,
  type IngredientStatus,
  type PantryContext,
} from "@/features/menus/missing";
import { slotAcceptsRecipe } from "@/features/menus/rules";
import {
  allergensIn,
  clashText,
  clashTip,
  whatClashes,
  type Avoided,
} from "./avoided";
import type { DishNeeds } from "./starter-dishes";

/**
 * De dónde sale un plato: del recetario del hogar (`saved`), del pack de la app
 * (`seed`) o de una receta que escribió la IA para el menú y nadie ha guardado
 * (`menu`): es del hogar, pero no está en «Mis recetas» ni se puede editar.
 */
export type DishRef = { kind: "saved" | "menu" | "seed"; id: string };

export type CandidateIngredient = {
  name: string;
  productId: string | null;
  quantity: number | null;
  unit: UnitType | null;
  optional: boolean;
};

/** Un plato, antes de mirar la despensa. */
export type DishRecipe = {
  ref: DishRef;
  name: string;
  description: string | null;
  servings: number;
  prepMinutes: number | null;
  /** Dice cómo se hace. Los pasos no viajan: se piden al abrirlos en la ficha. */
  hasSteps: boolean;
  ingredients: CandidateIngredient[];
};

/** Un plato que se podría proponer, con lo que decide si conviene. */
export type DishCandidate = DishRecipe & {
  mealTypes: string[];
  seasons: string[];
  /** Media del hogar, o null si nadie lo ha valorado. */
  avgRating: number | null;
  /** Última vez que se cocinó (YYYY-MM-DD), o null si nunca. */
  lastCookedAt: string | null;
};

/** Un ingrediente como se enseña: dónde está y qué hace de él. */
export type DishIngredient = {
  key: string;
  name: string;
  quantity: number | null;
  unit: UnitType | null;
  optional: boolean;
  /** Sal, aceite… Es parte del plato, pero no lo que explica que salga. */
  basic: boolean;
  status: IngredientStatus;
  /**
   * El producto del hogar que vale por el ingrediente, cuando se llama de otra
   * forma: la receta pide «Leche» y en casa hay «Leche semidesnatada».
   */
  madeWith: string | null;
  /** No está, aunque siga en el inventario: puede que ya no quede. */
  doubtful: boolean;
  /** Si está en casa y corre prisa. */
  urgency: Due | null;
};

export type Dish = {
  /**
   * El nombre normalizado. No es el id: un plato del pack que se pone en el menú
   * de hoy pasa a ser una receta del hogar, y es el mismo plato.
   */
  key: string;
  ref: DishRef;
  name: string;
  description: string | null;
  servings: number;
  prepMinutes: number | null;
  hasSteps: boolean;
  ingredients: DishIngredient[];
  /**
   * Cuántas cosas no están en casa, contando lo que ya está en la lista y sin
   * contar lo opcional. Decide el grupo en el que sale el plato.
   */
  away: number;
  /** Que lleva algo que no se come en casa, ya dicho, o null. */
  clash: string | null;
  /** Cómo se quita ese aviso, si es una receta de la casa y se puede. */
  clashTip: string | null;
  /** Los alérgenos que se ven en los nombres de lo que lleva. */
  allergens: string[];
};

/** El momento en que se pregunta: decide la temporada y si toca comida o cena. */
export type CookingMoment = {
  todayISO: string;
  season: Season;
  slot: "lunch" | "dinner";
};

/** Una fila de la despensa, con lo que hace falta para saber si corre prisa. */
export type UrgencyRow = {
  productId: string;
  quantity: number;
  expiryDate: string | null;
  estimate: FreshnessEstimate | null;
  useSoon: boolean;
  unseenFor: string | null;
  minQuantity: number | null;
};

/**
 * Qué productos conviene gastar ya o se han pasado, con el mismo criterio que los
 * avisos del inventario (`dueOf`). De un producto repartido en dos
 * sitios cuenta la fila que antes caduca.
 */
export function urgentProducts(
  rows: readonly UrgencyRow[],
): ReadonlyMap<string, Due> {
  const urgent = new Map<string, Due>();
  for (const row of rows) {
    const due = isOnHand(row) ? dueOf(row) : null;
    if (!due || due.state === "ok") continue;
    const known = urgent.get(row.productId);
    if (!known || (due.days ?? Infinity) < (known.days ?? Infinity)) {
      urgent.set(row.productId, due);
    }
  }
  return urgent;
}

/** Días sin repetir por debajo de los cuales un plato descansa. */
const RECENT_COOK_DAYS = 7;

function daysBetween(fromISO: string, toISO: string): number {
  const from = new Date(`${fromISO}T00:00:00`).getTime();
  const to = new Date(`${toISO}T00:00:00`).getTime();
  return Math.round((to - from) / 86_400_000);
}

/**
 * Cuánto conviene un plato entre los que están igual de a mano. Manda gastar lo
 * que caduca; después, lo que gusta y hace tiempo que no se hace. Fuera de
 * temporada no se esconde (el gazpacho en diciembre se puede hacer), pero va al
 * final.
 */
function dishScore(
  candidate: DishCandidate,
  ingredients: readonly DishIngredient[],
  moment: CookingMoment,
): number {
  let score = (candidate.avgRating ?? 3) * 4;

  // Lo que ya se ha pasado no suma, tenga fecha o sea lo que suele aguantar: el
  // plato sale igual, con su aviso, pero la app no empuja a cocinar con ello.
  if (ingredients.some((i) => i.urgency && (i.urgency.days ?? 0) >= 0)) {
    score += 35;
  }

  if (candidate.lastCookedAt !== null) {
    const days = daysBetween(candidate.lastCookedAt, moment.todayISO);
    score += days <= RECENT_COOK_DAYS ? -40 : Math.min(days, 30) * 0.5;
  } else if (candidate.ref.kind === "saved") {
    score += 12;
  }

  const inSeason =
    candidate.seasons.length === 0 ||
    candidate.seasons.includes("all") ||
    candidate.seasons.includes(moment.season);
  if (!inSeason) score -= 60;
  if (slotAcceptsRecipe(moment.slot, candidate.mealTypes)) score += 15;

  // Lo que falta ya está apuntado: queda menos que en los demás de su grupo.
  if (!ingredients.some((i) => i.status === "missing" && !i.optional)) score += 5;

  return score;
}

function toDishIngredient(
  line: ClassifiedIngredient<CandidateIngredient>,
  urgent: ReadonlyMap<string, Due>,
): DishIngredient {
  const { ingredient, repeats, status, match, doubtful } = line;
  const { quantity, unit } = repeats.reduce(
    (sum, more) => together(sum, more),
    ingredient,
  );
  const inHand = status === "stock" || status === "list";
  const otherName =
    match !== null &&
    normalizeName(match.productName) !== normalizeName(ingredient.name);
  return {
    key: line.key,
    name: ingredient.name,
    quantity,
    unit,
    optional: ingredient.optional && repeats.every((i) => i.optional),
    basic: isAssumedBasic(normalizeName(ingredient.name)),
    status,
    madeWith: inHand && otherName ? match.productName : null,
    doubtful,
    urgency:
      status === "stock" && match ? (urgent.get(match.productId) ?? null) : null,
  };
}

/**
 * La casa contra la que se mira un plato: qué hay, qué está apuntado, qué corre prisa y
 * qué no se come.
 */
export type Kitchen = {
  index: CatalogIndex;
  pantry: PantryContext;
  urgent: ReadonlyMap<string, Due>;
  avoided: Avoided;
};

/**
 * Un plato con la despensa delante: dónde está cada cosa que lleva. Vale para
 * cualquiera, salga de la despensa o no; cuáles se proponen lo decide
 * `rankDishes`.
 */
export function describeDish(
  recipe: DishRecipe,
  { index, pantry, urgent, avoided }: Kitchen,
): Dish {
  const clash = whatClashes(recipe, avoided);
  const ingredients = classifyIngredients(
    recipe.ingredients,
    index,
    pantry,
  ).map((line) => toDishIngredient(line, urgent));
  return {
    key: normalizeName(recipe.name),
    ref: recipe.ref,
    name: recipe.name,
    description: recipe.description,
    servings: recipe.servings,
    prepMinutes: recipe.prepMinutes,
    hasSteps: recipe.hasSteps,
    ingredients,
    away: ingredients.filter(
      (i) => !i.optional && (i.status === "missing" || i.status === "list"),
    ).length,
    clash: clash && clashText(clash),
    clashTip: clash && recipe.ref.kind === "saved" ? clashTip(clash) : null,
    allergens: allergensIn(recipe.ingredients),
  };
}

/**
 * Los platos que salen con la despensa, de los que ya se pueden hacer a los que
 * más cosas les faltan y, dentro de cada escalón, por conveniencia. A igualdad se
 * respeta el orden de entrada.
 *
 * Un plato del que no hay NADA en casa no entra: no es algo que salga de la
 * despensa, es una receta cualquiera. Tener la sal, o algo que el plato lleva si
 * apetece, no cuenta: con el aceite apuntado saldría el pack entero.
 */
export function rankDishes({
  candidates,
  moment,
  ...kitchen
}: Kitchen & {
  candidates: readonly DishCandidate[];
  moment: CookingMoment;
}): Dish[] {
  const ranked = candidates.flatMap((candidate, order) => {
    const dish = describeDish(candidate, kitchen);
    const { ingredients } = dish;
    if (
      !ingredients.some((i) => i.status === "stock" && !i.basic && !i.optional)
    ) {
      return [];
    }
    return [{ dish, order, score: dishScore(candidate, ingredients, moment) }];
  });

  return ranked
    .sort(
      (a, b) =>
        a.dish.away - b.dish.away || b.score - a.score || a.order - b.order,
    )
    .map((r) => r.dish);
}

/** Los platos a los que les falta lo mismo, para enseñarlos juntos. */
export type DishGroup = { away: number; dishes: Dish[] };

/** Hasta cuántas cosas que faltan se enseña un plato siempre. */
const MAX_AWAY = 2;
/** Si con eso no se llega a estos platos, se enseñan también los siguientes. */
const MIN_DISHES = 5;

/**
 * Los grupos de la pantalla. Un plato al que le faltan cuatro cosas no se cocina
 * con lo que hay, así que solo sale cuando la despensa es tan corta que no hay
 * nada mejor que enseñar.
 */
export function groupDishes(dishes: readonly Dish[]): DishGroup[] {
  const groups: DishGroup[] = [];
  let shown = 0;
  for (const dish of dishes) {
    const last = groups.at(-1);
    if (last?.away === dish.away) {
      last.dishes.push(dish);
    } else {
      if (dish.away > MAX_AWAY && shown >= MIN_DISHES) break;
      groups.push({ away: dish.away, dishes: [dish] });
    }
    shown += 1;
  }
  return groups;
}

/** Lo que dice el aviso del inventario. */
export type CookableSummary = {
  /** `true`: ya se pueden cocinar. `false`: les falta una cosa. */
  ready: boolean;
  count: number;
  /** Los nombres, en el orden de la pantalla a la que lleva el aviso. */
  names: string[];
};

/**
 * El aviso habla de lo que ya se puede cocinar y, si no hay nada, de aquello a lo
 * que le falta una sola cosa. Más allá de eso no hay noticia: null.
 */
export function summarizeDishes(
  dishes: readonly Dish[],
): CookableSummary | null {
  for (const away of [0, 1]) {
    const names = dishes.filter((d) => d.away === away).map((d) => d.name);
    if (names.length > 0) return { ready: away === 0, count: names.length, names };
  }
  return null;
}

/**
 * Qué productos valen por cada cosa que lleva un plato, para poder contar platos
 * en el navegador mientras se marca la despensa por primera vez. Son las reglas
 * de `classifyIngredients` con una despensa vacía: lo básico se da por hecho y lo
 * opcional no cuenta. Lo que no tiene producto en el catálogo no lo vale nadie.
 */
export function dishNeeds(
  candidates: readonly DishCandidate[],
  index: CatalogIndex,
): DishNeeds[] {
  return candidates.flatMap((candidate) => {
    const needs = new Map<string, string[]>();
    for (const ingredient of candidate.ingredients) {
      const norm = normalizeName(ingredient.name);
      if (!norm || ingredient.optional || isAssumedBasic(norm)) continue;
      const match = resolveIngredient(norm, ingredient.productId, index);
      const key = match?.productId ?? norm;
      if (needs.has(key)) continue;
      const ids = [
        match?.productId,
        index.byNorm.get(norm)?.id,
        ...varietiesOf(norm, index).map((c) => c.id),
      ];
      needs.set(key, [...new Set(ids.filter((id) => id !== undefined))]);
    }
    return needs.size > 0 ? [[...needs.values()]] : [];
  });
}
