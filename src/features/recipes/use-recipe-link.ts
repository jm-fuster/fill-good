"use client";

import { useEffect, useEffectEvent, useState } from "react";

import type { PageFailure } from "@/lib/fetch-page";
import { fetchWithSession } from "@/lib/fetch-with-session";
import type { RecipePage } from "./read-recipe-page";

export type LinkFailure =
  | PageFailure
  /** La página está, pero no hay ninguna receta en ella. */
  | "no-recipe"
  /** No se ha podido preguntar. */
  | "offline";

/** Lo que contesta `/api/recetas/enlace`. */
export type LinkAnswer = { recipe: RecipePage; url: string } | { error: LinkFailure };

export type RecipeLink = {
  url: string;
  /** Dónde se ha pegado, que es donde se dice cómo va. */
  place: "name" | "ingredients";
  /** Por qué no se ha podido leer, si ya se sabe. */
  failure: LinkFailure | null;
};

/** Algo más de lo que se da la ruta. */
const PATIENCE_MS = 25_000;

async function askFor(url: string, signal: AbortSignal): Promise<LinkAnswer> {
  try {
    const response = await fetchWithSession("/api/recetas/enlace", {
      method: "POST",
      body: url,
      signal,
    });
    return response?.ok
      ? ((await response.json()) as LinkAnswer)
      : { error: "offline" };
  } catch {
    return { error: "offline" };
  }
}

/**
 * Lee la receta que hay en un enlace. Si se pega otro o se sale de la pantalla, la que
 * venía de camino se descarta.
 *
 * @param onRead Recibe la receta, con el formulario como esté entonces y no como estaba al
 *   pegar. Devuelve `false` si no trae nada que falte.
 */
export function useRecipeLink(
  onRead: (answer: { recipe: RecipePage; url: string }) => boolean,
) {
  const [link, setLink] = useState<RecipeLink | null>(null);

  const receive = useEffectEvent((asked: RecipeLink, answer: LinkAnswer) => {
    if ("error" in answer) setLink({ ...asked, failure: answer.error });
    else setLink(onRead(answer) ? null : { ...asked, failure: "no-recipe" });
  });

  useEffect(() => {
    if (!link || link.failure) return;
    let isCurrent = true;
    const stop = new AbortController();
    const limit = setTimeout(() => stop.abort(), PATIENCE_MS);
    void askFor(link.url, stop.signal).then((answer) => {
      if (isCurrent) receive(link, answer);
    });
    return () => {
      isCurrent = false;
      clearTimeout(limit);
      stop.abort();
    };
  }, [link]);

  return {
    link,
    isReading: link !== null && link.failure === null,
    read: (url: string, place: RecipeLink["place"]) =>
      setLink({ url, place, failure: null }),
    forget: () => setLink(null),
  };
}
