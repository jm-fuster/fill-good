import "server-only";

import { getCurrentSeason, todayLocalISO } from "@/lib/dates";
import { normalizeName } from "@/lib/normalize";
import { getActiveHouseholdId } from "@/features/household/queries";
import type { InventoryEntry } from "@/features/inventory/queries";
import { buildCatalogIndex, pantryStock } from "@/features/menus/missing";
import { recipeFitsActiveSlots } from "@/features/menus/prompt-context";
import { getMenuPrefs } from "@/features/menus/queries";
import { activeSlots, currentMealSlot } from "@/features/menus/slots";
import {
  getActiveListContents,
  getProductCatalog,
  type ActiveListContents,
  type CatalogProduct,
} from "@/features/shopping-list/queries";
import { readAvoided, whatClashes, type Avoided } from "./avoided";
import {
  dishNeeds,
  rankDishes,
  urgentProducts,
  type Dish,
  type DishCandidate,
  type DishRecipe,
  type Kitchen,
} from "./cookable";
import {
  getRecipeSignals,
  getSavedRecipesForMenu,
  type SavedRecipeForMenu,
} from "./queries";
import { SEED_RECIPES, type SeedRecipe } from "./seed";
import type { DishNeeds } from "./starter-dishes";

/**
 * Lo que hace falta para decir qué se puede cocinar, menos la despensa: quien
 * llama ya la tiene pedida para pintarla. El catálogo y la lista salen también
 * porque el inventario los usa por su cuenta, y así se piden una vez.
 */
export type CookingContext = {
  candidates: DishCandidate[];
  catalog: CatalogProduct[];
  list: ActiveListContents;
  /** Lo que no se come en casa. Los platos que lo llevan ya no están aquí. */
  avoided: Avoided;
};

/** Una receta del hogar, como el plato que es. */
export function savedDish(recipe: SavedRecipeForMenu): DishRecipe {
  return {
    ref: { kind: "saved", id: recipe.id },
    name: recipe.name,
    description: recipe.description,
    servings: recipe.servings,
    prepMinutes: recipe.prepMinutes,
    hasSteps: recipe.hasSteps,
    ingredients: recipe.ingredients,
  };
}

/** Una del pack, como el plato que es. */
export function packDish(recipe: SeedRecipe): DishRecipe {
  return {
    ref: { kind: "seed", id: recipe.id },
    name: recipe.name,
    description: recipe.description,
    servings: recipe.servings,
    prepMinutes: recipe.prepMinutes,
    hasSteps: recipe.steps.length > 0,
    ingredients: recipe.ingredients.map((i) => ({
      ...i,
      productId: null,
      optional: false,
    })),
  };
}

/** Cuántos platos avanza cada día el comienzo del pack. */
const PACK_STEP = 7;

/**
 * El pack, empezando cada día por un plato distinto. A igualdad de todo manda el
 * orden, y una casa que no valora ni marca lo que cocina —la mayoría, al
 * empezar— tendría siempre los mismos platos arriba.
 */
export function packOfTheDay() {
  const day = Date.parse(todayLocalISO()) / 86_400_000;
  const start = (day * PACK_STEP) % SEED_RECIPES.length;
  return [...SEED_RECIPES.slice(start), ...SEED_RECIPES.slice(0, start)];
}

/**
 * Los platos que se le pueden proponer al hogar: sus recetas y, detrás, las del
 * pack que no tenga ya guardadas. El recetario suele estar vacío al empezar (de seis
 * casas con despensa, cuatro no tienen ni una), así que sin el pack la pantalla no
 * tendría nada que decir justo cuando más falta hace.
 *
 * Los que llevan algo que no se come en casa no se proponen, tampoco los suyos: esos
 * siguen en «Mis recetas», con su aviso.
 */
export async function getCookingContext(): Promise<CookingContext> {
  const householdId = await getActiveHouseholdId();
  const [saved, signals, prefs, catalog, list] = await Promise.all([
    getSavedRecipesForMenu(),
    householdId ? getRecipeSignals(householdId) : Promise.resolve([]),
    getMenuPrefs(),
    getProductCatalog(),
    getActiveListContents(),
  ]);

  const signalsById = new Map(signals.map((s) => [s.recipeId, s]));
  const own: DishCandidate[] = saved.map((r) => ({
    ...savedDish(r),
    mealTypes: r.mealTypes,
    seasons: r.seasons,
    avgRating: signalsById.get(r.id)?.avgRating ?? null,
    lastCookedAt: signalsById.get(r.id)?.lastCookedAt ?? null,
  }));

  const savedNames = new Set(saved.map((r) => normalizeName(r.name)));
  const slots = activeSlots(prefs.planBreakfast).map((s) => s.key);
  const pack: DishCandidate[] = packOfTheDay()
    .filter(
      (r) =>
        !savedNames.has(normalizeName(r.name)) &&
        recipeFitsActiveSlots(r.mealTypes, slots),
    )
    .map((r) => ({
      ...packDish(r),
      mealTypes: r.mealTypes,
      seasons: r.seasons,
      avgRating: null,
      lastCookedAt: null,
    }));

  const avoided = readAvoided(prefs);
  return {
    candidates: [...own, ...pack].filter(
      (dish) => whatClashes(dish, avoided) === null,
    ),
    catalog,
    list,
    avoided,
  };
}

/** La casa contra la que se miran los platos, preparada una vez para todos. */
export function kitchenOf(
  context: Pick<CookingContext, "catalog" | "list" | "avoided">,
  inventory: readonly InventoryEntry[],
): Kitchen {
  return {
    index: buildCatalogIndex(context.catalog),
    pantry: {
      ...pantryStock(inventory),
      listProductIds: context.list.productIds,
      listNames: context.list.names,
    },
    urgent: urgentProducts(inventory),
    avoided: context.avoided,
  };
}

/** Los platos que salen con esa despensa, ya ordenados. */
export function dishesFor(
  context: CookingContext,
  inventory: readonly InventoryEntry[],
  kitchen: Kitchen = kitchenOf(context, inventory),
): Dish[] {
  return rankDishes({
    ...kitchen,
    candidates: context.candidates,
    moment: {
      todayISO: todayLocalISO(),
      season: getCurrentSeason(),
      slot: currentMealSlot(),
    },
  });
}

/** Los mismos platos, para contarlos mientras se marca la despensa. */
export function starterDishes(context: CookingContext): DishNeeds[] {
  return dishNeeds(context.candidates, buildCatalogIndex(context.catalog));
}
