import { normalizeName } from "@/lib/normalize";
import type { UnitType } from "@/lib/supabase/types";
import { roundQuantity } from "@/lib/units";

/**
 * L3 — No duplicar: qué hacer con un alta que ya tiene un artículo igual en la
 * lista. Es UNA regla para todos los que añaden: el campo de `/lista` y el
 * selector (que deciden en el móvil, `planAdd`), y el inventario, los menús y
 * Alexa (que deciden en el servidor, `items.ts`). Si divergieran, «ya estaba en
 * la lista» dependería de desde dónde se añade.
 */

/** Una fila de la lista, con lo que hace falta para compararla. */
export type MergeRow = {
  id: string;
  productId: string | null;
  name: string;
  quantity: number | null;
  unit: UnitType | null;
};

export type MergePlan<R extends MergeRow> =
  /** El alta no trae cantidad: la fila se queda como está, solo se informa. */
  | { kind: "keep"; row: R }
  /** Hay que sumar: la fila pasa a esta cantidad y unidad. */
  | { kind: "sum"; row: R; quantity: number; unit: UnitType | null };

/** Unidades que se pueden sumar: la misma, o que falte alguna de las dos. */
export const unitsMatch = (a: UnitType | null, b: UnitType | null): boolean =>
  a === b || a === null || b === null;

/**
 * La fila que es el mismo artículo que un alta. Casar por producto es lo que
 * sigue funcionando tras un renombrado; el nombre solo salva al texto libre, que
 * no tiene producto al que agarrarse.
 */
export function findSame<R extends MergeRow>(
  rows: R[],
  match: { productId: string | null; normalized: string },
): R | undefined {
  return rows.find(
    (r) =>
      (match.productId !== null && r.productId === match.productId) ||
      normalizeName(r.name) === match.normalized,
  );
}

/**
 * @param rows Filas SIN MARCAR: lo que ya está en el carro no cuenta como
 *   duplicado, y volver a apuntarlo es querer otro.
 * @returns null cuando no hay nada que fusionar (no está, o en una unidad con la
 *   que no se puede sumar): va una fila nueva.
 */
export function planMerge<R extends MergeRow>(
  rows: R[],
  match: { productId: string | null; normalized: string },
  incoming: { quantity: number | null; unit: UnitType | null },
): MergePlan<R> | null {
  const row = findSame(rows, match);
  if (!row) return null;
  if (incoming.quantity === null) return { kind: "keep", row };
  if (!unitsMatch(row.unit, incoming.unit)) return null;
  return {
    kind: "sum",
    row,
    quantity: roundQuantity((row.quantity ?? 0) + incoming.quantity),
    unit: row.unit ?? incoming.unit,
  };
}
