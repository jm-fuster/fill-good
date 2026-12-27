/**
 * Lo que se va sabiendo por Realtime de la despensa y del menú de la casa mientras la app
 * está abierta (sin React: lo escribe `use-realtime-home.ts` y lo lee `use-live-page.ts`).
 *
 * Solo se apunta que algo ha cambiado y cuándo. Los datos nuevos no se usan: la fila trae
 * sus columnas y la pantalla enseña bastante más (el nombre, la categoría, qué platos
 * salen), así que lo que se hace es volver a pedirla.
 */

/** Lo que enseña una pantalla y puede cambiar otra persona de la casa. */
export type SharedData = "pantry" | "menu";

export type HomeChange = {
  what: SharedData;
  /** La fila. */
  id: string;
  /** Cuándo se guardó, con la hora de la base (ms). */
  at: number;
  /** Su `updated_at`; null si se ha borrado o no lo tiene. */
  updatedAt: string | null;
};

/** El último cambio de cada fila. */
const changes = new Map<string, HomeChange>();

/** `gap`: no se sabe qué ha pasado, porque la conexión acaba de empezar o de volver. */
type News = "change" | "gap";
const listeners = new Set<(news: News) => void>();

const tell = (news: News) => {
  for (const listener of listeners) listener(news);
};

export function noteHomeChange(change: HomeChange): void {
  changes.set(`${change.what}:${change.id}`, change);
  tell("change");
}

export function noteHomeGap(): void {
  tell("gap");
}

export function onHomeNews(listener: (news: News) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** El último cambio (ms) de lo que enseña una pantalla, sin los que ya se ven en ella. */
export function lastHomeChange(
  shows: readonly SharedData[],
  isSeen: (change: HomeChange) => boolean = () => false,
): number {
  let last = 0;
  for (const change of changes.values()) {
    if (change.at > last && shows.includes(change.what) && !isSeen(change)) {
      last = change.at;
    }
  }
  return last;
}
