import "server-only";

import { getActiveHouseholdId } from "@/features/household/queries";
import { getInventory } from "@/features/inventory/queries";
import {
  getMenuPrefs,
  getUpcomingDishes,
  type UpcomingDish,
} from "@/features/menus/queries";
import { activeSlots, type SlotDef } from "@/features/menus/slots";
import { getLatestUnitPrices } from "@/features/prices/queries";
import {
  getActiveListContents,
  getProductCatalog,
} from "@/features/shopping-list/queries";
import { shiftDays, todayLocalISO } from "@/lib/dates";
import { describeDish, type Dish } from "./cookable";
import { kitchenOf, savedDish } from "./cookable-server";
import { computeRecipeCost, type RecipeCost } from "./cost";
import {
  getRecipeSignals,
  getSavedRecipesForMenu,
  type RecipeSignals,
} from "./queries";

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
  plan: MenuPlan;
  /** No hay nada en casa, o nadie lo ha apuntado. */
  pantryEmpty: boolean;
};

/**
 * El recetario del hogar, con lo que hace falta para abrir cada ficha sin volver a
 * preguntar: qué hay de cada receta en casa y qué hay ya en el menú. Los pasos no: se
 * piden al desplegarlos (`getDishStepsAction`).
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

  const kitchen = kitchenOf({ catalog, list }, inventory);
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
    plan: {
      days: Array.from({ length: PLAN_DAYS }, (_, i) => shiftDays(today, i)),
      slots: activeSlots(prefs.planBreakfast),
      dishes,
    },
    pantryEmpty: inventory.every((i) => i.quantity <= 0),
  };
}
