"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { leavePage } from "@/lib/leave-page";
import { useRefreshPages } from "./use-refresh-pages";

/** Lo que Next da por bueno de una pantalla al ir hacia delante (`staleTimes`). */
const FRESH_MS = 30_000;

/**
 * Salir de la pantalla en la que se está sin dejarla detrás (`lib/leave-page.ts`): después
 * de guardar, con `saved`. Para un enlace está `LeaveLink`.
 *
 * `leaving` no vuelve a `false`: el botón sigue ocupado hasta que llega la otra pantalla.
 */
export function useLeave() {
  const router = useRouter();
  const refreshPages = useRefreshPages();
  const [leaving, setLeaving] = useState(false);
  const openedAt = useRef(0);
  useEffect(() => {
    openedAt.current = Date.now();
  }, []);

  function leave(href: string, { saved = false } = {}) {
    setLeaving(true);
    const wentBack = leavePage(href, (to) => router.replace(to));
    // Al retroceder, Next enseña lo que tenía guardado por viejo que sea. Si se ha estado
    // aquí un rato, otra persona ha podido cambiarlo: se pide por detrás. Al guardar ya lo
    // había olvidado.
    if (wentBack && !saved && Date.now() - openedAt.current > FRESH_MS) {
      window.addEventListener("popstate", () => void refreshPages(), {
        once: true,
      });
    }
  }

  return { leave, leaving };
}
