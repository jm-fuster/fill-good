/**
 * Lo que se lleva marcado en «¿Qué tienes en casa?», guardado en el dispositivo. Son
 * dos o tres minutos dando vueltas por la cocina con el móvil: una llamada o un toque
 * en otra pestaña no pueden tirarlos. Lo comparten el selector del primer día
 * (`StarterPicker`) y el de poner la despensa al día (`CatchUp`).
 */

/** Bajo `al-dia:`, que se borra al cerrar sesión (`clear-local-data.ts`). */
export const CATCH_UP_DRAFT_KEY = "al-dia:marcas";
/** Lo del primer día: los productos marcados, por su id. */
export const STARTER_DRAFT_KEY = "al-dia:primer-dia";

/** Pasado un día, lo que hay en casa ya es otra cosa. */
const DRAFT_TTL_MS = 24 * 60 * 60 * 1000;

/** De cada fila tocada, cómo se dejó y el `updated_at` de la que se veía. */
export type CatchUpMarks = Record<string, { here: boolean; seen: string }>;

/** @param loadedAt Cuándo cargó la pantalla, según el servidor. */
export function writeMarks<T>(
  marks: Record<string, T>,
  loadedAt: number,
): string {
  return JSON.stringify({ at: loadedAt, marks });
}

/** Lo guardado, o nada si no se entiende o es de otro día. */
export function readMarks<T = CatchUpMarks[string]>(
  raw: string | null,
  loadedAt: number,
): Record<string, T> {
  if (!raw) return {};
  try {
    const { at, marks } = JSON.parse(raw) as {
      at: number;
      marks: Record<string, T>;
    };
    const fresh = Math.abs(loadedAt - at) <= DRAFT_TTL_MS;
    return fresh && marks !== null && typeof marks === "object" ? marks : {};
  } catch {
    return {};
  }
}

/**
 * Si en el selector del primer día puede quedar algo marcado sin añadir: o no hay nada en
 * el inventario, o lo que hay es de hace menos de lo que aguanta lo marcado.
 */
export function isFirstDay(
  rows: readonly { updatedAt: string }[],
  loadedAt: number,
): boolean {
  return rows.every(
    ({ updatedAt }) => loadedAt - Date.parse(updatedAt) <= DRAFT_TTL_MS,
  );
}

/**
 * Si una fila sale marcada. Manda lo que se haya tocado, mientras la fila siga siendo
 * la que se tocó: si entretanto alguien ha comprado leche, la marca de antes no vale.
 */
export function isMarked(
  item: { id: string; updatedAt: string; here: boolean },
  marks: CatchUpMarks,
): boolean {
  const mark = marks[item.id];
  return mark?.seen === item.updatedAt ? mark.here : item.here;
}
