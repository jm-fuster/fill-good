/**
 * Lo que la lista da por hecho que hay en casa de cada producto (puro, sin I/O).
 *
 * De aquí salen las dos preguntas que hace la lista: si falta algo (`getSuggestions`,
 * `getRestockCandidates`) y si ya lo tienes al ir a apuntarlo (`getStockLabels`). Las
 * dos cuentan solo con lo que aún puede estar: mientras los tomates de hace tres
 * semanas contaban, no se proponía comprarlos y al apuntarlos se avisaba de que ya
 * había. Lo fija `npm run check:motivos`.
 */
import { evidenceOf, probablyGone } from "@/features/inventory/catch-up";
import type { LocationType } from "@/lib/supabase/types";

/** Lo que hace falta de una fila de la despensa, con el nombre de su producto. */
type StockRow = {
  product_id: string;
  quantity: number;
  location: LocationType;
  expiry_date: string | null;
  reviewed_at: string | null;
  updated_at: string;
  product: { name: string } | null;
};

export type HomeStock = {
  /** Lo que queda, sin contar lo que ya no puede seguir en casa. */
  stock: number;
  /** No queda nada seguro, pero algo hay apuntado que lleva demasiado sin tocarse. */
  doubtful: boolean;
  /** Tiene algún lote caducado, con existencias. */
  expired: boolean;
};

/** Lo que se dice de un producto que nunca ha estado en la despensa. */
export const NEVER_AT_HOME: HomeStock = {
  stock: 0,
  doubtful: false,
  expired: false,
};

/** Si con esa fila se puede contar: hay existencias y aún pueden estar. */
export function stillThere(row: StockRow, nowMs: number): boolean {
  return (
    Number(row.quantity) > 0 &&
    !probablyGone(evidenceOf(row, row.product?.name ?? ""), nowMs)
  );
}

/**
 * Lo que hay de cada producto que está o ha estado en la despensa: el que no sale es que
 * nunca ha pasado por casa. Se suman TODAS sus filas aunque estén en unidades distintas;
 * es la misma simplificación en los dos sitios que lo comparan con el mínimo, y si uno
 * la dejara el mismo producto saldría en una pantalla y no en la otra.
 */
export function homeStock(
  rows: readonly StockRow[],
  todayISO: string,
  nowMs: number,
): Map<string, HomeStock> {
  const byProduct = new Map<string, HomeStock>();
  for (const row of rows) {
    const quantity = Number(row.quantity);
    const seen = byProduct.get(row.product_id) ?? NEVER_AT_HOME;
    const stock = seen.stock + (stillThere(row, nowMs) ? quantity : 0);
    byProduct.set(row.product_id, {
      stock,
      doubtful: stock <= 0 && (seen.doubtful || quantity > 0),
      // Un lote a cero ya está gastado o tirado: de ese no caduca nada.
      expired:
        seen.expired ||
        (quantity > 0 && row.expiry_date !== null && row.expiry_date < todayISO),
    });
  }
  return byProduct;
}
