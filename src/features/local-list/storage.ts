import { isRow } from "@/features/shopping-list/list-copy";
import type { SyncedItem } from "@/features/shopping-list/list-sync";

/**
 * Dónde está la lista de quien no tiene cuenta: en este navegador y en ningún otro
 * sitio. De ahí salen sus tres reglas, que fija `npm run check:sin-cuenta`:
 *
 *  · se guarda con cada toque y no un rato después, porque la pestaña se puede
 *    cerrar entre medias y no hay servidor del que recuperarlo;
 *  · se lee antes de cada cambio, que puede haberla cambiado otra pestaña;
 *  · si algo de lo guardado no se entiende, se salva el resto. La copia de la lista
 *    de un hogar (`list-copy.ts`) se tira entera, pero ahí el original está en la
 *    base; esta ES el original.
 *
 * La clave no empieza por `lista:` a propósito: con ese prefijo la borraría el
 * cierre de sesión (`clearLocalAppData`), que se lleva lo del hogar, y esto no es de
 * ninguno.
 */
export const LOCAL_LIST_KEY = "sin-cuenta:lista";

export type RowStorage = {
  /** Lo guardado. Es el mismo array mientras no cambie. */
  read: () => SyncedItem[];
  write: (rows: SyncedItem[]) => void;
  /** Avisa de los cambios hechos en esta pestaña. */
  subscribe: (listener: () => void) => () => void;
  /** `false` si el navegador no deja guardar: la lista dura lo que la página. */
  canSave: () => boolean;
};

function parse(raw: string | null): SyncedItem[] {
  if (raw === null) return [];
  try {
    const { rows } = JSON.parse(raw) as { rows?: unknown };
    return Array.isArray(rows) ? rows.filter(isRow) : [];
  } catch {
    return [];
  }
}

/**
 * @param device Una función, porque con las cookies bloqueadas ya falla nombrar
 *   `localStorage`.
 */
export function createRowStorage(
  device: () => Pick<Storage, "getItem" | "setItem" | "removeItem">,
): RowStorage {
  const listeners = new Set<() => void>();
  let raw: string | null = null;
  let rows: SyncedItem[] = [];
  let saves = true;

  return {
    read: () => {
      // Lo que no se pudo guardar solo está aquí: lo del navegador es más viejo.
      if (!saves) return rows;
      try {
        const stored = device().getItem(LOCAL_LIST_KEY);
        if (stored !== raw) {
          raw = stored;
          rows = parse(stored);
        }
      } catch {
        saves = false;
      }
      return rows;
    },
    write: (next) => {
      rows = next;
      raw = next.length > 0 ? JSON.stringify({ rows: next }) : null;
      try {
        if (raw === null) device().removeItem(LOCAL_LIST_KEY);
        else device().setItem(LOCAL_LIST_KEY, raw);
        saves = true;
      } catch {
        saves = false;
      }
      for (const listener of [...listeners]) listener();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    canSave: () => saves,
  };
}

export const localRows = createRowStorage(() => localStorage);
