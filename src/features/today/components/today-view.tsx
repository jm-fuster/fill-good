"use client";

import { useCallback } from "react";

import { usePublishListCount } from "@/components/layout/nav-list-count";
import {
  addToList,
  removeFromList,
} from "@/features/shopping-list/components/change-list";
import { ListSyncNotice } from "@/features/shopping-list/components/list-sync-notice";
import type { ListStore } from "@/features/shopping-list/list-store";
import type { ListItemRealtimeRow } from "@/features/shopping-list/list-sync";
import type { ListItem } from "@/features/shopping-list/queries";
import { itemFromRow } from "@/features/shopping-list/quick-add";
import { useSyncedList } from "@/features/shopping-list/use-synced-list";
import { currentMealSlot } from "@/features/menus/slots";
import { useLivePage } from "@/hooks/use-live-page";
import { todayLocalISO } from "@/lib/dates";
import { normalizeName } from "@/lib/normalize";
import type { TodayOverview } from "../queries";
import { TodayList, TodayListError } from "./today-list";
import { TodayMenu } from "./today-menu";
import { TodaySpend, type Restock } from "./today-spend";
import { useSpend } from "./use-spend";

/** La lista viva: la misma que la de `/lista`, con sus mismas reglas. */
type LiveList = { items: ListItem[]; list: ListStore<ListItem> };

/**
 * Hoy: qué se come, qué conviene gastar y qué falta por comprar. No guarda nada
 * propio, es una vista del menú, del inventario y de la lista; por eso cada bloque
 * lleva a su pantalla y aquí solo está lo que se resuelve a un toque.
 */
export function TodayView(page: TodayOverview) {
  const { list, loadedAt, today, slot } = page;
  useLivePage({
    loadedAt,
    shows: ["pantry", "menu"],
    // La app instalada no se cierra: se queda en segundo plano y vuelve a la mañana
    // siguiente con la cena de ayer.
    isOutdated: () => today !== todayLocalISO() || slot !== currentMealSlot(),
  });
  // `key` por lista: al cambiar de hogar es otra (ver `useSyncedList`).
  return list ? (
    <WithList key={list.id} page={page} listId={list.id} items={list.items} />
  ) : (
    <Blocks page={page} live={null} />
  );
}

function WithList({
  page,
  listId,
  items,
}: {
  page: TodayOverview;
  listId: string;
  items: ListItem[];
}) {
  const { catalog, loadedAt } = page;
  const toItem = useCallback(
    // Sin los pasillos, que aquí no se enseñan: la copia que se guarda en el móvil
    // tampoco los lleva, así que `/lista` los pone por su cuenta.
    (row: ListItemRealtimeRow): ListItem => itemFromRow(row, catalog, []),
    [catalog],
  );
  const live = useSyncedList<ListItem>({
    listId,
    view: "lista",
    initialItems: items,
    loadedAt,
    toItem,
  });
  usePublishListCount(live.items.filter((i) => !i.isChecked).length);

  return (
    <>
      <Blocks page={page} live={live} />
      {/* Donde lo pone `/lista`: abajo en el móvil y, en escritorio, a la altura
          del título. */}
      <ListSyncNotice
        listId={listId}
        className="md:top-16 md:max-w-none md:px-8"
        bottomClass="bottom-fab md:bottom-auto"
      />
    </>
  );
}

function Blocks({
  page,
  live,
}: {
  page: TodayOverview;
  /** null si la lista no se pudo cargar. */
  live: LiveList | null;
}) {
  const { today, catalog } = page;
  const spend = useSpend(page.spend, today);

  const onList = live && {
    productIds: new Set(live.items.flatMap((i) => i.productId ?? [])),
    names: new Set(live.items.map((i) => normalizeName(i.name))),
  };
  const restock: Restock | null = live && {
    lineOf: (item) => live.items.find((i) => i.productId === item.productId),
    toggle: (item) => {
      const line = live.items.find((i) => i.productId === item.productId);
      if (line) return removeFromList(live.list, line.id);
      addToList(live.list, catalog, {
        kind: "product",
        productId: item.productId,
        name: item.name,
        quantity: null,
        unit: null,
      });
    },
  };

  return (
    <div className="flex flex-col gap-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-8">
      <div className="flex min-w-0 flex-col gap-4">
        <TodayMenu
          dishes={page.dishes}
          plan={page.plan}
          ideas={page.ideas}
          slot={page.slot}
          pantryEmpty={page.pantryEmpty}
          markHref={page.markHref}
          staleness={page.staleness}
          onList={onList}
        />
        <TodaySpend spend={spend} restock={restock} />
      </div>
      {live ? (
        <TodayList
          // De un día para otro, lo apuntado aquí deja de estar «recién apuntado».
          key={today}
          items={live.items}
          list={live.list}
          finishedProductIds={spend.finishedProductIds}
          suggestions={page.suggestions}
          stock={page.stock}
          catalog={catalog}
        />
      ) : (
        <TodayListError />
      )}
    </div>
  );
}
