import { aisleSort } from "@/features/categories/aisle-order";
import { guessAisle } from "@/features/categories/guess-aisle";
import type { StoreCategory } from "@/features/categories/queries";
import { normalizeName } from "@/lib/normalize";
import type { ListItem } from "./queries";

/** Orden de la categoría "Otros" / ítems sin categoría (van al final). */
export const NO_CATEGORY_SORT = 9_000;

/**
 * Un artículo con su pasillo, aunque nadie se lo haya puesto: si no lo tiene, va al
 * que dice su nombre (`guessAisle`), siempre que el hogar lo conserve.
 *
 * Se resuelve al pintar y no se guarda. Es una ayuda para recorrer la tienda, no un
 * dato del producto: en su ficha sigue «Sin categoría», y en cuanto alguien le pone
 * una, manda esa.
 */
export function withAisle<
  T extends { name: string; categoryName: string | null; categorySort: number },
>(item: T, aisles: StoreCategory[]): T {
  if (item.categorySort !== NO_CATEGORY_SORT) return item;
  const guess = guessAisle(item.name);
  if (guess === null) return item;
  const wanted = normalizeName(guess);
  const aisle = aisles.find((a) => normalizeName(a.name) === wanted);
  return aisle
    ? {
        ...item,
        categoryId: aisle.id,
        categoryName: aisle.name,
        categoryIcon: aisle.icon,
        categorySort: aisle.sortOrder,
      }
    : item;
}

export type ItemGroup = {
  name: string;
  icon: string | null;
  sort: number;
  items: ListItem[];
};

/**
 * Agrupa ítems por categoría (L10): grupos ordenados por pasillo (los sin
 * categoría al final en "Otros"); dentro del grupo se respeta el orden ya
 * recibido (position).
 *
 * @param chainOrder Orden de pasillos propio de la tienda elegida, si tiene uno
 *   (`aisleOrders[chain]`). Sin él manda el orden general del hogar. Existe
 *   porque `/lista` agrupada usaba SIEMPRE el general: podías guardar el orden de
 *   Lidl, verlo aplicado en el modo compra, y que la lista de casa te siguiera
 *   enseñando otro. Es el mismo `aisleSort` que usa el modo compra, así que las
 *   dos pantallas no pueden ordenar distinto con la misma tienda elegida.
 */
export function groupByCategory(
  items: ListItem[],
  chainOrder?: Record<string, number>,
): ItemGroup[] {
  const byCat = new Map<string, ItemGroup>();
  for (const it of items) {
    const name = it.categoryName ?? "Otros";
    let g = byCat.get(name);
    if (!g) {
      g = {
        name,
        icon: it.categoryIcon ?? null,
        sort: aisleSort(
          it.categorySort ?? NO_CATEGORY_SORT,
          it.categoryId ?? null,
          chainOrder,
        ),
        items: [],
      };
      byCat.set(name, g);
    }
    g.items.push(it);
  }
  return [...byCat.values()].sort(
    (a, b) => a.sort - b.sort || a.name.localeCompare(b.name, "es"),
  );
}
