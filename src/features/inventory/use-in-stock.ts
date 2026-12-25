"use client";

import { useSyncExternalStore } from "react";

import { latestQuantity, subscribeQuantities } from "./quantity-store";
import type { InventoryEntry } from "./queries";

/**
 * Cuántas de estas filas tienen algo, al día con lo que se cambia en las tarjetas.
 *
 * La página no se vuelve a pedir tras el «+» y el «−», así que los props se quedan
 * con la cuenta de la carga. Va en un hook aparte para que lo use una pieza pequeña:
 * en el listado, cada toque repintaría todas las tarjetas.
 */
export function useInStock(entries: readonly InventoryEntry[]): number {
  return useSyncExternalStore(
    subscribeQuantities,
    () => entries.filter((e) => latestQuantity(e) > 0).length,
    () => entries.filter((e) => e.quantity > 0).length,
  );
}
