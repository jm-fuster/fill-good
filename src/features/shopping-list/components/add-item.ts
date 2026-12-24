"use client";

import { toast } from "sonner";

import { formatPurchaseQuantity } from "@/lib/units";
import type { UnitType } from "@/lib/supabase/types";
import {
  addListItemAction,
  addProductToListAction,
  type ActionState,
} from "../actions";

/** Alta que el usuario dispara desde el campo o una sugerencia. */
export type AddInput =
  | {
      kind: "free";
      name: string;
      quantity: number | null;
      unit: UnitType | null;
    }
  | {
      kind: "product";
      productId: string;
      name: string;
      quantity: number | null;
      unit: UnitType | null;
    };

/**
 * En qué ha quedado un alta: fila nueva, sumada a una que ya estaba (L3) o nada.
 * De las dos últimas ya ha avisado un toast.
 */
export type AddOutcome = "added" | "merged" | "failed";

/** Ejecuta el alta contra el servidor (texto libre o producto del catálogo). */
export function runAddAction(input: AddInput): Promise<ActionState> {
  if (input.kind === "free") {
    const fd = new FormData();
    fd.set("name", input.name);
    if (input.quantity != null) fd.set("quantity", String(input.quantity));
    if (input.unit) fd.set("unit", input.unit);
    return addListItemAction({}, fd);
  }
  return addProductToListAction(input.productId, input.quantity, input.unit);
}

/**
 * Toasts informativos comunes tras un alta (aviso de inventario y fusión L3).
 *
 * @param packSize Unidades por compra del producto: en la lista la cantidad
 *   cuenta packs, y «→ 2 ud» de algo que repone veinte es un número falso.
 */
export function showAddResultToast(
  result: ActionState,
  packSize: number | null,
) {
  if (!result.merged) {
    if (result.warning) toast.warning(result.warning);
    return;
  }
  const m = result.merged;
  const qtyText =
    m.quantity != null
      ? ` → ${formatPurchaseQuantity(m.quantity, m.unit, packSize)}`
      : "";
  const title = `${m.name} ya estaba en la lista${qtyText}`;
  // Las dos cosas en UN aviso: por separado se apilan, y el de «ya tienes en
  // casa», que es el que ahorra dinero, quedaba tapado por el otro.
  if (result.warning) toast.warning(title, { description: result.warning });
  else toast.info(title);
}
