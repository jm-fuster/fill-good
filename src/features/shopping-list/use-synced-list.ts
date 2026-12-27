"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

import { useSupabaseBrowser } from "@/lib/supabase/client";
import { createListStore, type ListStore } from "./list-store";
import type { ListItemRealtimeRow, SyncedItem } from "./list-sync";
import type { ListView } from "./outbox";
import { listCopies, listSync } from "./sync-client";
import { useRealtimeList } from "./use-realtime-list";

/**
 * La lista de una pantalla: lo que se ve y las formas de tocarlo. Las reglas
 * están en `list-store.ts`; aquí solo se atan a React y a Realtime.
 *
 * Quien la use debe llevar `key={listId}`: el almacén se crea una vez, y al
 * cambiar de hogar la lista es otra.
 */
export function useSyncedList<T extends SyncedItem>({
  listId,
  view,
  initialItems,
  loadedAt,
  toItem,
  checkedLast,
}: {
  listId: string;
  view: ListView;
  /** Los artículos que trae la página. */
  initialItems: T[];
  /** Hora del servidor ANTES de leerlos (ms). */
  loadedAt: number;
  /** Pinta una fila de la que solo se conocen sus columnas. */
  toItem: (row: ListItemRealtimeRow) => T;
  /** Ver `sortSyncedItems`. */
  checkedLast?: boolean;
}): { items: T[]; list: ListStore<T> } {
  const [list] = useState(() =>
    createListStore<T>({
      listId,
      view,
      sync: listSync,
      copies: listCopies,
      payload: initialItems,
      loadedAt,
      toItem,
      checkedLast,
    }),
  );
  const items = useSyncExternalStore(
    list.subscribe,
    list.items,
    list.serverItems,
  );

  useEffect(() => list.setToItem(toItem), [list, toItem]);
  useEffect(() => list.open(), [list]);
  // Las Server Actions que revalidan `/lista` (el editor de un artículo, los
  // pasillos, finalizar la compra) devuelven la página entera con la respuesta.
  useEffect(
    () => list.receive(initialItems, loadedAt),
    [list, initialItems, loadedAt],
  );

  // Al volver la red hay que releer, aunque no quede nada por enviar: es lo que
  // apaga el aviso de «sin conexión» y trae lo que haya hecho el otro móvil.
  useEffect(() => {
    const onOnline = () => list.heal(0);
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [list]);

  useRealtimeList(listId, useSupabaseBrowser(), {
    onDelta: list.onDelta,
    onDesync: () => list.heal(0),
  });

  return { items, list };
}
