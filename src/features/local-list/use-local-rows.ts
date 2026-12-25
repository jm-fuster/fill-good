import { useSyncExternalStore } from "react";

import type { SyncedItem } from "@/features/shopping-list/list-sync";
import { localRows } from "./storage";

function subscribe(listener: () => void) {
  const stop = localRows.subscribe(listener);
  // Los cambios de otra pestaña.
  window.addEventListener("storage", listener);
  return () => {
    stop();
    window.removeEventListener("storage", listener);
  };
}

/**
 * La lista guardada sin cuenta. `null` hasta que se puede mirar: la página llega
 * hecha del servidor, que no sabe si hay algo, y pintar «vacía» antes de saberlo es
 * dar un susto a quien la tiene llena.
 */
export const useLocalRows = (): SyncedItem[] | null =>
  useSyncExternalStore(subscribe, localRows.read, () => null);

/** ¿Deja guardar el navegador? */
export const useCanSaveLocally = (): boolean =>
  useSyncExternalStore(subscribe, localRows.canSave, () => true);
