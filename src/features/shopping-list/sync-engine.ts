import {
  applyResults,
  dueChanges,
  hurry,
  markSent,
  nextWait,
  parseOutbox,
  retryDelay,
  RETRY_MS,
  serializeOutbox,
  toWire,
  type ListView,
  type Outbox,
  type PendingChange,
  type SyncOutcome,
  type SyncRequest,
  type SyncResponse,
} from "./outbox";

/**
 * Quien lleva al servidor lo que se apunta en `outbox.ts`, y quien trae de vuelta
 * la lista.
 *
 * Las dos cosas pasan por aquí, y de UNA EN UNA por lista, a propósito: una
 * lectura pedida antes de un cambio y contestada después traería la fila como
 * estaba, y la casilla recién marcada parpadearía. Yendo en fila, toda lectura
 * incluye lo que ya se ha confirmado.
 *
 * Nada de lo que se hace en la pantalla espera a esto, y por eso no usa Server
 * Actions: Next las pone en cola, una detrás de otra, y con la cobertura mala una
 * que no contesta retiene a todas las demás.
 *
 * Sin React, sin `fetch` y sin `localStorage` (se los da `sync-client.ts`): así
 * lo comprueba `npm run check:lista`.
 */

/** Cómo ha ido una petición. */
export type PostOutcome =
  | { kind: "ok"; data: SyncResponse }
  /** Sin red, sin respuesta a tiempo o con el servidor caído: se reintenta. */
  | { kind: "unreachable" }
  /** El servidor no entiende la petición entera. */
  | { kind: "refused" }
  /** Esa lista ya no existe para esta persona. */
  | { kind: "missing" };

export type Post = (
  request: SyncRequest,
  init: { signal: AbortSignal },
) => Promise<PostOutcome>;

/** Un texto por lista guardado en este móvil (`sync-client.ts`). */
export type DeviceStorage = {
  read: (listId: string) => string | null;
  /** null lo borra. */
  write: (listId: string, value: string | null) => void;
  listIds: () => string[];
};

export type SyncStatus = {
  /** No hay forma de llegar al servidor. */
  offline: boolean;
  /** Filas con algo sin confirmar. */
  pending: number;
};

export type Snapshot = {
  items: NonNullable<SyncResponse["items"]>;
  /** Hora del servidor a la que se leyó. */
  at: number;
  /** Cuándo se pidió, con el reloj de aquí: lo que pasó después no lo trae. */
  askedAt: number;
};

/** Lo que ha pasado con un envío, con la hora del servidor. */
export type SyncNews = SyncOutcome & { listId: string; at: number };

export type ListSync = {
  /** Lo que queda por confirmar de una lista. */
  pending: (listId: string) => Outbox;
  /** Apunta algo (con las funciones de `outbox.ts`) y lo envía en cuanto toque. */
  update: (
    listId: string,
    edit: (box: Outbox, now: number) => Outbox,
  ) => void;
  /**
   * Relee la lista. Sin cobertura no falla: espera a que vuelva, mientras
   * `wanted` siga diciendo que alguien la quiere.
   */
  read: (
    listId: string,
    view: ListView,
    wanted?: () => boolean,
  ) => Promise<Snapshot | null>;
  /** Envía todo ya. `true` solo si el servidor lo ha confirmado entero. */
  flush: (listId: string) => Promise<boolean>;
  /** Ha vuelto la cobertura o la pestaña: se prueba sin esperar al reintento. */
  wake: () => void;
  /** La app se va a segundo plano: que no quede nada esperando. */
  hurryAll: () => void;
  /** El navegador dice que no hay red. */
  lostConnection: () => void;
  status: (listId: string) => SyncStatus;
  subscribe: (listener: () => void) => () => void;
  onNews: (listener: (news: SyncNews) => void) => () => void;
};

/**
 * Límite de una petición. Con poca cobertura lo normal no es un error, es que no
 * contesta nadie: sin límite se quedaría esperando para siempre.
 */
const TIMEOUT_MS = 10_000;

/** A partir de aquí sin respuesta, se cuenta como que no hay conexión. */
const SLOW_MS = 4_000;

type Reader = {
  view: ListView;
  wanted: () => boolean;
  resolve: (snapshot: Snapshot | null) => void;
};

type ListState = {
  flight: {
    abort: AbortController;
    /** ¿Ha llegado al servidor? */
    done: Promise<boolean>;
    slow: boolean;
    /** Cortada para repetirla ya, no porque haya fallado. */
    again: boolean;
  } | null;
  readers: Reader[];
  timer: ReturnType<typeof setTimeout> | null;
  /** Ya hay un envío pedido para el final de esta tanda (ver `update`). */
  queued: boolean;
  failures: number;
};

export function createListSync({
  post,
  storage,
  timeoutMs = TIMEOUT_MS,
  slowMs = SLOW_MS,
  retryMs = RETRY_MS,
}: {
  post: Post;
  storage: DeviceStorage;
  timeoutMs?: number;
  slowMs?: number;
  retryMs?: number[];
}): ListSync {
  const lists = new Map<string, ListState>();
  const statuses = new Map<string, SyncStatus>();
  const listeners = new Set<() => void>();
  const newsListeners = new Set<(news: SyncNews) => void>();
  let offline = false;

  const stateOf = (listId: string): ListState => {
    let state = lists.get(listId);
    if (!state) {
      state = {
        flight: null,
        readers: [],
        timer: null,
        queued: false,
        failures: 0,
      };
      lists.set(listId, state);
    }
    return state;
  };

  // Se lee del almacén cada vez en lugar de tenerlo en memoria: otra pestaña
  // abierta escribe en el mismo sitio, y con una copia propia la última en
  // guardar borraría lo de la otra.
  const load = (listId: string) => parseOutbox(storage.read(listId));

  const publish = () => {
    let changed = false;
    for (const [listId, previous] of statuses) {
      const pending = load(listId).size;
      if (previous.offline === offline && previous.pending === pending) continue;
      statuses.set(listId, { offline, pending });
      changed = true;
    }
    if (changed) for (const listener of [...listeners]) listener();
  };

  const save = (listId: string, box: Outbox) => {
    storage.write(listId, serializeOutbox(box));
    publish();
  };

  const setOffline = (next: boolean) => {
    if (offline === next) return;
    offline = next;
    publish();
  };

  const schedule = (listId: string, state: ListState, delay: number) => {
    if (state.timer !== null) clearTimeout(state.timer);
    state.timer = setTimeout(() => {
      state.timer = null;
      pump(listId);
    }, delay);
  };

  /** Mira si hay algo que enviar o que leer. Si ya hay una en el aire, espera. */
  function pump(listId: string): void {
    const state = stateOf(listId);
    if (state.flight) return;
    if (state.timer !== null) clearTimeout(state.timer);
    state.timer = null;

    const waiting = state.readers;
    state.readers = waiting.filter((r) => r.wanted());
    for (const r of waiting) if (!r.wanted()) r.resolve(null);

    const now = Date.now();
    const box = load(listId);
    const changes = dueChanges(box, now);
    if (changes.length > 0 || state.readers.length > 0) {
      send(listId, state, changes);
      return;
    }
    const wait = nextWait(box, now);
    if (wait !== null) schedule(listId, state, wait);
  }

  function send(listId: string, state: ListState, changes: PendingChange[]) {
    const view = state.readers[0]?.view;
    const served = state.readers.filter((r) => r.view === view);
    state.readers = state.readers.filter((r) => r.view !== view);

    // «Ya ha salido» se apunta ANTES de salir: si la app se cierra con la
    // petición en el aire, al volver no se puede dar por hecho que no llegó.
    if (changes.length > 0) save(listId, markSent(load(listId), changes));

    const flight: NonNullable<ListState["flight"]> = {
      abort: new AbortController(),
      done: Promise.resolve(false),
      slow: false,
      again: false,
    };
    state.flight = flight;
    const askedAt = Date.now();
    const slowTimer = setTimeout(() => {
      flight.slow = true;
      setOffline(true);
    }, slowMs);
    const limit = setTimeout(() => flight.abort.abort(), timeoutMs);

    flight.done = (async () => {
      let result: PostOutcome;
      try {
        result = await post(
          { listId, changes: changes.map(toWire), ...(view ? { view } : {}) },
          { signal: flight.abort.signal },
        );
      } catch {
        result = { kind: "unreachable" };
      }
      clearTimeout(slowTimer);
      clearTimeout(limit);
      state.flight = null;
      return conclude(listId, state, {
        changes,
        served,
        result,
        askedAt,
        again: flight.again,
      });
    })();
  }

  function conclude(
    listId: string,
    state: ListState,
    {
      changes,
      served,
      result,
      askedAt,
      again,
    }: {
      changes: PendingChange[];
      served: Reader[];
      result: PostOutcome;
      askedAt: number;
      again: boolean;
    },
  ): boolean {
    if (result.kind === "unreachable") {
      // Quien pidió leer sigue esperando: el reintento le sirve igual.
      state.readers = [...served, ...state.readers];
      if (again) {
        pump(listId);
        return false;
      }
      state.failures += 1;
      setOffline(true);
      schedule(listId, state, retryDelay(state.failures, retryMs));
      return false;
    }

    state.failures = 0;
    setOffline(false);
    if (result.kind === "missing") {
      // Sin decir qué se tira: quien mira puede ser otra persona, que ha entrado
      // en este móvil después de que caducara la sesión de la anterior.
      if (load(listId).size > 0) save(listId, new Map());
      for (const r of served) r.resolve(null);
      return true;
    }

    const data = result.kind === "ok" ? result.data : { results: [], at: 0 };
    if (changes.length > 0) {
      const { box, outcome } = applyResults(
        load(listId),
        changes,
        data.results,
        Date.now(),
        retryMs,
      );
      save(listId, box);
      tell({ listId, at: data.at, ...outcome });
    }
    const snapshot =
      result.kind === "ok" && result.data.items
        ? { items: result.data.items, at: result.data.at, askedAt }
        : null;
    for (const r of served) r.resolve(snapshot);
    pump(listId);
    return true;
  }

  const tell = (news: SyncNews) => {
    for (const listener of [...newsListeners]) listener(news);
  };

  const update: ListSync["update"] = (listId, edit) => {
    save(listId, edit(load(listId), Date.now()));
    // Al acabar la tanda y no ya: apuntar quince cosas desde el selector son
    // quince llamadas seguidas y tiene que ser una petición.
    const state = stateOf(listId);
    // Cada toque sin cobertura es un intento más, y no por eso hay que tardar más
    // en volver a probar: con diez cosas marcadas seguidas se esperaría ya lo que
    // tras un rato largo sin conexión.
    state.failures = 0;
    if (state.queued) return;
    state.queued = true;
    queueMicrotask(() => {
      state.queued = false;
      pump(listId);
    });
  };

  /** Lo pendiente de una lista, a enviar ya y sin esperar al final de la tanda. */
  const sendNow = (listId: string) => {
    save(listId, hurry(load(listId), Date.now()));
    pump(listId);
  };

  /** Una petición que no contesta se corta para repetirla ya. */
  const nudge = (listId: string, state: ListState) => {
    state.failures = 0;
    if (!state.flight) {
      pump(listId);
    } else if (state.flight.slow) {
      state.flight.again = true;
      state.flight.abort.abort();
    }
  };

  return {
    pending: load,
    update,
    read: (listId, view, wanted = () => true) =>
      new Promise((resolve) => {
        stateOf(listId).readers.push({ view, wanted, resolve });
        pump(listId);
      }),
    flush: async (listId) => {
      const state = stateOf(listId);
      nudge(listId, state);
      sendNow(listId);
      for (;;) {
        if (load(listId).size === 0) return true;
        const flight = state.flight;
        if (!flight) return false;
        const arrived = await flight.done;
        // Al reintento no se espera: quien ha pulsado está mirando.
        if (!arrived && !state.flight) return false;
      }
    },
    wake: () => {
      // Con la lista a la vista, «sin conexión» solo se quita cuando algo llega de
      // verdad. Si nadie la mira no hay nada en marcha que lo desmienta, y al
      // volver a entrar saldría el aviso un momento sin venir a cuento.
      if (listeners.size === 0) setOffline(false);
      for (const listId of storage.listIds()) stateOf(listId);
      for (const [listId, state] of lists) nudge(listId, state);
    },
    hurryAll: () => {
      for (const listId of storage.listIds()) sendNow(listId);
    },
    lostConnection: () => setOffline(true),
    status: (listId) => {
      let status = statuses.get(listId);
      if (!status) {
        status = { offline, pending: load(listId).size };
        statuses.set(listId, status);
      }
      return status;
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    onNews: (listener) => {
      newsListeners.add(listener);
      return () => newsListeners.delete(listener);
    },
  };
}
