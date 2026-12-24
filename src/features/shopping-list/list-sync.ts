import type { UnitType } from "@/lib/supabase/types";
import { withPending, type Outbox } from "./outbox";

/**
 * Reglas de la sincronización de la lista en el cliente, sin React.
 *
 * La lista es COLABORATIVA y se usa a la vez en dos móviles dentro de la tienda,
 * así que el estado local es la autoridad mientras la pantalla está montada y el
 * servidor manda CAMBIOS SUELTOS (una fila) en vez de instantáneas de la lista
 * entera. Una instantánea puede haberse leído antes de lo último que se ve aquí,
 * y aplicarla sin más es lo que hacía reaparecer lo que acababas de quitar o
 * retroceder el número del stepper.
 *
 * Aquí viven las reglas para que eso no pueda pasar:
 *  · `mergeDeltaInto` — aplicar el cambio de UNA fila.
 *  · `mergeSnapshot`  — aplicar una lista completa sin pisar nada más nuevo.
 *  · `createHealScheduler` — una sola relectura por ráfaga de cambios.
 *
 * Lo que se hace en esta pantalla y aún no se ha enviado es cosa de `outbox.ts`;
 * quien junta las dos cosas es `list-store.ts`.
 */

/** Fila de `shopping_list_items` tal como llega en un evento de Realtime. */
export type ListItemRealtimeRow = {
  id: string;
  list_id: string;
  product_id: string | null;
  name: string;
  /** `numeric` en Postgres: puede llegar como número o como cadena. */
  quantity: number | string | null;
  unit: UnitType | null;
  is_checked: boolean;
  added_by: string | null;
  position: number;
  created_at: string;
};

/** Un cambio suelto de la lista. En un borrado solo se conoce el id. */
export type ListDelta =
  | { type: "insert"; id: string; row: ListItemRealtimeRow }
  | { type: "update"; id: string; row: ListItemRealtimeRow }
  | { type: "delete"; id: string };

/**
 * Lo que cualquier vista de la lista necesita para colocar y actualizar una fila
 * por su cuenta, sin volver a preguntar al servidor. `position` y `createdAt`
 * están aquí porque sin ellos el cliente no sabe DÓNDE va una fila: al llegar un
 * alta ajena o un reorden habría que recargar la página solo para averiguar el
 * orden.
 */
export type SyncedItem = {
  id: string;
  /** null en un alta de texto libre, sin producto del catálogo detrás. */
  productId: string | null;
  name: string;
  quantity: number | null;
  unit: UnitType | null;
  isChecked: boolean;
  position: number;
  createdAt: string;
};

/** Retardo por defecto de una cura: agrupa una ráfaga de cambios en una sola. */
export const HEAL_DELAY_MS = 300;

/**
 * Retardo de la cura cuando se ha descartado un evento que podía ser el eco de
 * algo propio: hay que darle tiempo a asentarse, o la cura leería a medias.
 */
export const HEAL_SETTLE_MS = 1_200;

/**
 * Margen con el que se trata una lista que llega con la página (una Server
 * Action que revalida `/lista` la devuelve entera): ahí no se sabe cuándo se
 * pidió, así que lo que haya cambiado aquí en este rato se da por más nuevo.
 */
export const PAYLOAD_GRACE_MS = 5_000;

/** Cantidad de Postgres (`numeric` llega como cadena) a número o null. */
function quantityOf(value: number | string | null): number | null {
  return value === null ? null : Number(value);
}

/**
 * Ordena como lo hace `getListItems`: lo pendiente antes que lo que ya está en
 * el carro, luego por `position` (el orden de «Reordenar») y por antigüedad.
 *
 * @param checkedLast Con `false` no separa lo marcado (el modo compra lo agrupa
 *   por pasillo y ya ordena los cogidos dentro de cada bloque).
 */
export function sortSyncedItems<T extends SyncedItem>(
  items: T[],
  { checkedLast = true }: { checkedLast?: boolean } = {},
): T[] {
  return [...items].sort(
    (a, b) =>
      (checkedLast ? Number(a.isChecked) - Number(b.isChecked) : 0) ||
      a.position - b.position ||
      a.createdAt.localeCompare(b.createdAt),
  );
}

/**
 * Aplica a una fila local el cambio que llega por Realtime.
 *
 * El NOMBRE de un artículo vinculado al catálogo no se toca: el que se ve es el
 * del producto, y la columna `name` de la fila es solo el rótulo con el que se
 * apuntó (puede haber quedado desfasado si el producto se renombró desde el
 * inventario). Pisarlo aquí devolvería el nombre viejo a la pantalla. En el
 * texto libre, en cambio, la columna es lo único que hay.
 */
export function mergeDeltaInto<T extends SyncedItem>(
  local: T,
  row: ListItemRealtimeRow,
): T {
  return {
    ...local,
    name: row.product_id ? local.name : row.name,
    quantity: quantityOf(row.quantity),
    unit: row.unit,
    isChecked: row.is_checked,
    position: row.position,
    createdAt: row.created_at,
  };
}

/** Una fila quitada, aquí o en otro móvil. */
export type Tombstone = {
  /** Cuándo (ms, reloj de aquí). */
  at: number;
  /**
   * ¿Ha llegado ya el evento de su borrado? Hasta entonces, un alta con ese id
   * es el eco atrasado de cuando se creó; después, es que alguien la ha
   * recuperado con «Deshacer» y tiene que volver.
   */
  echoed: boolean;
};

/** Lo que ha pasado aquí y una lectura anterior no puede deshacer. */
export type SyncGuards = {
  tombstones: Map<string, Tombstone>;
  /** Id → cuándo llegó aquí lo último de otro móvil sobre esa fila (ms). */
  touched: Map<string, number>;
  /** Lo hecho aquí que el servidor aún no ha confirmado. */
  pending: Outbox;
};

/**
 * Funde una lista completa del servidor con lo que hay en pantalla. Manda la
 * lista, menos en lo que es más nuevo que ella:
 *  · lo quitado después de pedirla no vuelve (`tombstones`);
 *  · lo cambiado o añadido por otro móvil después de pedirla se queda como está
 *    (`touched`). Sin esto, una lectura pedida justo antes de que tu pareja
 *    marcara algo lo desmarcaba al llegar;
 *  · lo hecho aquí y sin confirmar se pinta encima (`pending`), y un alta que el
 *    servidor aún no conoce no se cae.
 *
 * @param askedAt Cuándo se pidió la lista (ms, reloj de aquí). Sin él no se
 *   sabe, y se tira por lo seguro: nada de lo quitado vuelve, y lo de otro móvil
 *   se respeta durante `PAYLOAD_GRACE_MS`.
 */
export function mergeSnapshot<T extends SyncedItem>(
  local: T[],
  snapshot: T[],
  guards: SyncGuards,
  options: { askedAt?: number; checkedLast?: boolean } = {},
): T[] {
  const { askedAt } = options;
  const since = askedAt ?? Date.now() - PAYLOAD_GRACE_MS;
  const removed = (id: string) => {
    const tombstone = guards.tombstones.get(id);
    return (
      guards.pending.get(id)?.removed === true ||
      (tombstone !== undefined &&
        (askedAt === undefined || tombstone.at >= askedAt))
    );
  };
  const newer = (id: string) => (guards.touched.get(id) ?? 0) >= since;

  const localById = new Map(local.map((item) => [item.id, item]));
  const merged: T[] = [];
  for (const row of snapshot) {
    if (removed(row.id)) continue;
    const mine = localById.get(row.id);
    const base =
      mine && newer(row.id)
        ? {
            ...row,
            isChecked: mine.isChecked,
            quantity: mine.quantity,
            position: mine.position,
          }
        : row;
    merged.push(withPending(base, guards.pending.get(row.id)));
  }

  const inSnapshot = new Set(snapshot.map((row) => row.id));
  for (const mine of local) {
    if (inSnapshot.has(mine.id) || removed(mine.id)) continue;
    if (newer(mine.id) || guards.pending.get(mine.id)?.create) merged.push(mine);
  }

  // Lo anterior a esta lectura ya no protege de nada; sin esta poda el mapa
  // crecería con cada cambio de la sesión.
  for (const [id, at] of guards.touched) {
    if (at < since) guards.touched.delete(id);
  }

  return sortSyncedItems(merged, options);
}

export type HealScheduler = {
  /** Pide una cura dentro de `delay` ms. Gana el plazo más corto pedido. */
  schedule: (delay?: number) => void;
  /** Cambia la lectura a ejecutar (en el hook, la del render más reciente). */
  setRun: (run: () => Promise<void>) => void;
  resume: () => void;
  dispose: () => void;
};

/**
 * Agrupador de "curas": una relectura de la lista que repara lo que los cambios
 * sueltos no pueden traer (la categoría y el precio de un alta ajena, o un
 * evento perdido mientras el móvil dormía).
 *
 * Se agrupa a propósito: quince altas de golpe son quince eventos y UNA sola
 * lectura. Gana siempre el plazo más corto pedido, y si se pide una cura
 * mientras hay otra en curso se repite al terminar — los datos que trajo pueden
 * ser anteriores al cambio que la pidió, y quedarse con ellos es justo el fallo
 * que esto viene a evitar.
 *
 * Vive aparte del hook para poder comprobarlo sin React (`npm run check:lista`).
 */
export function createHealScheduler(run?: () => Promise<void>): HealScheduler {
  let current = run ?? (async () => {});
  let timer: ReturnType<typeof setTimeout> | null = null;
  let dueAt = 0;
  let running = false;
  let again = false;
  let alive = true;

  const fire = async () => {
    timer = null;
    if (running) {
      again = true;
      return;
    }
    running = true;
    try {
      do {
        again = false;
        await current();
      } while (again && alive);
    } catch {
      // Una cura fallida no se reintenta sola: la siguiente (latido, volver a la
      // pestaña o el próximo cambio) vuelve a intentarlo.
    } finally {
      running = false;
      again = false;
    }
  };

  return {
    schedule: (delay = HEAL_DELAY_MS) => {
      if (!alive) return;
      const at = Date.now() + delay;
      // Ya hay una cura programada para antes o a la vez: esa vale.
      if (timer !== null && dueAt <= at) return;
      if (timer !== null) clearTimeout(timer);
      dueAt = at;
      timer = setTimeout(() => void fire(), delay);
    },
    setRun: (next) => {
      current = next;
    },
    resume: () => {
      alive = true;
    },
    dispose: () => {
      alive = false;
      if (timer !== null) clearTimeout(timer);
      timer = null;
    },
  };
}
