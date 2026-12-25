"use server";

import { revalidatePath } from "next/cache";

import { normalizeName } from "@/lib/normalize";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentHousehold } from "@/features/household/queries";
import {
  addRecipeToMenuAction,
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
import { dishMissingSchema, dishRefSchema } from "./schemas";
import { getSeedRecipeById } from "./seed";

export type DishActionState = {
  error?: string;
  ok?: boolean;
  /** Cuántas cosas se han apuntado en la lista. */
  added?: number;
  /** El plato ya estaba en el menú de hoy. */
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
 * Pone un plato en el menú de hoy. Uno del pack se guarda antes en el recetario:
 * el menú apunta a recetas del hogar, y cocinarlo es motivo de sobra para
 * tenerlo ahí. Si la otra persona lo guardó entretanto, vale el suyo.
 */
export async function planDishTodayAction(
  dish: DishRef,
): Promise<DishActionState> {
  const parsed = dishRefSchema.safeParse(dish);
  if (!parsed.success) return { error: "No encontramos ese plato." };
  const { kind, id } = parsed.data;

  let recipeId = id;
  let saved = false;
  if (kind === "seed") {
    const imported = await importSeedRecipeAction(id);
    // Sin id, lo normal es que la casa ya la tuviera.
    const copy = imported.id ?? (await findOwnCopy(id));
    if (!copy) {
      return { error: imported.error ?? "No se pudo guardar la receta." };
    }
    recipeId = copy;
    saved = imported.id !== undefined;
  }

  const planned = await addRecipeToMenuAction(recipeId);
  if (planned.error) return { error: planned.error };
  revalidatePath(PAGE);
  return { ok: true, already: planned.already, slot: planned.slot, saved };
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
