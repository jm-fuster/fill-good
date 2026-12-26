import type { UnitType } from "@/lib/supabase/types";
import type { ListItemRealtimeRow, SyncedItem } from "./list-sync";

/**
 * Lo que se ha hecho en la lista y el servidor todavía no ha confirmado.
 *
 * Dentro del súper la cobertura va y viene, y hasta dic-2026 cada toque era una
 * petición suelta: si fallaba, la casilla recién marcada se desmarcaba con un
 * aviso de error. Ahora cada toque se apunta AQUÍ, en el propio móvil, y de
 * enviarlo se encarga `sync-engine.ts`, con reintentos y aunque se cierre la app
 * entre medias.
 *
 * Hay una entrada por fila y dice CÓMO TIENE QUE QUEDAR, no qué se pulsó. De ahí
 * salen las dos cosas que lo hacen fiable:
 *  · diez toques al «+» son un envío, el del último número;
 *  · repetir un envío cuya respuesta se perdió no cambia nada, porque dice
 *    «cantidad 3» y no «suma 1». Sin cobertura no hay forma de saber si llegó,
 *    así que repetir tiene que ser siempre seguro.
 *
 * Sin React ni zod a propósito: es lo que comprueba `npm run check:lista`.
 */

/** Lo que se cambia de una fila con un toque. */
export type RowFields = {
  checked?: boolean;
  /** null = «sin cantidad» (a granel); ausente = no se ha tocado. */
  quantity?: number | null;
  unit?: UnitType | null;
  position?: number;
};

const FIELDS = ["checked", "quantity", "unit", "position"] as const;

/** Solo los campos tocados, sin lo que es de la entrada. */
function fieldsOf(change: RowFields): RowFields {
  return Object.fromEntries(
    FIELDS.filter((f) => change[f] !== undefined).map((f) => [f, change[f]]),
  );
}

export type PendingChange = RowFields & {
  id: string;
  /**
   * Cambia con cada toque: una respuesta solo salda el envío que la pidió. Si
   * desmarcas mientras viaja el «marcado», su confirmación no puede dar por
   * enviado también lo segundo.
   */
  rev: number;
  /** Con el que se crea la fila y con el que se la nombra en un aviso. */
  name: string;
  /** La fila ha nacido en este móvil y el servidor todavía no la conoce. */
  create?: { productId: string | null };
  removed?: true;
  /** Desde cuándo se puede enviar (ms). Solo espera la cantidad. */
  due: number;
  /**
   * Ya ha salido alguna petición con esta fila, así que el servidor puede
   * tenerla aunque la respuesta no llegara. Es lo que distingue quitar algo que
   * nunca salió del móvil (se olvida y ya) de quitar algo que quizá ya está allí.
   */
  sent?: true;
  /** Veces que el servidor lo ha recibido y no ha podido guardarlo. */
  tries?: number;
};

export type Outbox = ReadonlyMap<string, PendingChange>;

/** Espera antes de enviar una cantidad: varios toques seguidos son UN envío. */
export const QUANTITY_DELAY_MS = 600;

/**
 * Cambios por petición. Van con `keepalive`, para que el último toque llegue
 * aunque se cierre la app justo después, y ahí el navegador limita el cuerpo a
 * 64 KB; con el nombre más largo permitido, cincuenta caben de sobra.
 */
export const MAX_CHANGES = 50;

/** Lo más largo que puede ser un nombre. */
export const MAX_NAME = 120;

/** Tope de una cantidad. Lo comprueban el editor y `POST /api/lista`. */
export const MAX_QUANTITY = 1_000_000;

/**
 * Veces que se insiste con un cambio que el servidor recibe y no consigue
 * guardar. No cuenta la falta de red, que se reintenta sin límite.
 */
export const MAX_TRIES = 5;

/** Espera entre reintentos (ms); la última se repite. */
export const RETRY_MS = [3_000, 6_000, 12_000, 15_000];

/** Un `due` más lejano que esto no es una espera: es que ha saltado el reloj. */
const MAX_WAIT_MS = 60_000;

export const retryDelay = (failures: number, delays = RETRY_MS): number =>
  delays[Math.min(Math.max(failures, 1), delays.length) - 1];

/** Lo mínimo de una fila para poder apuntar algo sobre ella. */
type RowRef = { id: string; name: string };

const nextRev = (previous: PendingChange | undefined, now: number) =>
  Math.max(now, (previous?.rev ?? 0) + 1);

function put(box: Outbox, change: PendingChange): Outbox {
  return new Map(box).set(change.id, change);
}

function drop(box: Outbox, id: string): Outbox {
  if (!box.has(id)) return box;
  const next = new Map(box);
  next.delete(id);
  return next;
}

/** Apunta cómo tienen que quedar unos campos de una fila. */
export function changeRow(
  box: Outbox,
  row: RowRef,
  fields: RowFields,
  now: number,
  wait = 0,
): Outbox {
  const previous = box.get(row.id);
  if (previous?.removed) return box;
  return put(box, {
    ...previous,
    ...fields,
    id: row.id,
    name: row.name,
    rev: nextRev(previous, now),
    due: now + wait,
    tries: undefined,
  });
}

/**
 * Apunta que una fila tiene que existir, con todo lo que se ve en pantalla. Vale
 * para un alta y para «Deshacer» un borrado, que es lo mismo dicho al servidor:
 * si la fila sigue allí, la deja como se pide; si no, la crea con este id.
 */
export function createRow(box: Outbox, item: SyncedItem, now: number): Outbox {
  const previous = box.get(item.id);
  return put(box, {
    id: item.id,
    name: item.name,
    rev: nextRev(previous, now),
    create: { productId: item.productId },
    checked: item.isChecked,
    quantity: item.quantity,
    unit: item.unit,
    position: item.position,
    due: now,
    sent: previous?.sent,
  });
}

/** Apunta un borrado. Lo que nunca llegó a salir de aquí se olvida sin más. */
export function removeRow(box: Outbox, row: RowRef, now: number): Outbox {
  const previous = box.get(row.id);
  if (previous?.create && !previous.sent) return drop(box, row.id);
  return put(box, {
    id: row.id,
    name: row.name,
    rev: nextRev(previous, now),
    removed: true,
    due: now,
    sent: previous?.sent,
  });
}

/** Olvida lo pendiente de una fila: otra persona la ha quitado. */
export const forgetRow = drop;

/** Todo a enviar ya, sin esperar a que se deje de pulsar. */
export function hurry(box: Outbox, now: number): Outbox {
  let next = box;
  for (const change of box.values()) {
    if (change.due > now) next = put(next, { ...change, due: now });
  }
  return next;
}

/** Lo que toca enviar ahora, en el orden en que se hizo. */
export function dueChanges(box: Outbox, now: number): PendingChange[] {
  return [...box.values()]
    .filter((c) => c.due <= now || c.due - now > MAX_WAIT_MS)
    .slice(0, MAX_CHANGES);
}

/** Cuánto falta (ms) para que haya algo que enviar; null si no queda nada. */
export function nextWait(box: Outbox, now: number): number | null {
  if (box.size === 0) return null;
  const waits = [...box.values()].map((c) => Math.max(0, c.due - now));
  return Math.min(...waits);
}

/** Lo que se va a enviar queda marcado como salido (ver `PendingChange.sent`). */
export function markSent(box: Outbox, changes: PendingChange[]): Outbox {
  let next = box;
  for (const { id } of changes) {
    const change = next.get(id);
    if (change && !change.sent) next = put(next, { ...change, sent: true });
  }
  return next;
}

// ── Lo que viaja a `POST /api/lista` y lo que vuelve ────────────────────────

/** Con qué forma se piden las filas: cada pantalla necesita datos distintos. */
export type ListView = "lista" | "compra";

export type WireChange = RowFields & {
  id: string;
  rev: number;
  create?: { name: string; productId: string | null };
  removed?: true;
};

export type SyncRequest = {
  listId: string;
  changes: WireChange[];
  /** Si viene, la respuesta trae la lista entera DESPUÉS de aplicar los cambios. */
  view?: ListView;
};

export type ChangeStatus =
  /** Guardado (o ya lo estaba). */
  | "ok"
  /** El alta se ha sumado a una fila igual que ya había: `rowId`. */
  | "merged"
  /** La fila ya no existe: la quitó o la compró otra persona. */
  | "gone"
  /** El cambio no es válido; insistir no lo arregla. */
  | "rejected"
  /** No se pudo guardar esta vez. */
  | "error";

export type ChangeResult = {
  id: string;
  rev: number;
  status: ChangeStatus;
  rowId?: string;
};

export type SyncResponse = {
  results: ChangeResult[];
  /** Hora del SERVIDOR, tomada antes de leer `items`. */
  at: number;
  /** Con la forma de la pantalla que los pide (`ListItem` o `ShoppingModeItem`). */
  items?: SyncedItem[];
};

export function toWire(change: PendingChange): WireChange {
  const { id, rev, name, create, removed } = change;
  if (removed) return { id, rev, removed };
  return {
    id,
    rev,
    ...(create ? { create: { name, ...create } } : {}),
    ...fieldsOf(change),
  };
}

/** Qué ha pasado con lo enviado, para que lo cuente quien lo pinta. */
export type SyncOutcome = {
  /** Filas guardadas tal como se pidió. */
  confirmed: string[];
  /** Altas sumadas a una fila que ya estaba: la de este móvil sobra. */
  merged: { id: string; rowId: string }[];
  /** Filas que ya no existen. */
  gone: PendingChange[];
  /** Cambios que no se van a poder guardar. */
  lost: PendingChange[];
};

/**
 * Quita de la entrada lo que el servidor ya tiene. Solo se llega aquí si se ha
 * tocado la fila MIENTRAS viajaba: lo que ha cambiado desde entonces sigue
 * pendiente y lo que no, no se repite (repetirlo desharía lo que otra persona
 * haya hecho entre medias).
 */
function withoutSaved(
  current: PendingChange,
  saved: PendingChange,
): PendingChange | null {
  const left = { ...current };
  // Ya existe allí. Si ahora la quita otra persona, insistir en crearla la
  // resucitaría.
  delete left.create;
  for (const field of FIELDS) {
    if (left[field] === saved[field]) delete left[field];
  }
  return Object.keys(fieldsOf(left)).length > 0 ? left : null;
}

/** Aplica la respuesta del servidor a lo pendiente. */
export function applyResults(
  box: Outbox,
  sent: PendingChange[],
  results: ChangeResult[],
  now: number,
  delays = RETRY_MS,
): { box: Outbox; outcome: SyncOutcome } {
  const outcome: SyncOutcome = {
    confirmed: [],
    merged: [],
    gone: [],
    lost: [],
  };
  const byId = new Map(results.map((r) => [r.id, r]));
  let next = box;

  for (const change of sent) {
    const result = byId.get(change.id);
    const current = next.get(change.id);
    const untouched = current?.rev === change.rev;

    switch (result?.status) {
      case "ok": {
        outcome.confirmed.push(change.id);
        // Quitada mientras viajaba (sigue habiendo que quitarla) o deshecho el
        // borrado que viajaba (hay que volver a crearla): lo pendiente manda.
        if (!current || (!untouched && (current.removed || change.removed))) {
          break;
        }
        const left = untouched ? null : withoutSaved(current, change);
        next = left ? put(next, left) : drop(next, change.id);
        break;
      }
      case "merged": {
        const rowId = result.rowId;
        if (!rowId) break;
        outcome.merged.push({ id: change.id, rowId });
        next = drop(next, change.id);
        // Lo que se le haya hecho entre tanto a la fila de aquí va ahora a la
        // que ha quedado. Un borrado no: la otra persona sí la quería.
        if (!current || untouched || current.removed) break;
        const left = withoutSaved(current, change);
        if (left) {
          const name = next.get(rowId)?.name ?? left.name;
          next = changeRow(next, { id: rowId, name }, fieldsOf(left), now);
        }
        break;
      }
      case "gone":
        // Un «Deshacer» pulsado mientras viajaba la vuelve a crear.
        if (current?.create && !untouched) break;
        next = drop(next, change.id);
        // Y si aquí también se ha quitado, no hay nada que contar.
        if (!current?.removed) outcome.gone.push(change);
        break;
      case "rejected":
        if (!untouched) break;
        next = drop(next, change.id);
        outcome.lost.push(change);
        break;
      default: {
        // «error», o una respuesta que no menciona este cambio.
        if (!current) break;
        const tries = (current.tries ?? 0) + 1;
        if (tries >= MAX_TRIES) {
          next = drop(next, change.id);
          outcome.lost.push(change);
        } else {
          next = put(next, {
            ...current,
            tries,
            due: Math.max(current.due, now + retryDelay(tries, delays)),
          });
        }
      }
    }
  }
  return { box: next, outcome };
}

// ── Lo pendiente, encima de lo que diga el servidor ─────────────────────────

/** Una fila del servidor con lo que aquí ya se ha hecho y allí aún no consta. */
export function withPending<T extends SyncedItem>(
  item: T,
  change: (RowFields & { removed?: true }) | undefined,
): T {
  if (!change || change.removed) return item;
  return {
    ...item,
    isChecked: change.checked ?? item.isChecked,
    quantity: change.quantity === undefined ? item.quantity : change.quantity,
    unit: change.unit === undefined ? item.unit : change.unit,
    position: change.position ?? item.position,
  };
}

/** Un alta sin confirmar, con la forma de una fila de la base. */
export function pendingRow(
  change: PendingChange,
  listId: string,
): ListItemRealtimeRow | null {
  if (!change.create) return null;
  return {
    id: change.id,
    list_id: listId,
    product_id: change.create.productId,
    name: change.name,
    quantity: change.quantity ?? null,
    unit: change.unit ?? null,
    is_checked: change.checked ?? false,
    added_by: null,
    position: change.position ?? 0,
    created_at: new Date(Math.min(change.rev, Date.now())).toISOString(),
  };
}

// ── Guardado en el móvil ────────────────────────────────────────────────────

const VERSION = 1;
const UNITS: readonly unknown[] = ["ud", "g", "kg", "ml", "l"];

/** null cuando no queda nada que guardar. */
export function serializeOutbox(box: Outbox): string | null {
  if (box.size === 0) return null;
  return JSON.stringify({ v: VERSION, changes: [...box.values()] });
}

const isNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

/**
 * Del otro lado hay un texto que pudo escribir otra versión de la app o nadie.
 * Se reconstruye campo a campo: lo que no encaja se descarta aquí, en vez de
 * viajar al servidor o pintarse.
 */
function readChange(raw: unknown): PendingChange | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== "string" || r.id === "" || !isNumber(r.rev)) return null;

  const change: PendingChange = {
    id: r.id,
    rev: r.rev,
    name: typeof r.name === "string" ? r.name : "",
    due: isNumber(r.due) ? r.due : 0,
  };
  if (r.sent === true) change.sent = true;
  if (isNumber(r.tries)) change.tries = r.tries;
  if (r.removed === true) return { ...change, removed: true };

  if (typeof r.create === "object" && r.create !== null) {
    const { productId } = r.create as { productId?: unknown };
    change.create = {
      productId: typeof productId === "string" ? productId : null,
    };
  }
  if (typeof r.checked === "boolean") change.checked = r.checked;
  if (r.quantity === null || isNumber(r.quantity)) change.quantity = r.quantity;
  if (r.unit === null || UNITS.includes(r.unit)) {
    change.unit = r.unit as UnitType | null;
  }
  if (isNumber(r.position)) change.position = r.position;

  const says = change.create || Object.keys(fieldsOf(change)).length > 0;
  return says ? change : null;
}

export function parseOutbox(raw: string | null): Outbox {
  if (!raw) return new Map();
  try {
    const data = JSON.parse(raw) as { v?: unknown; changes?: unknown } | null;
    if (data?.v !== VERSION || !Array.isArray(data.changes)) return new Map();
    return new Map(
      data.changes.flatMap((entry) => {
        const change = readChange(entry);
        return change ? [[change.id, change] as const] : [];
      }),
    );
  } catch {
    return new Map();
  }
}
