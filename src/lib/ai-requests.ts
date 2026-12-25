"use client";

import { useEffect, useEffectEvent, useSyncExternalStore } from "react";

import { askAi, waitForAi, type AskAiOptions } from "@/lib/ask-ai";

/** Se está mandando, o el servidor ya la tiene. */
export type AiPhase = "sending" | "working";

/**
 * Se llama al llegar una respuesta, la pidiera quien la pidiera. Devuelve `true` la
 * pantalla que se encarga de enseñarla, y así no hace falta avisar.
 */
type Arrival<T> = (key: string, answer: T) => boolean | void;

/** Lo que se responde cuando no se ha llegado a saber nada del servidor. */
type Lost<T> = (err: unknown) => T;

type Open = ReadonlyMap<string, AiPhase>;

const NOTHING: Open = new Map();

/**
 * Qué se le está pidiendo a la IA ahora mismo, y quién espera la respuesta.
 *
 * Se sabe aquí y no en la pantalla que la pide porque puede tardar un minuto y nadie
 * espera mirando. Quien cierra el panel, o se va a otra pantalla, lo encuentra al
 * volver trabajando, y no con el botón otra vez entero: serían dos peticiones de una
 * cuota que da veinte al día para todos.
 */
export function createAiRequests<T extends object>() {
  let open = NOTHING;
  const changes = new Set<() => void>();
  const arrivals = new Set<Arrival<T>>();

  function set(key: string, phase: AiPhase | null) {
    const next = new Map(open);
    if (phase) next.set(key, phase);
    else next.delete(key);
    open = next;
    for (const notify of changes) notify();
  }

  async function settle(key: string, pending: Promise<T>, lost: Lost<T>) {
    const answer = await pending.catch(lost);
    let onScreen = false;
    try {
      // Antes de dejar de esperarla: así quien la pinta pasa de una cosa a la otra
      // sin que asome entre medias el botón de pedirla.
      for (const arrived of arrivals) {
        if (arrived(key, answer)) onScreen = true;
      }
    } finally {
      set(key, null);
    }
    return { answer, onScreen };
  }

  /** Lo pide y devuelve la respuesta, o null si ya estaba pedido. */
  async function ask(
    key: string,
    path: string,
    {
      lost,
      after,
      ...options
    }: Omit<AskAiOptions, "onReceived"> & {
      lost: Lost<T>;
      /** Lo que tiene que acabar antes de pedirlo. */
      after?: Promise<unknown>;
    },
  ) {
    if (open.has(key)) return null;
    set(key, "sending");
    const onReceived = () => {
      if (open.has(key)) set(key, "working");
    };
    const pending = Promise.resolve(after).then(() =>
      askAi<T>(path, { ...options, onReceived }),
    );
    return settle(key, pending, lost);
  }

  /** Vuelve a esperar lo que se pidió antes de recargar la página. */
  async function resume(key: string, path: string, lost: Lost<T>) {
    if (open.has(key)) return null;
    set(key, "working");
    return settle(key, waitForAi<T>(path), lost);
  }

  function subscribe(notify: () => void) {
    changes.add(notify);
    return () => {
      changes.delete(notify);
    };
  }

  /** Lo que hay pedido, y en qué punto está. */
  function useOpen(): Open {
    return useSyncExternalStore(
      subscribe,
      () => open,
      () => NOTHING,
    );
  }

  function useArrival(onArrival: Arrival<T>) {
    const arrived = useEffectEvent(onArrival);
    useEffect(() => {
      const listener: Arrival<T> = (key, answer) => arrived(key, answer);
      arrivals.add(listener);
      return () => {
        arrivals.delete(listener);
      };
    }, []);
  }

  return { ask, resume, useOpen, useArrival };
}
