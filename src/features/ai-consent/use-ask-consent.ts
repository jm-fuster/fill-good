"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { AI_CONSENT_REQUIRED_ERROR } from "./version";

/**
 * Pedirle algo a la IA y, si falta el permiso, pedirlo en ese momento. Al darlo se
 * repite lo que se había pedido.
 *
 * Mientras `asking`, quien lo usa enseña el aviso: `AiConsentModal` si se está en una
 * página, `AiConsentView` si ya hay un panel abierto.
 *
 * `place` es lo que hay delante al pedirlo. La negativa tarda un momento, porque el
 * permiso se le pregunta a Clerk; si para entonces se ha cerrado el panel o se está en
 * otra cosa, no se pone el aviso encima y sale un mensaje que dice dónde darlo.
 */
export function useAskConsent(place = "") {
  const [refused, setRefused] = useState<{
    place: string;
    retry: () => void;
  } | null>(null);
  // Cerrar el panel también es decir que no: al abrirlo otra vez no puede seguir ahí.
  if (refused && refused.place !== place) setRefused(null);

  const here = useRef<string | null>(null);
  useEffect(() => {
    here.current = place;
    return () => {
      here.current = null;
    };
  }, [place]);

  async function run(request: () => Promise<{ needsAiConsent?: boolean }>) {
    const { needsAiConsent } = await request();
    if (!needsAiConsent) return;
    if (here.current === place) {
      setRefused({ place, retry: () => void run(request) });
    } else {
      toast.error(AI_CONSENT_REQUIRED_ERROR);
    }
  }

  return {
    run,
    asking: refused?.place === place,
    accept: () => {
      setRefused(null);
      refused?.retry();
    },
    dismiss: () => setRefused(null),
  };
}
