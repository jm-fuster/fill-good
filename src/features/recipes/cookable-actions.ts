"use server";

import { revalidatePath } from "next/cache";

import { getWeekStart, todayLocalISO } from "@/lib/dates";
import { normalizeName } from "@/lib/normalize";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentHousehold } from "@/features/household/queries";
import {
  addRecipeToMenuAction,
  addRecipeToSlotAction,
  confirmMissingForRecipeAction,
} from "@/features/menus/actions";
import {
  computeMissingFor,
  insertMissingToList,
} from "@/features/menus/missing-server";
import { getActiveList } from "@/features/shopping-list/queries";
import { importSeedRecipeAction } from "./actions";
import type { DishRef } from "./cookable";
import { getRecipeForCooking } from "./queries";
import { dishMissingSchema, dishRefSchema, planRecipeSchema } from "./schemas";
import { getSeedRecipeById } from "./seed";

export type DishActionState = {
  error?: string;
  ok?: boolean;
  /** Cuántas cosas se han apuntado en la lista. */
  added?: number;
  /** El plato ya estaba ahí: en el menú de hoy, o en el hueco elegido. */
  already?: boolean;
  /** En qué comida de hoy ha quedado. */
  slot?: string;
  /** Era del pack y ahora es también una receta del hogar. */
  saved?: boolean;
};

export type DishStepsState = {
  error?: string;
  steps?: string[];
  /** Los guardó la IA sin que nadie los revisara (ver `lib/ai/provenance.ts`). */
  fromAi?: boolean;
};

const PAGE = "/inventario/platos";
const BOOK = "/recetas";

/**
 * Cómo se hace un plato. Se pide al desplegarlo en su ficha y no viaja con los
 * platos, por lo mismo que en Menús: la pantalla trae decenas y se lee el de uno.
 */
export async function getDishStepsAction(
  dish: DishRef,
): Promise<DishStepsState> {
  const parsed = dishRefSchema.safeParse(dish);
  if (!parsed.success) return { error: "No encontramos ese plato." };
  const { kind, id } = parsed.data;
  const recipe =
    kind === "seed" ? getSeedRecipeById(id) : await getRecipeForCooking(id);
  if (!recipe) return { error: "No encontramos ese plato." };
  return {
    steps: recipe.steps,
    fromAi: "stepsFromAi" in recipe && recipe.stepsFromAi,
  };
}

/**
 * Apunta en la lista lo que le falta a un plato. `keys` son las cosas que la
 * pantalla enseñaba como falta y SOLO sirven para filtrar: qué falta se vuelve a
 * calcular aquí, con la misma cuenta que el menú y el modo cocinado, así que lo
 * que se haya comprado mientras tanto no se apunta.
 */
export async function addDishMissingToListAction(
  dish: DishRef,
  keys: string[],
): Promise<DishActionState> {
  const parsed = dishMissingSchema.safeParse({ dish, keys });
  if (!parsed.success) return { error: "No encontramos ese plato." };
  const { kind, id } = parsed.data.dish;

  let result: DishActionState;
  if (kind !== "seed") {
    result = await confirmMissingForRecipeAction(id, parsed.data.keys);
  } else {
    const seed = getSeedRecipeById(id);
    if (!seed) return { error: "No encontramos ese plato." };
    const household = await getCurrentHousehold();
    if (!household) return { error: "No perteneces a ningún hogar." };
    const list = await getActiveList();
    if (!list) return { error: "No hay lista activa." };
    const missing = await computeMissingFor(
      household.id,
      list.id,
      seed.ingredients.map((i) => ({
        name: i.name,
        productId: null,
        unit: i.unit,
      })),
    );
    result = await insertMissingToList(missing, parsed.data.keys);
  }

  if (!result.error) revalidatePath(PAGE);
  return result;
}

/**
 * Guarda en el recetario una receta del pack. También se vuelve a pedir la pantalla si la
 * casa ya la tenía: quien la pide no lo sabe, porque la acaba de guardar la otra persona.
 */
export async function savePackRecipeAction(
  id: string,
): Promise<DishActionState> {
  const own = await ownRecipe({ kind: "seed", id });
  revalidatePath(BOOK);
  return "error" in own ? own : { ok: true, already: !own.saved };
}

/**
 * Pone un plato en el menú de hoy. Uno del pack se guarda antes en el recetario:
 * cocinarlo es motivo de sobra para tenerlo ahí.
 */
export async function planDishTodayAction(
  dish: DishRef,
): Promise<DishActionState> {
  const parsed = dishRefSchema.safeParse(dish);
  if (!parsed.success) return { error: "No encontramos ese plato." };
  const own = await ownRecipe(parsed.data);
  if ("error" in own) return own;

  const planned = await addRecipeToMenuAction(own.id);
  if (planned.error) return { error: planned.error };
  revalidatePath(PAGE);
  return {
    ok: true,
    already: planned.already,
    slot: planned.slot,
    saved: own.saved,
  };
}

/**
 * Pone una receta en el día y la comida que se elijan en su ficha, y si es del pack la
 * guarda. En qué semana cae lo dice la fecha: aquí no hay ninguna a la vista, como en
 * Menús.
 *
 * La pantalla puede llevar un rato abierta. Si es de ayer, su «hoy» ya no vale, y va de
 * vuelta con los días de ahora; y si la receta ya está en ese hueco, no se pone otra vez.
 */
export async function planRecipeAction(
  dish: DishRef,
  date: string,
  slot: string,
): Promise<DishActionState> {
  const parsed = planRecipeSchema.safeParse({ dish, date, slot });
  if (!parsed.success) return { error: "No se pudo añadir al menú." };
  ({ dish, date, slot } = parsed.data);
  const household = await getCurrentHousehold();
  if (!household) return { error: "No perteneces a ningún hogar." };

  // También si no sale: lo que se ha quedado viejo es la pantalla.
  revalidatePath(BOOK);
  if (date < todayLocalISO()) {
    return { error: "Ese día ya ha pasado. Elige otro." };
  }

  // Con el día ya comprobado: decir que no y dejarla guardada serían dos respuestas.
  const own = await ownRecipe(dish);
  if ("error" in own) return own;

  const { data: there } = await createServerSupabaseClient()
    .from("menu_entries")
    .select("id")
    .eq("household_id", household.id)
    .eq("date", date)
    .eq("meal_slot", slot)
    .eq("recipe_id", own.id)
    .is("skipped_at", null)
    .limit(1)
    .maybeSingle();
  if (there) return { ok: true, already: true };

  const week = getWeekStart(new Date(`${date}T00:00:00`));
  const planned = await addRecipeToSlotAction(week, date, slot, own.id);
  return planned.error
    ? { error: planned.error }
    : { ok: true, saved: own.saved };
}

/**
 * La receta del hogar que es ese plato. Uno del pack se guarda antes, porque el menú
 * apunta a recetas del hogar; si la casa ya lo tenía —lo guardó la otra persona, o tiene
 * una suya que se llama igual—, vale el suyo.
 */
async function ownRecipe({
  kind,
  id,
}: DishRef): Promise<{ id: string; saved: boolean } | { error: string }> {
  if (kind !== "seed") return { id, saved: false };
  const imported = await importSeedRecipeAction(id);
  if (imported.id) return { id: imported.id, saved: true };
  const copy = await findOwnCopy(id);
  return copy
    ? { id: copy, saved: false }
    : { error: imported.error ?? "No se pudo guardar la receta." };
}

/** La receta del hogar que se llama como ese plato del pack, si ya la tiene. */
async function findOwnCopy(seedId: string): Promise<string | null> {
  const seed = getSeedRecipeById(seedId);
  const household = await getCurrentHousehold();
  if (!seed || !household) return null;
  const { data } = await createServerSupabaseClient()
    .from("recipes")
    .select("id")
    .eq("household_id", household.id)
    .eq("normalized_name", normalizeName(seed.name))
    .eq("is_saved", true)
    .limit(1)
    .maybeSingle();
  return data?.id ?? null;
}
