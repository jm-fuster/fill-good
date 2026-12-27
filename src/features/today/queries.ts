import "server-only";

import {
  markPantryHref,
  type PantryStaleness,
} from "@/features/inventory/catch-up";
import { getInventory, getPantryStaleness } from "@/features/inventory/queries";
import { isOnHand } from "@/features/inventory/status";
import {
  getMenuPlan,
  getTodayMenu,
  type MenuEntry,
  type MenuPlan,
} from "@/features/menus/queries";
import { currentMealSlot, type MealSlotKey } from "@/features/menus/slots";
import { clashIn } from "@/features/recipes/avoided";
import { describeDish, type Dish } from "@/features/recipes/cookable";
import {
  dishesFor,
  getCookingContext,
  kitchenOf,
} from "@/features/recipes/cookable-server";
import {
  getActiveList,
  getListItems,
  getStockLabels,
  getSuggestions,
  type CatalogProduct,
  type ListItem,
  type Suggestion,
} from "@/features/shopping-list/queries";
import { nowMs, todayLocalISO } from "@/lib/dates";
import { needsIdea, pickIdeas, whatToSpend, type SpendItem } from "./today";

/** Un plato del menú de hoy, con la despensa delante. */
export type TodayDish = MenuEntry & {
  /** Qué lleva y qué falta, o null si se apuntó a mano y no es una receta. */
  dish: Dish | null;
  /** Que lleva algo que no se come en casa, ya dicho, o null. */
  clash: string | null;
  /** Su modo cocinado, o null si no tiene pasos que seguir. */
  cookHref: string | null;
};

export type TodayOverview = {
  /** El día y la comida que tocaban al cargarla. */
  today: string;
  slot: MealSlotKey;
  /** Hora del servidor antes de leer nada (ms). */
  loadedAt: number;
  /** Los platos de hoy, en el orden en que se comen. */
  dishes: TodayDish[];
  /** El menú de hoy en adelante, para dejar un plato para otro día. */
  plan: MenuPlan;
  /** Qué se propone, si queda por decidir qué se come; null si no. */
  ideas: Dish[] | null;
  /** No hay nada en casa con lo que contar, o nadie lo ha apuntado. */
  pantryEmpty: boolean;
  /** Dónde se apunta lo que hay en casa. */
  markHref: string;
  /** La despensa lleva tiempo parada: las ideas saldrían de lo que ya no hay. */
  staleness: PantryStaleness | null;
  spend: SpendItem[];
  /** null si no se pudo cargar. */
  list: { id: string; items: ListItem[] } | null;
  suggestions: Suggestion[];
  /** Lo que hay en casa de cada producto, para avisar al apuntarlo. */
  stock: Record<string, string>;
  catalog: CatalogProduct[];
};

/**
 * Todo lo que enseña Hoy: el menú del día, lo que corre prisa de la despensa y la
 * lista de la compra. Sale en una sola tanda, que es lo que cuesta la consulta más
 * lenta: es la pantalla con la que se abre la app.
 */
export async function getToday(): Promise<TodayOverview> {
  const loadedAt = nowMs();
  const listPromise = getActiveList();
  const [
    menu,
    plan,
    inventory,
    context,
    staleness,
    list,
    items,
    suggestions,
    stock,
  ] = await Promise.all([
    getTodayMenu(),
    getMenuPlan(),
    getInventory(),
    getCookingContext(),
    getPantryStaleness(),
    listPromise,
    listPromise.then((l) => (l ? getListItems(l.id) : [])),
    getSuggestions(),
    getStockLabels(),
  ]);

  const today = todayLocalISO();
  const slot = currentMealSlot();
  const kitchen = kitchenOf(context, inventory);
  const dishes = plan.slots
    .flatMap((s) => menu.filter((e) => e.slot === s.key))
    .map(({ recipe, ...entry }) => {
      const dish = recipe ? describeDish(recipe, kitchen) : null;
      return {
        ...entry,
        dish,
        clash: dish
          ? dish.clash
          : clashIn(
              { name: entry.freeText ?? "", ingredients: [] },
              context.avoided,
            ),
        cookHref: recipe?.hasSteps
          ? `/recetas/${recipe.ref.id}/cocinar?entrada=${entry.id}&desde=hoy`
          : null,
      };
    });

  return {
    today,
    slot,
    loadedAt,
    dishes,
    plan,
    ideas: needsIdea(dishes, slot)
      ? pickIdeas(
          dishesFor(context, inventory, kitchen),
          dishes.map((e) => e.recipeName ?? e.freeText ?? ""),
          [
            ...plan.recent,
            ...plan.dishes.filter((d) => d.date > today).map((d) => d.name),
          ],
        )
      : null,
    pantryEmpty: !inventory.some(isOnHand),
    markHref: markPantryHref(inventory, "hoy"),
    staleness,
    spend: whatToSpend(inventory),
    list: list && { id: list.id, items },
    suggestions,
    stock,
    catalog: context.catalog,
  };
}
