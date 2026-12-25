import type { UnitType } from "@/lib/supabase/types";
import { formatPurchaseQuantity, listTotalLabel } from "@/lib/units";

/**
 * Cuánto se propone apuntar de algo que falta (M5), o null si no hay cantidad que
 * proponer: entonces se apunta como quien escribe solo el nombre.
 *
 * Para contables ("ud") son unidades de lista enteras: si hay pack, cuántos packs
 * cubren el déficit hasta el mínimo (en checkout cada pack aporta `pack_size`
 * unidades); si no, el déficit redondeado hacia arriba. A granel, el déficit con un
 * decimal. Sin déficit conocido, una compra estándar: 1 ud, 1 kg o 1 l. En gramos y
 * mililitros no la hay, y salía «1 g» de jamón cocido.
 */
export function suggestedQuantityFor(
  unit: UnitType,
  stock: number,
  min: number | null,
  packSize: number | null,
): number | null {
  const deficit = min !== null ? Math.max(0, min - stock) : 0;
  if (deficit <= 0) return unit === "g" || unit === "ml" ? null : 1;
  if (unit === "ud") {
    return Math.max(
      1,
      Math.ceil(packSize && packSize > 1 ? deficit / packSize : deficit),
    );
  }
  // Un déficit a granel minúsculo (mín 1,04 kg, stock 1,0) redondeaba a 0 y la
  // sugerencia se añadía «sin cantidad»: nunca menos de 0,1.
  return Math.max(0.1, Math.round(deficit * 10) / 10);
}

/**
 * Esa cantidad en palabras, o null si no la hay. Viene contada en packs, así que se
 * nombra como tal y se acompaña de a cuántas unidades equivale: «2 packs = 20 ud».
 */
export function suggestedQuantityLabel({
  suggestedQuantity,
  unit,
  packSize,
}: {
  suggestedQuantity: number | null;
  unit: UnitType;
  packSize: number | null;
}): string | null {
  if (suggestedQuantity === null) return null;
  const label = formatPurchaseQuantity(suggestedQuantity, unit, packSize);
  const total = listTotalLabel(suggestedQuantity, unit, null, packSize);
  return total ? `${label} ${total}` : label;
}
