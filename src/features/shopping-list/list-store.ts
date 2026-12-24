import { copiedRow, parseCopy, serializeCopy } from "./list-copy";
import {
  createHealScheduler,
  HEAL_SETTLE_MS,
  mergeDeltaInto,
  mergeSnapshot,
  sortSyncedItems,
  type ListDelta,
  type ListItemRealtimeRow,
  type SyncedItem,
  type SyncGuards,
  type Tombstone,
} from "./list-sync";
import {
  changeRow,
  createRow,
  forgetRow,
  pendingRow,
  QUANTITY_DELAY_MS,
  removeRow,
  withPending,
  type ListView,
  type RowFields,
} from "./outbox";
import type { NewLine } from "./quick-add";
import type { DeviceStorage, ListSync, SyncNews } from "./sync-engine";

/**
 * La lista que se ve en una pantalla: lo que dice el servidor, con lo que se
 * acaba de hacer aquí por encima.
 *
 * Todo lo que toca la lista pasa por este archivo, venga del dedo, de otro móvil
 * (Realtime), de una relectura o de la página. Es la única forma de que las
 * reglas valgan siempre: cada una de esas vías puede traer algo más viejo que lo
 * que ya se ve.
 *
 * Lo que hace el usuario se pinta al instante y NO se deshace si falla la red:
 * se queda apuntado (`outbox.ts`) y ya se enviará. Solo vuelve atrás lo que el
 * servidor contesta que no puede ser.
 *
 * Sin React (`use-synced-list.ts` lo ata a la pantalla), para poder comprobarlo
 * con `npm run check:lista`.
 */
export type ListStore<T extends SyncedItem> = {
  items: () => T[];
  /** Lo que vino con la página: React lo exige idéntico al hidratar. */
  serverItems: () => T[];
  subscribe: (listener: () => void) => () => void;
  /** Al montar la pantalla. Devuelve cómo cerrarla. */
  open: () => () => void;
  setToItem: (toItem: (row: ListItemRealtimeRow) => T) => void;

  /** Marca, desmarca o cambia la cantidad y la unidad de una fila. */
  change: (id: string, fields: RowFields) => void;
  /**
   * Cantidad desde el stepper: se calcula sobre la que hay AHORA y no sobre la
   * del último render, que con dos toques seguidos aún es la de antes.
   */
  step: (id: string, next: (item: T) => number | null) => void;
  /** Un artículo nuevo, al final de la lista. */
  create: (line: NewLine) => void;
  /** Quita una fila y la devuelve, para poder deshacerlo. */
  remove: (id: string) => T | undefined;
  /** «Deshacer»: vuelve tal como estaba, en su sitio. */
  restore: (item: T) => void;
  /** Coloca estas filas en este orden, desde arriba. */
  reorder: (ids: string[]) => void;
  /** Filas que ya no están en el servidor (han pasado al inventario). */
  discard: (ids: string[]) => void;
  /** Envía ya lo que quede. `true` solo si el servidor lo tiene todo. */
  flush: () => Promise<boolean>;

  onDelta: (delta: ListDelta) => void;
  /** Una página nueva: la trae cada Server Action que revalida la ruta. */
  receive: (payload: T[], loadedAt: number) => void;
  /** Pide una relectura (se agrupan; ver `createHealScheduler`). */
  heal: (delay?: number) => void;
};

/**
 * Cuánto puede tardar el eco por Realtime de algo propio que el servidor ya ha
 * confirmado. En ese rato, un evento de la misma fila que diga otra cosa es casi
 * siempre el eco de un toque anterior: se comprueba releyendo, no se aplica.
 */
const ECHO_MS = 1_000;

/** Varios cambios seguidos se guardan en la copia del móvil de una vez. */
const COPY_DELAY_MS = 300;

/**
 * El id de una fila nueva lo pone el móvil y es ya el definitivo: por eso repetir
 * un envío no la duplica. `randomUUID` solo existe con https, y la app también se
 * prueba desde el móvil contra el ordenador, por http.
 */
function newRowId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0"));
  return [[0, 4], [4, 6], [6, 8], [8, 10], [10, 16]]
    .map(([from, to]) => hex.slice(from, to).join(""))
    .join("-");
}

export function createListStore<T extends SyncedItem>({
  listId,
  view,
  sync,
  copies,
  payload,
  loadedAt,
  toItem,
  checkedLast = true,
}: {
  listId: string;
  view: ListView;
  sync: ListSync;
  copies: DeviceStorage;
  /** Los artículos que trae la página y la hora del servidor a la que se leyeron. */
  payload: T[];
  loadedAt: number;
  /**
   * Pinta una fila de la que solo se conocen sus columnas (llega de otro móvil o
   * de la copia): lo que cuelga del producto —pasillo, envase, precio— lo pone
   * con lo que tenga a mano y lo completa la siguiente relectura.
   */
  toItem: (row: ListItemRealtimeRow) => T;
  /** Ver `sortSyncedItems`. El modo compra ordena los cogidos por su cuenta. */
  checkedLast?: boolean;
}): ListStore<T> {
  const listeners = new Set<() => void>();
  const tombstones = new Map<string, Tombstone>();
  const touched = new Map<string, number>();
  /** Id → cuándo confirmó el servidor lo último que se hizo aquí (ms). */
  const settled = new Map<string, number>();
  /** Altas de aquí a las que les falta lo que no está en el catálogo (precio…). */
  const incomplete = new Set<string>();
  let currentToItem = toItem;
  let lastPayload = payload;
  let open = false;
  let copyTimer: ReturnType<typeof setTimeout> | null = null;

  const sorted = (rows: T[]) => sortSyncedItems(rows, { checkedLast });
  const guards = (): SyncGuards => ({
    tombstones,
    touched,
    pending: sync.pending(listId),
  });

  // ── De qué se parte ───────────────────────────────────────────────────────
  // La copia del móvil gana a la página si es más nueva. Pasa sin cobertura (el
  // service worker sirve la página de cuando se visitó) y también con ella: el
  // router de Next guarda la página medio minuto, así que volver a entrar en ese
  // rato enseñaba sin marcar lo que se acababa de marcar.
  const copy = parseCopy(copies.read(listId));
  let syncedAt = loadedAt;
  let items = payload;
  if (copy && copy.at >= loadedAt) {
    syncedAt = copy.at;
    const known = new Map(payload.map((item) => [item.id, item]));
    items = copy.rows.map((row) => {
      const item = known.get(row.id);
      return item ? { ...item, ...row } : toItem(copiedRow(row, listId));
    });
  }
  const pending = sync.pending(listId);
  if (pending.size > 0) {
    const rows = items
      .filter((item) => !pending.get(item.id)?.removed)
      .map((item) => withPending(item, pending.get(item.id)));
    const present = new Set(rows.map((item) => item.id));
    for (const change of pending.values()) {
      if (change.removed) {
        tombstones.set(change.id, { at: Date.now(), echoed: false });
      }
      const row = present.has(change.id) ? null : pendingRow(change, listId);
      if (row) rows.push(toItem(row));
    }
    items = sorted(rows);
  }

  const saveCopy = () => {
    if (copyTimer !== null) clearTimeout(copyTimer);
    copyTimer = null;
    copies.write(listId, serializeCopy(items, syncedAt));
  };

  const saveCopySoon = () => {
    if (open && copyTimer === null) {
      copyTimer = setTimeout(saveCopy, COPY_DELAY_MS);
    }
  };

  const write = (next: T[]) => {
    items = next;
    for (const listener of [...listeners]) listener();
    saveCopySoon();
  };

  const find = (id: string) => items.find((item) => item.id === id);
  const without = (ids: Set<string>) =>
    items.filter((item) => !ids.has(item.id));

  // ── Lo que llega ──────────────────────────────────────────────────────────

  const applySnapshot = (snapshot: T[], at: number, askedAt?: number) => {
    syncedAt = Math.max(syncedAt, at);
    write(mergeSnapshot(items, snapshot, guards(), { askedAt, checkedLast }));
  };

  const scheduler = createHealScheduler(async () => {
    const snapshot = await sync.read(listId, view, () => open);
    if (!snapshot || !open) return;
    applySnapshot(snapshot.items as T[], snapshot.at, snapshot.askedAt);
  });

  const onDelta = (delta: ListDelta) => {
    const now = Date.now();
    const mine = find(delta.id);
    const change = sync.pending(listId).get(delta.id);
    const echo = now - (settled.get(delta.id) ?? 0) < ECHO_MS;

    if (delta.type === "delete") {
      // El borrado que aquí se acaba de deshacer: la fila vuelve a existir, o va
      // a volver en cuanto salga.
      if (mine && (change?.create || echo)) {
        scheduler.schedule(HEAL_SETTLE_MS);
        return;
      }
      tombstones.set(delta.id, { at: now, echoed: true });
      touched.delete(delta.id);
      if (change) sync.update(listId, (box) => forgetRow(box, delta.id));
      if (mine) write(without(new Set([delta.id])));
      return;
    }

    const tombstone = tombstones.get(delta.id);
    if (tombstone) {
      const restored =
        delta.type === "insert" && tombstone.echoed && !change?.removed;
      if (!restored) return;
      tombstones.delete(delta.id);
    }
    if (mine && echo && !sameRow(mine, delta.row)) {
      scheduler.schedule(HEAL_SETTLE_MS);
      return;
    }

    touched.set(delta.id, now);
    // Falta lo que cuelga del producto (y en un cambio de una fila que aquí no
    // está, se perdió su alta): lo trae la relectura.
    if (!mine) scheduler.schedule();
    const next = withPending(
      mine ? mergeDeltaInto(mine, delta.row) : currentToItem(delta.row),
      change,
    );
    write(
      sorted(
        mine
          ? items.map((item) => (item.id === delta.id ? next : item))
          : [...items, next],
      ),
    );
  };

  const onNews = (news: SyncNews) => {
    if (news.listId !== listId) return;
    const now = Date.now();
    syncedAt = Math.max(syncedAt, news.at);
    for (const id of news.confirmed) settled.set(id, now);

    const out = new Set([
      ...news.merged.map((m) => m.id),
      ...news.gone.map((change) => change.id),
    ]);
    if (out.size > 0) write(without(out));
    // Lo sumado a otra fila hay que ir a verlo, y lo que no se ha podido guardar
    // tiene que volver a como está de verdad.
    if (out.size > 0 || news.lost.length > 0) scheduler.schedule(0);
    // Un alta ya guardada: la relectura le pone el precio y el contenido.
    const added = news.confirmed.filter((id) => incomplete.delete(id));
    if (added.length > 0) scheduler.schedule();
    // Ya, sin esperar: lo confirmado acaba de salir de lo pendiente, así que
    // desde ahora solo lo recuerda la copia.
    saveCopy();
  };

  const put = (item: T) => {
    tombstones.delete(item.id);
    write(sorted([...items.filter((i) => i.id !== item.id), item]));
    sync.update(listId, (box, now) => createRow(box, item, now));
  };

  return {
    items: () => items,
    serverItems: () => payload,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    open: () => {
      open = true;
      scheduler.resume();
      const stopNews = sync.onNews(onNews);
      // Una relectura al entrar: ni la página ni la copia saben lo que ha
      // cambiado en otro móvil mientras esta pantalla no existía.
      scheduler.schedule(0);
      saveCopySoon();
      return () => {
        // Solo si falta algo por guardar: si se ha salido porque se ha cerrado la
        // sesión, lo del móvil ya está borrado y no hay que volver a escribirlo.
        if (copyTimer !== null) saveCopy();
        open = false;
        scheduler.dispose();
        stopNews();
      };
    },
    setToItem: (next) => {
      currentToItem = next;
    },

    change: (id, fields) => {
      const item = find(id);
      if (!item) return;
      write(
        sorted(items.map((i) => (i.id === id ? withPending(i, fields) : i))),
      );
      sync.update(listId, (box, now) => changeRow(box, item, fields, now));
    },
    step: (id, next) => {
      const item = find(id);
      if (!item) return;
      const quantity = next(item);
      if (quantity === item.quantity) return;
      write(items.map((i) => (i.id === id ? { ...i, quantity } : i)));
      sync.update(listId, (box, now) =>
        changeRow(box, item, { quantity }, now, QUANTITY_DELAY_MS),
      );
    },
    create: (line) => {
      const row = currentToItem({
        id: newRowId(),
        list_id: listId,
        product_id: line.productId,
        name: line.name,
        quantity: line.quantity,
        unit: line.unit,
        is_checked: false,
        added_by: null,
        position: items.reduce((max, i) => Math.max(max, i.position), 0) + 1,
        created_at: new Date().toISOString(),
      });
      incomplete.add(row.id);
      put(row);
    },
    restore: put,
    remove: (id) => {
      const item = find(id);
      if (!item) return undefined;
      tombstones.set(id, { at: Date.now(), echoed: false });
      write(without(new Set([id])));
      sync.update(listId, (box, now) => removeRow(box, item, now));
      return item;
    },
    reorder: (ids) => {
      const place = new Map(ids.map((id, index) => [id, index]));
      const moved = items.filter(
        (item) => (place.get(item.id) ?? item.position) !== item.position,
      );
      if (moved.length === 0) return;
      write(
        sorted(
          items.map((item) => ({
            ...item,
            position: place.get(item.id) ?? item.position,
          })),
        ),
      );
      sync.update(listId, (box, now) =>
        moved.reduce(
          (next, item) =>
            changeRow(next, item, { position: place.get(item.id) }, now),
          box,
        ),
      );
    },
    discard: (ids) => {
      const now = Date.now();
      for (const id of ids) tombstones.set(id, { at: now, echoed: true });
      write(without(new Set(ids)));
      sync.update(listId, (box) => ids.reduce(forgetRow, box));
      saveCopy();
    },
    flush: () => sync.flush(listId),

    onDelta,
    receive: (next, at) => {
      if (next === lastPayload) return;
      lastPayload = next;
      // Leída antes de lo último que confirmó el servidor: aplicarla lo
      // desharía un momento. Se pide otra.
      if (at < syncedAt) scheduler.schedule(0);
      else applySnapshot(next, at);
    },
    heal: scheduler.schedule,
  };
}

/** ¿Dice el evento lo mismo que ya se ve? */
function sameRow(item: SyncedItem, row: ListItemRealtimeRow): boolean {
  const quantity = row.quantity === null ? null : Number(row.quantity);
  return (
    item.isChecked === row.is_checked &&
    item.quantity === quantity &&
    item.unit === row.unit &&
    item.position === row.position
  );
}
