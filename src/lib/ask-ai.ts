"use client";

import { fetchWithSession } from "@/lib/fetch-with-session";

/*
  Pedirle algo a la IA y no darlo por perdido si se corta la conexión.

  Puede tardar un minuto y para cortarla basta con bloquear el móvil o cambiar de
  wifi, pero lo que se corta es la espera, no el trabajo: el servidor acaba y lo
  guarda aunque ya no escuche nadie (`lib/ai/slow-answer.ts`). Hasta dic-2026 la app
  decía «No se pudo…» de un ticket que estaba leído o de un menú que estaba hecho, y
  quien hacía caso y lo repetía acababa con el ticket dos veces, o gastaba otra
  petición de una cuota que da veinte al día para todos.

  Así que tras un corte se va mirando si ya está, con un GET a la misma dirección.
*/

/** Lo que contesta la ruta cuando se le pregunta cómo va. */
export type AiLook<T> = {
  /** Ya está, y esto es lo que se habría contestado. */
  done?: T;
  /** Si lo sabe: `true`, hay alguien en ello; `false`, nadie. */
  working?: boolean;
};

export type AskAiOptions = {
  body?: BodyInit;
  /** Lo que se espera a que el servidor diga que le ha llegado. */
  arriveMs?: number;
  /** Y desde ahí, a que acabe: algo más de lo que se da él, que se rinde antes. */
  patienceMs: number;
  /** Le ha llegado: a partir de aquí se guarda pase lo que pase. */
  onReceived?: () => void;
};

const ARRIVE_MS = 20_000;
/** Cada cuánto se mira si ya está, y cuánto se espera a saberlo. */
const LOOK_EVERY_MS = 3_000;
const LOOK_TIMEOUT_MS = 8_000;
/** Lo que se mira como poco: al desbloquear el móvil, la wifi tarda en volver. */
const LOOK_AT_LEAST_MS = 10_000;
/** Si falla antes de esto, la petición ni ha salido: no hay nada que esperar. */
const NEVER_LEFT_MS = 2_000;

const wait = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

/** Cómo va, o null si no se ha podido saber. */
async function look<T>(path: string): Promise<AiLook<T> | null> {
  try {
    const response = await fetchWithSession(path, {
      signal: AbortSignal.timeout(LOOK_TIMEOUT_MS),
    });
    return response?.ok ? ((await response.json()) as AiLook<T>) : null;
  } catch {
    return null;
  }
}

/** Lo pide y devuelve lo que conteste. Lanza si no se ha llegado a saber nada. */
export function askAi<T extends object>(
  path: string,
  { body, arriveMs = ARRIVE_MS, patienceMs, onReceived }: AskAiOptions,
): Promise<T> {
  const startedAt = Date.now();
  const stop = new AbortController();
  let limit = setTimeout(() => stop.abort(), arriveMs);
  let receivedAt: number | null = null;
  let refused = false;

  const received = () => {
    if (receivedAt !== null) return;
    receivedAt = Date.now();
    clearTimeout(limit);
    limit = setTimeout(() => stop.abort(), patienceMs);
    onReceived?.();
  };

  const ask = async () => {
    const response = await fetchWithSession(path, {
      method: "POST",
      body,
      signal: stop.signal,
    });
    if (!response?.ok) {
      refused = true;
      throw new Error(`${path}: ${response?.status ?? "sin sesión"}`);
    }
    // La respuesta empieza a llegar en cuanto el servidor recibe la petición.
    received();
    const answer = (await response.json()) as T & { working?: boolean };
    // Le había llegado dos veces, y en la primera sigue.
    if (answer.working) throw new Error(`${path}: ya estaba en ello`);
    return answer;
  };

  const giveUpAt = () => {
    const now = Date.now();
    // Ha contestado que no, o no ha llegado a salir: con mirar una vez basta.
    if (refused || (receivedAt === null && now - startedAt < NEVER_LEFT_MS)) {
      return now;
    }
    const finished = receivedAt === null ? 0 : receivedAt + patienceMs;
    return Math.max(finished, now + LOOK_AT_LEAST_MS);
  };

  return watch<T>(path, { ask, received, giveUpAt }).finally(() => {
    clearTimeout(limit);
    stop.abort();
  });
}

/** Espera lo que ya se había pedido, por ejemplo antes de recargar la página. */
export function waitForAi<T extends object>(path: string): Promise<T> {
  return watch<T>(path, {
    ask: () => Promise.reject(new Error(`${path}: se pidió antes`)),
    received: () => {},
    giveUpAt: () => Date.now() + LOOK_AT_LEAST_MS,
  });
}

/**
 * La respuesta, venga por donde venga: por la propia petición o, si se ha cortado,
 * mirando. También se mira al volver a la app con ella pendiente, porque hay
 * conexiones que se mueren mientras el móvil duerme sin que nadie avise.
 */
function watch<T extends object>(
  path: string,
  {
    ask,
    received,
    giveUpAt,
  }: {
    ask: () => Promise<T>;
    received: () => void;
    /** Hasta cuándo se mira, contado desde el corte. */
    giveUpAt: () => number;
  },
): Promise<T> {
  let settled = false;
  let looking = false;
  let cut: { error: unknown; until: number } | null = null;
  let comeBack = () => {};

  return new Promise<T>((resolve, reject) => {
    const lookAround = async () => {
      if (looking) return;
      looking = true;
      // Seguidas: la primera puede caer entre que le llega y que lo apunta.
      let nobody = 0;
      while (!settled) {
        const seen = await look<T>(path);
        if (settled) return;
        if (seen?.done) return resolve(seen.done);
        if (seen?.working) received();
        nobody = seen?.working === false ? nobody + 1 : 0;
        if (cut) {
          const now = Date.now();
          // Mientras diga que sigue en ello, no se le mete prisa.
          if (seen?.working) cut.until = Math.max(cut.until, now + LOOK_AT_LEAST_MS);
          if (nobody > 1 || now + LOOK_EVERY_MS > cut.until) return reject(cut.error);
        }
        await wait(LOOK_EVERY_MS);
      }
    };

    comeBack = () => {
      if (document.visibilityState === "visible") void lookAround();
    };
    document.addEventListener("visibilitychange", comeBack);

    ask().then(resolve, (error: unknown) => {
      cut = { error, until: giveUpAt() };
      void lookAround();
    });
  }).finally(() => {
    settled = true;
    document.removeEventListener("visibilitychange", comeBack);
  });
}
