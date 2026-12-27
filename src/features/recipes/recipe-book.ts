import "server-only";

import { getActiveHouseholdId } from "@/features/household/queries";
import { getInventory } from "@/features/inventory/queries";
import { isOnHand } from "@/features/inventory/status";
import {
  getMenuPrefs,
  getUpcomingDishes,
  type DietStyle,
  type UpcomingDish,
} from "@/features/menus/queries";
import { activeSlots, type SlotDef } from "@/features/menus/slots";
import { getLatestUnitPrices } from "@/features/prices/queries";
import {
  getActiveListContents,
  getProductCatalog,
} from "@/features/shopping-list/queries";
import { shiftDays, todayLocalISO } from "@/lib/dates";
import { readAvoided } from "./avoided";
import { describeDish, type Dish } from "./cookable";
import { kitchenOf, packDish, savedDish } from "./cookable-server";
import { computeRecipeCost, type RecipeCost } from "./cost";
import {
  getRecipeSignals,
  getSavedRecipesForMenu,
  type RecipeSignals,
} from "./queries";
import { SEED_RECIPES } from "./seed";

/** Los días que se ofrecen para poner una receta en el menú, contando hoy. */
const PLAN_DAYS = 14;

/** Una receta de la casa, con la despensa delante. */
export type BookRecipe = {
  dish: Dish;
  mealTypes: string[];
  seasons: string[];
  cost: RecipeCost;
  /** null si la acaban de guardar en el otro móvil. */
  signals: RecipeSignals | null;
};

/** Una de las que trae la app («Explorar recetas»), con la despensa delante. */
export type PackRecipe = {
  dish: Dish;
  mealTypes: string[];
  seasons: string[];
  vegetarian: boolean;
  vegan: boolean;
  glutenFree: boolean;
};

/** Dónde se puede poner una receta, y lo que ya hay en cada sitio. */
export type MenuPlan = {
  /** El primero es hoy. */
  days: string[];
  slots: SlotDef[];
  dishes: UpcomingDish[];
};

export type RecipeBook = {
  /** La más nueva primero. */
  recipes: BookRecipe[];
  /** Todas, también las que la casa ya ha guardado: son el mismo plato si se llaman igual. */
  pack: PackRecipe[];
  plan: MenuPlan;
  /** Cómo se come en casa: con qué dieta se empieza a mirar las de la app. */
  diet: DietStyle;
  /** No hay nada en casa, o nadie lo ha apuntado. */
  pantryEmpty: boolean;
};

/**
 * El recetario del hogar y las recetas de la app, con lo que hace falta para abrir cada
 * ficha sin volver a preguntar: qué hay de cada receta en casa y qué hay ya en el menú.
 * Los pasos no: se piden al desplegarlos (`getDishStepsAction`).
 */
export async function getRecipeBook(): Promise<RecipeBook> {
  const householdId = await getActiveHouseholdId();
  const [saved, signals, prices, catalog, list, inventory, prefs, dishes] =
    await Promise.all([
      getSavedRecipesForMenu(),
      householdId ? getRecipeSignals(householdId) : Promise.resolve([]),
      getLatestUnitPrices(),
      getProductCatalog(),
      getActiveListContents(),
      getInventory(),
      getMenuPrefs(),
      getUpcomingDishes(PLAN_DAYS),
    ]);

  const kitchen = kitchenOf(
    { catalog, list, avoided: readAvoided(prefs) },
    inventory,
  );
  const signalsById = new Map(signals.map((s) => [s.recipeId, s]));
  const today = todayLocalISO();

  return {
    recipes: saved.map((r) => ({
      dish: describeDish(savedDish(r), kitchen),
      mealTypes: r.mealTypes,
      seasons: r.seasons,
      cost: computeRecipeCost(r.ingredients, prices, r.servings),
      signals: signalsById.get(r.id) ?? null,
    })),
    pack: SEED_RECIPES.map((r) => ({
      dish: describeDish(packDish(r), kitchen),
      mealTypes: r.mealTypes,
      seasons: r.seasons,
      vegetarian: r.vegetarian,
      vegan: r.vegan,
      glutenFree: r.glutenFree,
    })),
    plan: {
      days: Array.from({ length: PLAN_DAYS }, (_, i) => shiftDays(today, i)),
      slots: activeSlots(prefs.planBreakfast),
      dishes,
    },
    diet: prefs.dietStyle,
    pantryEmpty: !inventory.some(isOnHand),
  };
}
