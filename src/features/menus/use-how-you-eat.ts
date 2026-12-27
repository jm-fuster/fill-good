"use client";

import { useState } from "react";

/**
 * La primera vez que se le piden platos a la IA, antes se pregunta cómo se come en casa
 * (`HowYouEat`), y al contestar se sigue con lo que se había pedido.
 *
 * `place` es lo que hay delante al pedirlo, como en `useAskConsent`: si se cierra el
 * panel o se pasa a otra cosa, la pregunta se va con él.
 */
export function useHowYouEat(configured: boolean, place = "") {
  const [asked, setAsked] = useState<{
    place: string;
    then: () => void;
  } | null>(null);
  if (asked && asked.place !== place) setAsked(null);

  return {
    asking: asked?.place === place,
    /** Lo hace ya, o en cuanto se conteste. */
    before(then: () => void) {
      if (configured) then();
      else setAsked({ place, then });
    },
    done() {
      setAsked(null);
      asked?.then();
    },
    dismiss: () => setAsked(null),
  };
}
