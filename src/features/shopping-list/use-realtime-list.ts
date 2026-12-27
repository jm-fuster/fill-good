"use client";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/supabase/types";
import {
  useRealtimeChannel,
  type ChangePayload,
  type DesyncReason,
} from "@/lib/supabase/use-realtime-channel";
import type { ListDelta, ListItemRealtimeRow } from "./list-sync";

/**
 * Suscribe a los cambios de la lista y ENTREGA CADA CAMBIO (`onDelta`), en vez
 * de usarlo como timbre para recargar la página entera.
 *
 * Recargar la ruta por cada evento era lo que hacía que la lista fuera a
 * tirones: cada toque de cualquiera de los dos móviles disparaba un render
 * completo de `/lista` (sugerencias, catálogo, pasillos, tiendas…) y varias
 * respuestas en vuelo a la vez, que llegaban desordenadas. Con el cambio suelto,
 * lo que otro miembro toca se aplica en memoria: sin viaje al servidor y sin
 * posibilidad de que una respuesta rezagada pise lo nuevo.
 *
 * `onDesync` avisa de los momentos en los que puede haberse perdido algún
 * evento, para que quien lo use relea la lista una vez.
 */
type Handlers = {
  onDelta?: (delta: ListDelta) => void;
  onDesync?: (reason: DesyncReason) => void;
  /**
   * Distingue suscripciones que conviven para la misma lista (el badge de la
   * navbar y la vista de `/lista`), para que Supabase no las trate como el
   * mismo canal.
   */
  channelKey?: string;
};

function toDelta(payload: ChangePayload): ListDelta | null {
  if (payload.eventType === "DELETE") {
    // De un borrado solo llega la clave. Y llega porque la tabla tiene `replica
    // identity full`: sin ella, el filtro por lista no podría casar.
    const id = payload.old?.id;
    return typeof id === "string" ? { type: "delete", id } : null;
  }
  const row = payload.new as unknown as ListItemRealtimeRow | undefined;
  if (!row || typeof row.id !== "string") return null;
  return {
    type: payload.eventType === "INSERT" ? "insert" : "update",
    id: row.id,
    row,
  };
}

export function useRealtimeList(
  listId: string,
  client: SupabaseClient<Database> | null,
  { onDelta, onDesync, channelKey = "view" }: Handlers = {},
) {
  useRealtimeChannel({
    client,
    topic: listId && `shopping-list-${channelKey}-${listId}`,
    changes: [
      { table: "shopping_list_items", filter: `list_id=eq.${listId}` },
    ],
    onChange: (payload) => {
      const delta = toDelta(payload);
      if (delta) onDelta?.(delta);
    },
    onDesync,
  });
}
