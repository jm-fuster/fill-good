"use client";

import { useCallback } from "react";
import { useAuth } from "@clerk/nextjs";

import { refreshVisitedPagesAction } from "@/features/shopping-list/actions";

/** La que está en camino, y desde qué pantalla se pidió. */
let asked: { href: string; done: Promise<boolean> } | null = null;

/**
 * Pedir otra vez la pantalla en la que se está, y olvidar lo guardado de las demás.
 * `false` si no se ha podido, y se queda lo que había.
 *
 * Con una acción y no con `router.refresh()`: si le falla la red, Next recarga la página
 * entera, y sin cobertura se cambiaría lo que se está viendo por un aviso.
 */
export function useRefreshPages() {
  const { getToken } = useAuth();

  return useCallback((): Promise<boolean> => {
    // Al retroceder la piden a la vez la flecha (`useLeave`) y la pantalla a la que se
    // llega (`useLivePage`): con una basta.
    const { href } = window.location;
    if (asked?.href === href) return asked.done;

    async function ask() {
      if (!navigator.onLine) return false;
      try {
        // La sesión dura un minuto y puede haber caducado: sin renovarla antes, la
        // petición sale como de alguien que no ha entrado.
        if (!(await getToken())) return false;
        await refreshVisitedPagesAction();
        return true;
      } catch {
        return false;
      }
    }
    const mine = { href, done: ask() };
    asked = mine;
    void mine.done.then(() => {
      if (asked === mine) asked = null;
    });
    return mine.done;
  }, [getToken]);
}
