"use client";

import { useCallback } from "react";
import { useAuth } from "@clerk/nextjs";

import { refreshVisitedPagesAction } from "@/features/shopping-list/actions";

/**
 * Pedir otra vez la pantalla en la que se está, y olvidar lo guardado de las demás.
 *
 * Con una acción y no con `router.refresh()`: si le falla la red, Next recarga la página
 * entera, y sin cobertura se cambiaría lo que se está viendo por un aviso.
 */
export function useRefreshPages() {
  const { getToken } = useAuth();

  return useCallback(async () => {
    if (!navigator.onLine) return;
    try {
      // La sesión dura un minuto y puede haber caducado: sin renovarla antes, la petición
      // sale como de alguien que no ha entrado.
      if (await getToken()) await refreshVisitedPagesAction();
    } catch {
      // Se queda lo que había.
    }
  }, [getToken]);
}
