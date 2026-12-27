/**
 * Cuándo volver a pedir la pantalla que se tiene delante porque en la casa ha podido
 * cambiar algo (sin React: lo usa `use-live-page.ts`).
 *
 * Pedirla es lo fácil. Lo que hay que acertar es cuándo no: con un panel abierto o algo a
 * medio marcar, repintar se lleva lo que estabas haciendo, y con el dedo encima mueve las
 * filas justo al tocarlas. Y cuántas veces: una por cada cosa que pasa, aunque los relojes
 * no coincidan. Por eso la hora del móvil no se compara nunca con la del servidor; de la
 * del móvil solo valen las diferencias.
 *
 * Lo fija `check:refresco`.
 */

/** Tras este rato fuera, o guardada, puede ser de antes de un cambio (`staleTimes`). */
export const STALE_MS = 30_000;
/** Lo que se espera desde el último toque. */
export const QUIET_MS = 1_500;
/** Y desde el último cambio, que suele venir con más: un menú son catorce filas. */
export const SETTLE_MS = 800;
/** Lo más que se espera a que acaben de llegar. */
export const SETTLE_MAX_MS = 4_000;
/** Entre una petición y la siguiente. Si falla, cada vez el doble. */
export const APART_MS = 3_000;
/** Los intentos seguidos. Después, hasta que pase algo (volver, la red), se deja. */
export const TRIES = 5;

type Host = {
  /** Pedirla otra vez. `false` si no se ha podido. */
  refresh: () => Promise<boolean>;
  /** De lo que enseña, el instante del servidor (ms) del último cambio que se conoce. */
  lastChange: () => number;
  /** Se está viendo, hay red y no hay nada a medias encima. */
  isFree: () => boolean;
  /** Un reloj que no retrocede, y esperar con él. */
  now: () => number;
  later: (fn: () => void, ms: number) => () => void;
};

export function createFreshPage({
  refresh,
  lastChange,
  isFree,
  now,
  later,
}: Host) {
  /** Instante del servidor (ms) en el que se leyó lo que se ve. */
  let loadedAt = 0;
  /** El último cambio por el que ya se ha pedido. */
  let handled = 0;
  /** Puede haber cambiado algo sin que se sepa. */
  let doubted = false;
  let touchedAt = -Infinity;
  /** El último cambio que ha llegado, y el primero de los que venían con él. */
  let changedAt = -Infinity;
  let burstAt = -Infinity;
  let askedAt = -Infinity;
  let failures = 0;
  let asking = false;
  let stopped = false;
  let cancel: (() => void) | undefined;

  const isBehind = () =>
    doubted || lastChange() > Math.max(loadedAt, handled);

  /** Pedirla si toca. Si toca pero todavía no, se vuelve a mirar cuando pueda ser. */
  function plan() {
    cancel?.();
    cancel = undefined;
    if (stopped || asking || failures >= TRIES) return;
    if (!isBehind() || !isFree()) return;
    const wait =
      Math.max(
        touchedAt + QUIET_MS,
        Math.min(changedAt + SETTLE_MS, burstAt + SETTLE_MAX_MS),
        askedAt + APART_MS * 2 ** failures,
      ) - now();
    if (wait > 0) cancel = later(plan, wait);
    else void ask();
  }

  async function ask() {
    // Lo que se sabe antes de salir la petición ya vendrá en ella; lo que llegue mientras
    // está en vuelo, puede que no.
    const known = lastChange();
    asking = true;
    doubted = false;
    askedAt = now();
    const done = await refresh();
    asking = false;
    if (done) {
      failures = 0;
      handled = Math.max(handled, known);
    } else {
      failures += 1;
      doubted = true;
    }
    plan();
  }

  /** Ha pasado algo: se mira ya, aunque se hubiera dejado de intentar. */
  function look() {
    failures = 0;
    plan();
  }

  return {
    /** Ha llegado una respuesta del servidor, leída en ese instante suyo. */
    loaded(at: number) {
      loadedAt = at;
      plan();
    },
    look,
    /** Acaba de cambiar algo de la casa, sea o no de lo que enseña. */
    changed() {
      const at = now();
      if (at - changedAt > SETTLE_MS) burstAt = at;
      changedAt = at;
      look();
    },
    /** Lo que se ve es de hace rato, o se ha estado fuera. */
    doubt() {
      doubted = true;
      look();
    },
    /** Se está tocando la pantalla. */
    touched() {
      touchedAt = now();
    },
    stop() {
      stopped = true;
      cancel?.();
    },
  };
}

/** Cuántas respuestas se recuerdan: de sobra para lo que se retrocede. */
const SEEN_MAX = 50;
const seen = new Map<number, number>();

/**
 * Cuánto hace que esta respuesta se vio por primera vez (ms). Al retroceder, Next enseña
 * la que tenía guardada, por vieja que sea, sin decirlo.
 */
export function seenFor(loadedAt: number, at: number): number {
  const first = seen.get(loadedAt);
  if (first !== undefined) return at - first;
  if (seen.size >= SEEN_MAX) {
    for (const oldest of seen.keys()) {
      seen.delete(oldest);
      break;
    }
  }
  seen.set(loadedAt, at);
  return 0;
}

let held = 0;
const waiting = new Set<() => void>();

/**
 * Hay algo a medias que un repintado se llevaría: un panel abierto, cosas marcadas sin
 * guardar. Lo que devuelve lo suelta.
 */
export function holdPage(): () => void {
  held += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    held -= 1;
    if (held === 0) for (const free of waiting) free();
  };
}

export const isPageHeld = () => held > 0;

/** Avisa cuando ya no queda nada a medias. */
export function onPageFree(listener: () => void): () => void {
  waiting.add(listener);
  return () => {
    waiting.delete(listener);
  };
}
