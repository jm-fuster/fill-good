"use client";

import { useEffect, useEffectEvent, useRef } from "react";

import { lastQuantityChange } from "@/features/inventory/quantity-store";
import {
  createFreshPage,
  holdPage,
  isPageHeld,
  onPageFree,
  seenFor,
  STALE_MS,
} from "@/lib/fresh-page";
import { useRefreshPages } from "./use-refresh-pages";

/** Lo que enseña una pantalla y puede cambiar otra persona de la casa. */
export type SharedData = "pantry" | "menu";

/** Con el dedo, el ratón, el teclado o un lector de pantalla. */
const TOUCHES = [
  "pointerdown",
  "pointermove",
  "click",
  "keydown",
  "input",
  "focusin",
  "scroll",
] as const;

/**
 * La pantalla se pone al día sola: al volver a la app tras un rato, al llegar a ella con
 * lo que Next tenía guardado de hace un rato, o de antes de tocar una cantidad en el
 * inventario, que no revalida nada. Cuándo sí y cuándo no, en `lib/fresh-page.ts`.
 */
export function useLivePage({
  loadedAt,
  shows,
  hasStepper = false,
  isOutdated,
}: {
  /** Instante del servidor (ms) de ANTES de leer nada de lo que enseña. */
  loadedAt: number;
  shows: readonly SharedData[];
  /**
   * Tiene el «+» y el «−». Lo que se toca en ella ya se ve, y pedirla por eso movería las
   * filas un momento después; solo cuenta al llegar de otra y al volver a la app.
   */
  hasStepper?: boolean;
  /**
   * Algo más por lo que ya no vale. Se mira al entrar y al volver, y no con cada
   * respuesta: si depende del reloj del móvil y está mal puesto, no pararía de pedirse.
   */
  isOutdated?: () => boolean;
}) {
  const refresh = useEffectEvent(useRefreshPages());
  const lastChange = useEffectEvent(() =>
    shows.includes("pantry") && !hasStepper ? lastQuantityChange() : 0,
  );
  const outdated = useEffectEvent(
    () =>
      isOutdated?.() || (hasStepper && lastQuantityChange() > loadedAt) || false,
  );
  const seenAt = useEffectEvent(() => seenFor(loadedAt, Date.now()));
  const page = useRef<ReturnType<typeof createFreshPage> | null>(null);

  useEffect(() => {
    const live = createFreshPage({
      refresh: () => refresh(),
      lastChange: () => lastChange(),
      isFree: () =>
        document.visibilityState === "visible" &&
        navigator.onLine &&
        !isPageHeld(),
      now: () => performance.now(),
      later: (fn, ms) => {
        const timer = setTimeout(fn, ms);
        return () => clearTimeout(timer);
      },
    });
    page.current = live;

    let hiddenAt =
      document.visibilityState === "hidden" ? Date.now() : null;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        return;
      }
      const away = hiddenAt === null ? 0 : Date.now() - hiddenAt;
      hiddenAt = null;
      if (away > STALE_MS || outdated()) live.doubt();
      else live.look();
    };
    const onOnline = () => live.look();
    const onTouch = () => live.touched();
    // Cerrar un panel también es tocar: con «atrás» no hay ningún otro aviso.
    const stopWaiting = onPageFree(() => {
      live.touched();
      live.look();
    });
    const touch = { capture: true, passive: true };
    for (const type of TOUCHES) document.addEventListener(type, onTouch, touch);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", onOnline);

    if (seenAt() > STALE_MS || outdated()) live.doubt();

    return () => {
      live.stop();
      page.current = null;
      stopWaiting();
      for (const type of TOUCHES) {
        document.removeEventListener(type, onTouch, touch);
      }
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", onOnline);
    };
  }, []);

  useEffect(() => {
    // La que llega de nuevas empieza a contar aquí.
    seenFor(loadedAt, Date.now());
    page.current?.loaded(loadedAt);
  }, [loadedAt]);
}

/** Mientras haya algo a medias que se perdería, la pantalla no se vuelve a pedir. */
export function useHoldPage(busy: boolean) {
  useEffect(() => {
    if (busy) return holdPage();
  }, [busy]);
}
