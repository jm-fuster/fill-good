"use client";

import { useEffect, useRef } from "react";

import { quantitiesChangedSince } from "@/features/inventory/quantity-store";
import { currentMealSlot } from "@/features/menus/slots";
import { useRefreshPages } from "@/hooks/use-refresh-pages";
import { todayLocalISO } from "@/lib/dates";
import type { TodayOverview } from "../queries";

/** Fuera de la app este rato, la otra persona ha podido cambiar algo. */
const AWAY_MS = 5 * 60_000;

/**
 * Hoy caduca sola. La app instalada no se cierra: se queda en segundo plano y
 * vuelve a la mañana siguiente con la cena de ayer. Aquí se vuelve a pedir cuando
 * ha cambiado el día o la comida que toca, o se lleva un rato fuera; y al entrar,
 * si Next la tenía guardada de antes de tocar una cantidad en el inventario, que
 * no revalida nada.
 */
export function useFreshToday({
  today,
  slot,
  loadedAt,
}: Pick<TodayOverview, "today" | "slot" | "loadedAt">) {
  const refresh = useRefreshPages();
  const entered = useRef(false);

  useEffect(() => {
    let hiddenAt: number | null = null;
    const outdated = () =>
      today !== todayLocalISO() ||
      slot !== currentMealSlot() ||
      quantitiesChangedSince(loadedAt);

    function onVisibility() {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        return;
      }
      const away = hiddenAt === null ? 0 : Date.now() - hiddenAt;
      hiddenAt = null;
      if (away > AWAY_MS || outdated()) void refresh();
    }

    // Una vez, y no con cada respuesta: con el reloj del móvil mal puesto parecería
    // vieja siempre, y no pararía de pedirla.
    if (!entered.current) {
      entered.current = true;
      if (outdated()) void refresh();
    }
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [refresh, today, slot, loadedAt]);
}
