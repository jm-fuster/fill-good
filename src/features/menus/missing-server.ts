import "server-only";

import { auth } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";

import { normalizeName } from "@/lib/normalize";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentHousehold } from "@/features/household/queries";
import { getInventory } from "@/features/inventory/queries";
import {
  getActiveList,
  getProductCatalog,
} from "@/features/shopping-list/queries";
import {
  computeMissingIngredients,
  pantryStock,
  type IngredientLine,
  type MissingCandidate,
} from "./missing";

/**
 * El lado con I/O de «qué falta para cocinar esto»: reúne despensa, catálogo y
 * lista activa, y se lo da al cálculo puro de `missing.ts`.
 *
 * Vive aquí, en un módulo aparte, porque lo piden CUATRO sitios que tienen que
 * contestar exactamente lo mismo: «añadir a la lista lo que falte» del menú, el
 * mismo botón para una sola receta, el repaso de ingredientes con el que arranca
 * el modo cocinado y «Qué puedes cocinar». Si cada uno reuniera los datos por su
 * cuenta, el modo cocinado podría decir «te falta comino» y la lista no
 * apuntarlo, o al revés — que es justo el desacuerdo que `check:menu` vigila
 * entre el menú y la lista, aquí extendido a las demás.
 *
 * Recibe los ingredientes y no una receta porque los platos del pack no son
 * recetas del hogar hasta que alguien las elige.
 */
export async function computeMissingFor(
  householdId: string,
  listId: string,
  ingredients: IngredientLine[],
): Promise<MissingCandidate[]> {
  if (ingredients.length === 0) return [];
  const supabase = createServerSupabaseClient();

  const [inventory, catalog, { data: listItems }] = await Promise.all([
    getInventory(),
    getProductCatalog(),
    // Lo que ya está en la lista activa (por producto y por nombre).
    supabase
      .from("shopping_list_items")
      .select("name, product_id")
      .eq("household_id", householdId)
      .eq("list_id", listId),
  ]);

  const listProductIds = new Set<string>();
  const listNames = new Set<string>();
  for (const it of listItems ?? []) {
    if (it.product_id) listProductIds.add(it.product_id);
    listNames.add(normalizeName(it.name));
  }

  return computeMissingIngredients({
    ingredients,
    catalog: catalog.map((c) => ({
      id: c.id,
      name: c.name,
      normalizedName: c.normalizedName,
      defaultUnit: c.defaultUnit,
    })),
    ...pantryStock(inventory),
    listProductIds,
    listNames,
  });
}

/** Lo mismo para recetas del hogar. No distingue guardada de efímera: se cocina igual. */
export async function computeMissingForRecipes(
  householdId: string,
  listId: string,
  recipeIds: string[],
): Promise<MissingCandidate[]> {
  if (recipeIds.length === 0) return [];
  const supabase = createServerSupabaseClient();

  const { data: ingredients } = await supabase
    .from("recipe_ingredients")
    .select("name, quantity, unit, product_id")
    .eq("household_id", householdId)
    .in("recipe_id", recipeIds);

  return computeMissingFor(
    householdId,
    listId,
    (ingredients ?? []).map((i) => ({
      name: i.name,
      productId: i.product_id,
      unit: i.unit,
    })),
  );
}

/**
 * Inserta en la lista activa los faltantes que el usuario dejó marcados. Los que
 * casaron con el catálogo entran vinculados (`product_id`), para que «Finalizar
 * compra» los mande a su ubicación por defecto; los sin match, como texto libre.
 *
 * Recibe los candidatos YA recalculados en servidor: quien la llama es el único
 * que sabe de qué se estaba hablando (un menú, una receta o un plato del pack),
 * y así la regla de no fiarse de lo que manda el cliente se cumple una sola vez y
 * en todos los caminos.
 */
export async function insertMissingToList(
  candidates: MissingCandidate[],
  includedKeys: string[],
): Promise<{ error?: string; ok?: boolean; added?: number }> {
  const household = await getCurrentHousehold();
  if (!household) return { error: "No perteneces a ningún hogar." };
  const { userId } = await auth();
  const supabase = createServerSupabaseClient();

  const list = await getActiveList();
  if (!list) return { error: "No hay lista activa." };

  const included = new Set(includedKeys);
  const toInsert = candidates.filter((c) => included.has(c.key));
  if (toInsert.length === 0) return { ok: true, added: 0 };

  const { data: last } = await supabase
    .from("shopping_list_items")
    .select("position")
    .eq("household_id", household.id)
    .eq("list_id", list.id)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();
  let position = (last?.position ?? 0) + 1;

  const rows = toInsert.map((c) => ({
    list_id: list.id,
    household_id: household.id,
    product_id: c.match?.productId ?? null,
    name: c.match?.productName ?? c.ingredientName,
    unit: c.match?.defaultUnit ?? c.unit ?? null,
    added_by: userId,
    position: position++,
  }));

  const { error } = await supabase.from("shopping_list_items").insert(rows);
  if (error) return { error: "No se pudieron añadir los ingredientes." };

  revalidatePath("/lista");
  return { ok: true, added: rows.length };
}
