"use client";

import { useSyncExternalStore } from "react";

import { fetchWithSession } from "@/lib/fetch-with-session";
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

const post: Post = async (payload, { signal }) => {
  const response = await fetchWithSession("/api/lista", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
    // Que el último toque llegue aunque se cierre la app justo después.
    keepalive: payload.changes.length > 0,
    signal,
  });
  if (!response) return UNREACHABLE;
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
