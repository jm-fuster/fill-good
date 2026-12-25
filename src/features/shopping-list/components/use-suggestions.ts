"use client";

import { useState } from "react";
import { toast } from "sonner";

import { safeAction } from "@/lib/action-error";
import { dismissSuggestionAction, restoreSuggestionAction } from "../actions";
import type { Suggestion } from "../queries";

/**
 * Lo que «te puede faltar» y quitarlo de en medio. Lo comparten la lista y Hoy.
 *
 * El servidor manda también las sugerencias de lo que ya está en la lista: así,
 * al quitar uno de esos productos, vuelve a ofrecerse sin tener que preguntar.
 */
export function useSuggestions(
  suggestions: Suggestion[],
  onListProductIds: ReadonlySet<string>,
) {
  // Descartadas en esta sesión: se ocultan al instante y el servidor las silencia
  // un mes. Al llegar el refresh ya no vienen, así que el set solo cubre la
  // ventana entre el clic y la respuesta.
  const [dismissedIds, setDismissedIds] = useState<ReadonlySet<string>>(
    new Set(),
  );

  const bringBack = (productId: string) =>
    setDismissedIds((prev) => {
      const next = new Set(prev);
      next.delete(productId);
      return next;
    });

  // Descartar una sugerencia: la silencia un mes en todo el hogar. Con
  // "Deshacer", porque es un clic pequeño junto al de añadir y equivocarse aquí
  // significaría no volver a ver ese producto sugerido en un mes.
  function dismiss(s: Suggestion) {
    setDismissedIds((prev) => new Set(prev).add(s.productId));
    // `safeAction`: sin red, el rechazo llega como `{ error }` y revierte aquí
    // mismo; antes se perdía y la sugerencia quedaba oculta sin silenciarse.
    safeAction(
      dismissSuggestionAction(s.productId),
      "No se pudo descartar la sugerencia.",
    ).then((r) => {
      if (r?.error) {
        bringBack(s.productId);
        toast.error(r.error);
        return;
      }
      toast(`${s.name} descartado`, {
        duration: 5000,
        action: {
          label: "Deshacer",
          onClick: () => {
            bringBack(s.productId);
            safeAction(
              restoreSuggestionAction(s.productId),
              "No se pudo recuperar la sugerencia.",
            ).then((res) => {
              if (res?.error) toast.error(res.error);
            });
          },
        },
      });
    });
  }

  return {
    suggestions: suggestions.filter(
      (s) => !onListProductIds.has(s.productId) && !dismissedIds.has(s.productId),
    ),
    dismiss,
  };
}
