import type { UnitType } from "@/lib/supabase/types";
import type { ListItemRealtimeRow, SyncedItem } from "./list-sync";

/**
 * Copia de la lista en el propio móvil, para poder abrirla sin cobertura.
 *
 * El service worker ya guarda la página, pero guarda la de CUANDO SE VISITÓ:
 * abrirla sin red enseñaba la lista de esa hora, sin nada de lo marcado después.
 * Aquí se guarda lo que se ve, así que al volver a abrir se sigue por donde se
 * iba. Va la fila pelada: el pasillo, el envase o el precio los pone la página
 * guardada o el catálogo.
 */
export type ListCopy = {
  /** Hora del SERVIDOR de lo último que confirmó; dice si es más nueva que otra. */
  at: number;
  rows: SyncedItem[];
};

const VERSION = 1;
const UNITS: readonly unknown[] = ["ud", "g", "kg", "ml", "l"];

export function serializeCopy(items: SyncedItem[], at: number): string {
  return JSON.stringify({
    v: VERSION,
    at,
    rows: items.map(
      ({ id, productId, name, quantity, unit, isChecked, position, createdAt }) => ({
        id,
        productId,
        name,
        quantity,
        unit,
        isChecked,
        position,
        createdAt,
      }),
    ),
  });
}

const isNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

export function isRow(raw: unknown): raw is SyncedItem {
  if (typeof raw !== "object" || raw === null) return false;
  const r = raw as Record<keyof SyncedItem, unknown>;
  return (
    typeof r.id === "string" &&
    typeof r.name === "string" &&
    (r.productId === null || typeof r.productId === "string") &&
    (r.quantity === null || isNumber(r.quantity)) &&
    (r.unit === null || UNITS.includes(r.unit as UnitType)) &&
    typeof r.isChecked === "boolean" &&
    isNumber(r.position) &&
    typeof r.createdAt === "string"
  );
}

/**
 * null si no hay copia o no se entiende. Una sola fila rara la invalida entera:
 * una lista a la que le falta algo, y sin decirlo, es peor que la de la página.
 */
export function parseCopy(raw: string | null): ListCopy | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as {
      v?: unknown;
      at?: unknown;
      rows?: unknown;
    } | null;
    if (data?.v !== VERSION || !isNumber(data.at)) return null;
    if (!Array.isArray(data.rows) || !data.rows.every(isRow)) return null;
    return { at: data.at, rows: data.rows };
  } catch {
    return null;
  }
}

/** Una fila de la copia con la forma de la base, para pintarla sin la página. */
export function copiedRow(
  item: SyncedItem,
  listId: string,
): ListItemRealtimeRow {
  return {
    id: item.id,
    list_id: listId,
    product_id: item.productId,
    name: item.name,
    quantity: item.quantity,
    unit: item.unit,
    is_checked: item.isChecked,
    added_by: null,
    position: item.position,
    created_at: item.createdAt,
  };
}
