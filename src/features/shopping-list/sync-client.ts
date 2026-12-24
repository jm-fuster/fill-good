"use client";

import { useSyncExternalStore } from "react";
import { getToken } from "@clerk/nextjs";

import type { SyncResponse } from "./outbox";
import { COPY_PREFIX, PENDING_PREFIX } from "./storage-keys";
import {
  createListSync,
  type DeviceStorage,
  type Post,
  type PostOutcome,
  type SyncStatus,
} from "./sync-engine";

/**
 * Lo que `sync-engine.ts` necesita del navegador: dónde guardar y cómo llegar al
 * servidor. Hay UNO para toda la app, y no uno por pantalla: lo que se marca en
 * el modo compra se tiene que seguir enviando aunque se salga de él.
 */

// ── Guardar en el móvil ─────────────────────────────────────────────────────

function deviceStorage(prefix: string): DeviceStorage {
  // Si el navegador no deja guardar (modo privado, disco lleno), al menos no se
  // pierde mientras la app siga abierta.
  const unsaved = new Map<string, string>();
  // Este módulo también se evalúa en el servidor, donde es de TODAS las
  // peticiones a la vez: allí no puede guardar nada.
  const available = typeof window !== "undefined";

  return {
    read: (listId) => {
      if (!available) return null;
      const held = unsaved.get(listId);
      if (held !== undefined) return held;
      try {
        return localStorage.getItem(prefix + listId);
      } catch {
        return null;
      }
    },
    write: (listId, value) => {
      if (!available) return;
      unsaved.delete(listId);
      try {
        if (value === null) localStorage.removeItem(prefix + listId);
        else localStorage.setItem(prefix + listId, value);
      } catch {
        if (value !== null) unsaved.set(listId, value);
      }
    },
    listIds: () => {
      if (!available) return [];
      const ids = new Set(unsaved.keys());
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key?.startsWith(prefix)) ids.add(key.slice(prefix.length));
        }
      } catch {
        // Sin acceso al almacén solo queda lo de esta sesión.
      }
      return [...ids];
    },
  };
}

/** Copia de cada lista en este móvil (ver `list-copy.ts`). */
export const listCopies = deviceStorage(COPY_PREFIX);

// ── Llegar al servidor ──────────────────────────────────────────────────────

/** Cuánto se espera a Clerk para renovar una sesión caducada. */
const RENEW_TIMEOUT_MS = 6_000;

/**
 * La cookie de sesión dura un minuto y la renueva Clerk mientras la app está a
 * la vista. Al volver del bolsillo suele estar caducada, y entonces el servidor
 * contesta como si no hubiera nadie: se renueva y se repite, en vez de renovarla
 * antes de cada toque (que sin cobertura es esperar quince segundos).
 */
async function renewSession(): Promise<boolean> {
  const timeout = new Promise<null>((resolve) => {
    setTimeout(() => resolve(null), RENEW_TIMEOUT_MS);
  });
  try {
    const token = getToken({ skipCache: true });
    // Si gana la espera, que un fallo posterior no quede sin recoger.
    token.catch(() => {});
    return (await Promise.race([token, timeout])) !== null;
  } catch {
    return false;
  }
}

const UNREACHABLE: PostOutcome = { kind: "unreachable" };

function isSyncResponse(data: unknown): data is SyncResponse {
  if (typeof data !== "object" || data === null) return false;
  const { results, at, items } = data as Partial<Record<string, unknown>>;
  return (
    Array.isArray(results) &&
    typeof at === "number" &&
    (items === undefined || Array.isArray(items))
  );
}

async function request(
  body: string,
  hasChanges: boolean,
  signal: AbortSignal,
): Promise<PostOutcome | "signed-out"> {
  const response = await fetch("/api/lista", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
    cache: "no-store",
    credentials: "same-origin",
    // Sin sesión, el proxy manda a la página de entrar. Seguir esa redirección
    // traería su HTML con un 200.
    redirect: "manual",
    // Que el último toque llegue aunque se cierre la app justo después.
    keepalive: hasChanges,
    signal,
  });
  if (response.type === "opaqueredirect" || response.status === 401) {
    return "signed-out";
  }
  /*
    Solo se cree lo que se reconoce. Un 200 con HTML es el portal del wifi del
    súper, y un 404 a secas puede ser un despliegue a medias: tomar el primero
    por un «guardado» o el segundo por un «esa lista no existe» perdería lo que
    está pendiente. Ante la duda, se reintenta.
  */
  const data: unknown = await response.json().catch(() => null);
  if (response.ok) {
    return isSyncResponse(data) ? { kind: "ok", data } : UNREACHABLE;
  }
  const reason = (data as { error?: unknown } | null)?.error;
  if (reason === "missing" || reason === "refused") return { kind: reason };
  return UNREACHABLE;
}

const post: Post = async (payload, { signal }) => {
  const body = JSON.stringify(payload);
  const send = () => request(body, payload.changes.length > 0, signal);
  const first = await send();
  if (first !== "signed-out") return first;
  if (!(await renewSession())) return UNREACHABLE;
  const second = await send();
  return second === "signed-out" ? UNREACHABLE : second;
};

export const listSync = createListSync({
  post,
  storage: deviceStorage(PENDING_PREFIX),
});

// ── Estado para pintarlo ────────────────────────────────────────────────────

const IDLE: SyncStatus = { offline: false, pending: 0 };

/** ¿Hay conexión? ¿Queda algo de esta lista por enviar? */
export function useListSyncStatus(listId: string): SyncStatus {
  return useSyncExternalStore(
    listSync.subscribe,
    () => listSync.status(listId),
    () => IDLE,
  );
}
