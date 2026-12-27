"use client";

import { useLivePage } from "@/hooks/use-live-page";
import type { SharedData } from "@/lib/home-changes";

/**
 * Va en las pantallas que enseñan la despensa o el menú, que los cambian varias personas:
 * las vuelve a pedir cuando lo que se ve puede haberse quedado atrás. No pinta nada.
 *
 * No va en las que se escriben (una receta, un ticket) ni en la lista, que se sincroniza
 * por su cuenta fila a fila.
 */
export function LivePage(props: {
  /** `nowMs()` ANTES de la primera consulta de la página. */
  loadedAt: number;
  shows: SharedData[];
  hasStepper?: boolean;
}) {
  useLivePage(props);
  return null;
}
