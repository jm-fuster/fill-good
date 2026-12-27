/*
  Última cantidad que el SERVIDOR confirmó para cada fila del inventario,
  mientras dure la pestaña.

  Existe porque el stepper no revalida la página (sería un refetch del
  inventario entero por pulsación), así que los props de /inventario se quedan
  con las cantidades del momento de la carga. Mientras la tarjeta sigue montada
  da igual —su estado manda—, pero se remonta más de lo que parece: el chip de
  estado cambia la `key` del bloque, plegar una ubicación la desmonta, el
  buscador saca y vuelve a meter tarjetas, y volver a la página sirve el payload
  cacheado del router. Cada vez, la tarjeta nueva nacía con el número viejo y lo
  enseñaba como si fuera el de ahora.

  Se compara por `updated_at` y no se da por buena sin más: si la página trae
  props más nuevos (una navegación que sí fue al servidor, o el cambio de otra
  persona), mandan ellos. Vive en memoria y no en `localStorage` a propósito:
  es una caché de lo que ya se ve, no un dato que deba sobrevivir a la pestaña.
*/

type Confirmed = {
  quantity: number;
  updatedAt: string;
  /** Lo máximo que ha habido, para el aspecto Nivel (ver `level.ts`). */
  peak: number;
};

/** De una fila, lo que hace falta para compararla con lo confirmado. */
type Row = { id: string; quantity: number; updatedAt: string; peak?: number };

const confirmed = new Map<string, Confirmed>();
const listeners = new Set<() => void>();

/** Avisa de cada cantidad confirmada (lo usa `use-in-stock.ts`). */
export function subscribeQuantities(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Apunta la cantidad que devolvió el servidor tras escribir. */
export function rememberQuantity(
  id: string,
  quantity: number,
  updatedAt: string,
  peak = quantity,
): void {
  confirmed.set(id, { quantity, updatedAt, peak });
  for (const listener of listeners) listener();
}

/** Instante del servidor (ms) de lo último que ha cambiado el stepper; 0 si nada. */
export function lastQuantityChange(): number {
  return Math.max(
    0,
    ...[...confirmed.values()].map(({ updatedAt }) => Date.parse(updatedAt)),
  );
}

/** Si ese cambio de una fila ya se sabe aquí, porque es de su stepper. */
export function isOwnStep(id: string, updatedAt: string): boolean {
  const mine = confirmed.get(id);
  return !!mine && Date.parse(mine.updatedAt) >= Date.parse(updatedAt);
}

/** Lo último confirmado de una fila, si es posterior a lo que traen los props. */
function newerThan(entry: Row): Confirmed | null {
  const mine = confirmed.get(entry.id);
  if (!mine) return null;
  return Date.parse(mine.updatedAt) > Date.parse(entry.updatedAt) ? mine : null;
}

/** Si la fila se ha tocado en esta pestaña después de traerla del servidor. */
export function changedHere(entry: Row): boolean {
  return newerThan(entry) !== null;
}

/**
 * La cantidad más reciente conocida de una fila: la de los props o la última
 * confirmada por el stepper, la que tenga el `updated_at` posterior.
 */
export function latestQuantity(entry: Row): number {
  return newerThan(entry)?.quantity ?? entry.quantity;
}

/**
 * Lo máximo que ha habido de una fila, contando lo que se ha cambiado en esta
 * pestaña. De lo que ya venía agotado no vale lo de antes: lo que entre será otra
 * compra.
 */
export function latestPeak(entry: Row): number {
  const loaded =
    entry.quantity > 0 ? Math.max(entry.quantity, entry.peak ?? 0) : 0;
  return Math.max(loaded, newerThan(entry)?.peak ?? 0);
}
