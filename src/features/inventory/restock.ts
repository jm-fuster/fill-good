/**
 * Pasar una cantidad a la unidad con la que se cuenta en casa, y cómo se suma una compra
 * a lo que había (puro, sin I/O).
 *
 * Las tres puertas por las que entra una compra —el ticket, finalizar la lista y el alta
 * a mano— pasan por aquí para que lo mismo entre igual por las tres. Y el factor es el
 * del descuento al cocinar (`menus/cooked.ts`): con dos distintos, lo que entra no
 * cuadraría nunca con lo que sale.
 *
 * La fila conserva SU unidad: quien cuenta los tomates por piezas no quiere verlos en
 * kilos porque los venda así la tienda. Con lo que suele pesar uno
 * (`typical-content.ts`), 1,2 kg entran como 8. Hasta dic-2026 eso pedía tener el peso
 * escrito en la ficha: sin él, la compra se quedaba fuera con un «ajústalo a mano».
 *
 * De la tabla de pesos aquí solo se importa el TIPO: esto lo usa también la revisión del
 * ticket, que corre en el navegador.
 *
 * Lo fija `npm run check:cocinado`.
 */
import { nameList } from "@/lib/name-list";
import type { UnitType } from "@/lib/supabase/types";
import {
  convertQuantity,
  formatQuantity,
  roundQuantity,
  UNIT_LABELS,
  unitFamily,
} from "@/lib/units";
import type { KitchenContent } from "./typical-content";

export type Amount = { quantity: number; unit: UnitType };

/**
 * Lo que se mide con cuchara o en vaso: 15 ml de harina o de miel son entre 10 y 20 g.
 * Para saber cuánto queda en el paquete basta con tomarlos por iguales.
 */
const SAME_AMOUNT: Partial<Record<UnitType, UnitType>> = {
  g: "ml",
  ml: "g",
  kg: "l",
  l: "kg",
};

/** Una cantidad en otra unidad, y si es una aproximación. Null si no se sabe. */
export function inUnit(
  { quantity, unit }: Amount,
  to: UnitType,
  content: KitchenContent | null,
): { quantity: number; approx: boolean } | null {
  const direct = convertQuantity(quantity, unit, to, content);
  if (direct !== null) {
    const isSameKind = unitFamily(unit) === unitFamily(to);
    return { quantity: direct, approx: !isSameKind && (content?.estimate ?? false) };
  }
  const twin = SAME_AMOUNT[unit];
  const near = twin ? convertQuantity(quantity, twin, to, content) : null;
  return near === null ? null : { quantity: near, approx: true };
}

/**
 * Cuánto entra de una compra en la unidad de casa. Si se cuenta por unidades y el peso es
 * el habitual, enteras y una por lo menos: nadie ha comprado 4,13 cebollas.
 */
export function entering(
  bought: Amount,
  unit: UnitType,
  content: KitchenContent | null,
): { quantity: number; approx: boolean } | null {
  const amount = inUnit(bought, unit, content);
  if (amount === null) return null;
  const quantity =
    unit === "ud" && amount.approx
      ? Math.max(1, Math.round(amount.quantity))
      : roundQuantity(amount.quantity);
  return { ...amount, quantity };
}

/**
 * Cómo queda una fila con una compra encima, o null si las unidades no se pueden juntar
 * (6 ud y 1 kg no son 7 de nada). A cero no hay nada que juntar: si no se puede
 * convertir, la fila se queda con la unidad de lo comprado.
 *
 * `entered` es lo que ha entrado, en la unidad en que queda: es lo que va al historial.
 */
export function addPurchase(
  row: Amount,
  bought: Amount,
  content: KitchenContent | null,
): (Amount & { entered: number }) | null {
  const added = entering(bought, row.unit, content);
  if (added) {
    return {
      quantity: roundQuantity(row.quantity + added.quantity),
      unit: row.unit,
      entered: added.quantity,
    };
  }
  return row.quantity > 0 ? null : { ...bought, entered: bought.quantity };
}

/**
 * Lo que se dice al dar por acabado lo que había (`usedUpBy`): es una suposición, y quien
 * aún tenía dos tomates tiene que saber dónde se han ido.
 */
export const USED_UP = "Damos por gastado lo que quedaba de antes";

/** Lo mismo con sus nombres, si son varias compras a la vez. */
export function usedUpNote(names: readonly string[]): string | undefined {
  return names.length > 0 ? `${USED_UP}: ${nameList(names)}.` : undefined;
}

/** Lo que se dice cuando una compra no se puede sumar. Nunca se queda fuera callando. */
export function notAddedMessage(
  name: string,
  bought: Amount,
  unit: UnitType,
): string {
  return `«${name}»: has comprado ${formatQuantity(bought.quantity, bought.unit)} y en casa lo cuentas en ${UNIT_LABELS[unit]}, así que no lo hemos sumado. Cámbialo a mano en el inventario.`;
}
