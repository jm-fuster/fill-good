"use client";

import { useEffect, useState } from "react";

import { createHealScheduler } from "./list-sync";

/**
 * `createHealScheduler` atado a un componente. Lo usa el contador de la barra de
 * navegación; la lista lleva el suyo dentro (`list-store.ts`).
 */
export function useCoalescedHeal(
  run: () => Promise<void>,
): (delay?: number) => void {
  const [scheduler] = useState(createHealScheduler);

  // La lectura del render más reciente, sin rehacer el agrupador (ni la
  // suscripción que lo usa) en cada render.
  useEffect(() => {
    scheduler.setRun(run);
  });

  // `resume` y no solo `dispose`: en desarrollo React monta, desmonta y vuelve a
  // montar, y sin esto el agrupador se quedaría apagado para siempre.
  useEffect(() => {
    scheduler.resume();
    return () => scheduler.dispose();
  }, [scheduler]);

  return scheduler.schedule;
}
