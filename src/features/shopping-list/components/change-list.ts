"use client";

import { toast } from "sonner";

import { formatPurchaseQuantity } from "@/lib/units";
import type { EditableList } from "../list-store";
import type { SyncedItem } from "../list-sync";
import type { CatalogProduct } from "../queries";
import { planAdd, type AddInput } from "../quick-add";

/**
 * Añadir a la lista y quitar de ella, con su aviso. Lo comparten `/lista`, el modo
 * compra y la lista sin cuenta. Nada de esto espera al servidor ni puede fallar: se
 * apunta en el móvil y ya se enviará (ver `list-store.ts`).
 */

/** La fila a la que se ha sumado un alta; null si ha sido una fila nueva. */
type MergedInto = Pick<SyncedItem, "name" | "quantity" | "unit"> | null;

function add<T extends SyncedItem>(
  list: EditableList<T>,
  catalog: CatalogProduct[],
  input: AddInput,
): { merged: MergedInto; product: CatalogProduct | undefined } {
  const plan = planAdd(input, catalog, list.items());
  const { productId } = plan.kind === "new" ? plan.line : plan.row;
  const product = catalog.find((p) => p.id === productId);

  if (plan.kind === "new") {
    list.create(plan.line);
    return { merged: null, product };
  }
  if (plan.kind === "keep") return { merged: plan.row, product };
  const { quantity, unit } = plan;
  list.change(plan.row.id, { quantity, unit });
  return { merged: { name: plan.row.name, quantity, unit }, product };
}

/**
 * Apunta una cosa. Avisa si ya estaba en la lista o, con `stock`, si la hay en
 * casa.
 *
 * @param stock Existencias por producto («2 ud y 500 g»). Solo se pasa al
 *   teclear: en una sugerencia ya se sabe lo que queda, y es por lo que se
 *   sugiere.
 * @returns `true` si es una fila nueva.
 */
export function addToList<T extends SyncedItem>(
  list: EditableList<T>,
  catalog: CatalogProduct[],
  input: AddInput,
  stock?: Record<string, string>,
): boolean {
  const { merged, product } = add(list, catalog, input);
  const atHome = product ? stock?.[product.id] : undefined;
  // Con el nombre: apuntando varias cosas seguidas, cuando se lee ya se está
  // escribiendo la siguiente.
  const warning = atHome
    ? `Ya tienes ${atHome} de ${product?.name} en el inventario`
    : null;

  if (!merged) {
    if (warning) toast.warning(warning);
    return true;
  }
  const { name, quantity, unit } = merged;
  // En la lista la cantidad cuenta packs, y «→ 2 ud» de algo que repone veinte
  // sería un número falso.
  const amount =
    quantity === null
      ? ""
      : ` → ${formatPurchaseQuantity(quantity, unit, product?.packSize ?? null)}`;
  const title = `${name} ya estaba en la lista${amount}`;
  // Las dos cosas en UN aviso: por separado se apilan, y el de «ya tienes en
  // casa», que es el que ahorra dinero, quedaba tapado por el otro.
  if (warning) toast.warning(title, { description: warning });
  else toast.info(title);
  return false;
}

/** Apunta todo lo marcado en el selector y lo cuenta en un solo aviso. */
export function addAllToList<T extends SyncedItem>(
  list: EditableList<T>,
  catalog: CatalogProduct[],
  inputs: AddInput[],
): void {
  const merged = inputs.filter((i) => add(list, catalog, i).merged).length;
  const added = inputs.length - merged;
  const parts: string[] = [];
  if (added > 0) {
    parts.push(
      added === 1
        ? "1 producto añadido a la lista"
        : `${added} productos añadidos a la lista`,
    );
  }
  if (merged > 0) {
    parts.push(
      added > 0
        ? `${merged} ya estaba${merged === 1 ? "" : "n"} (${merged === 1 ? "cantidad sumada" : "cantidades sumadas"})`
        : merged === 1
          ? "Ya estaba en la lista: cantidad sumada"
          : `${merged} ya estaban en la lista: cantidades sumadas`,
    );
  }
  toast.success(parts.join(" · "));
}

/**
 * Quita un artículo, con «Deshacer». Si ya no está (la papelera y el
 * deslizamiento a la vez, o lo ha quitado la otra persona) no hace nada.
 */
export function removeFromList<T extends SyncedItem>(
  list: EditableList<T>,
  id: string,
): void {
  const removed = list.remove(id);
  if (!removed) return;
  // Sin concordar con el producto: «Leche entera quitado» salía en masculino
  // para todo, y el género del nombre no lo sabe la app.
  toast(`Has quitado «${removed.name}»`, {
    duration: 5000,
    action: { label: "Deshacer", onClick: () => list.restore(removed) },
  });
}
