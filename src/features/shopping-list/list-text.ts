import {
  formatPurchaseQuantity,
  isCountableOrUnset,
  listTotalLabel,
} from "@/lib/units";
import { groupByCategory } from "./grouping";
import type { ListItem } from "./queries";

/** Con lo que empieza el mensaje, y su asunto si se manda por correo. */
export const LIST_TITLE = "Lista de la compra";

/**
 * Cuánto comprar: «2 kg», «6 ud», «2 packs = 20 ud». Null si no hay nada que decir:
 * sin cantidad, o uno solo, que a mano tampoco se escribe.
 */
function amountOf(item: ListItem): string | null {
  const { quantity, unit, packSize } = item;
  if (quantity === null) return null;
  const total = listTotalLabel(quantity, unit, item.content ?? null, packSize);
  if (!total && quantity === 1 && isCountableOrUnset(unit)) return null;
  const amount = formatPurchaseQuantity(quantity, unit, packSize);
  return total ? `${amount} ${total}` : amount;
}

/**
 * La lista escrita, para mandársela a alguien. Se lee igual en cualquier app:
 * sin negritas, que fuera de WhatsApp serían asteriscos, y con guiones, que ahí
 * salen como viñetas.
 *
 * @param pending Lo que falta por coger, en su orden.
 * @param chainOrder Orden de pasillos de la tienda elegida, si tiene uno propio.
 */
export function listAsText(
  pending: ListItem[],
  {
    grouped,
    chainOrder,
  }: { grouped: boolean; chainOrder?: Record<string, number> },
): string {
  const lines = (items: ListItem[]) =>
    items.map((item) => {
      const amount = amountOf(item);
      return amount ? `- ${item.name}, ${amount}` : `- ${item.name}`;
    });
  const blocks = grouped
    ? groupByCategory(pending, chainOrder).map(({ icon, name, items }) => [
        icon ? `${icon} ${name}` : name,
        ...lines(items),
      ])
    : [lines(pending)];
  return [[LIST_TITLE], ...blocks].map((block) => block.join("\n")).join("\n\n");
}
