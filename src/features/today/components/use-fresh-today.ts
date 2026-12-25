"use client";

import { useEffect, useRef } from "react";
import { useAuth } from "@clerk/nextjs";

import { quantitiesChangedSince } from "@/features/inventory/quantity-store";
import { currentMealSlot } from "@/features/menus/slots";
import { refreshVisitedPagesAction } from "@/features/shopping-list/actions";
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
 *
 * Con una acción y no con `router.refresh()`: si le falla la red, Next recarga la
 * página entera, y sin cobertura la guardada volvería a pedir lo mismo sin parar.
 */
export function useFreshToday({
  today,
  slot,
  loadedAt,
}: Pick<TodayOverview, "today" | "slot" | "loadedAt">) {
  const { getToken } = useAuth();
  const entered = useRef(false);

  useEffect(() => {
    let hiddenAt: number | null = null;
    const outdated = () =>
      today !== todayLocalISO() ||
      slot !== currentMealSlot() ||
      quantitiesChangedSince(loadedAt);

    async function refresh() {
      if (!navigator.onLine) return;
      try {
        // La sesión dura un minuto y al volver ya ha caducado: sin renovarla
        // antes, la petición sale como de alguien que no ha entrado.
        if (await getToken()) await refreshVisitedPagesAction();
      } catch {
        // Se queda lo que había.
      }
    }

    function onVisibility() {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        return;
      }
      const away = hiddenAt === null ? 0 : Date.now() - hiddenAt;
      hiddenAt = null;
      if (away > AWAY_MS || outdated()) refresh();
    }

    // Una vez, y no con cada respuesta: con el reloj del móvil mal puesto parecería
    // vieja siempre, y no pararía de pedirla.
    if (!entered.current) {
      entered.current = true;
      if (outdated()) refresh();
    }
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [getToken, today, slot, loadedAt]);
}
