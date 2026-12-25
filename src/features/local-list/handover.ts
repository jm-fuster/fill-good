import type { SyncedItem } from "@/features/shopping-list/list-sync";
import { createRow, type Outbox } from "@/features/shopping-list/outbox";
import type { CatalogProduct } from "@/features/shopping-list/queries";
import { findInCatalog, type AddInput } from "@/features/shopping-list/quick-add";

/**
 * La lista sin cuenta, cuando su dueño ya tiene una casa. Lo fija
 * `npm run check:sin-cuenta`.
 *
 * El `productId` de una línea es de aquí (`catalog.ts`) y no significa nada en la
 * base: el producto de la casa se busca por el nombre.
 */

/**
 * A la lista de una casa recién creada, que está vacía: entera y tal como está, con
 * lo del carro en el carro.
 */
export const moveTo = (box: Outbox, rows: SyncedItem[], now: number): Outbox =>
  rows.reduce(
    (next, row) => createRow(next, { ...row, productId: null }, now),
    box,
  );

/**
 * A una lista que ya tiene lo suyo: lo que falta por comprar, como si se escribiera
 * en ella. Así «Leche» se suma a la que hubiera y no sale dos veces.
 */
export const asAdditions = (
  rows: SyncedItem[],
  catalog: CatalogProduct[],
): AddInput[] =>
  rows
    .filter((row) => !row.isChecked)
    .map(({ name, quantity, unit }) => ({
      kind: "free",
      name: findInCatalog(name, catalog)?.name ?? name,
      quantity,
      unit,
    }));
