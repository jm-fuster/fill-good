"use client";

import { useEffect, useEffectEvent, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { actionErrorMessage } from "@/lib/action-error";
import { fetchWithSession } from "@/lib/fetch-with-session";
import { getRecipeCookingAction, type RecipeStepsState } from "./actions";
import type { RecipeCooking } from "./queries";

/**
 * Pedirle a la IA los pasos de una receta que no los tiene, y enterarse de que han
 * llegado. Lo usan la ficha de un plato (Hoy y «Qué puedes cocinar») y su panel en
 * Menús.
 *
 * Qué se está escribiendo se sabe aquí y no en el panel que lo pide: puede tardar
 * medio minuto y nadie espera mirando. Quien cierra la ficha, o se va a otra
 * pantalla, la encuentra al volver escribiéndose, y no con el botón otra vez
 * entero: serían dos peticiones de una cuota que da veinte al día para todos.
 */

/** Algo más que el plazo del servidor (`RECIPE_DEADLINE_MS`), que se rinde antes. */
const WRITING_TIMEOUT_MS = 60_000;
/** Tras un corte: cada cuánto se mira si ya están, y cuánto se espera a saberlo. */
const LOOK_EVERY_MS = 3_000;
const LOOK_TIMEOUT_MS = 8_000;
/** Lo que se mira como poco: al desbloquear el móvil, la wifi tarda en volver. */
const LOOK_AT_LEAST_MS = 10_000;

type Arrival = (recipeId: string, recipe: RecipeCooking) => void;

const writing = new Set<string>();
const changes = new Set<() => void>();
const arrivals = new Set<Arrival>();

function setWriting(recipeId: string, on: boolean) {
  if (on) writing.add(recipeId);
  else writing.delete(recipeId);
  for (const notify of changes) notify();
}

function subscribe(notify: () => void) {
  changes.add(notify);
  return () => {
    changes.delete(notify);
  };
}

const wait = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

/** La receta, si ya tiene los pasos guardados. */
async function findWritten(recipeId: string): Promise<RecipeCooking | null> {
  const found = await Promise.race([
    getRecipeCookingAction(recipeId).catch(() => null),
    wait(LOOK_TIMEOUT_MS),
  ]);
  return found?.recipe?.steps.length ? found.recipe : null;
}

async function requestSteps(dish: {
  id: string;
  name: string;
}): Promise<RecipeStepsState> {
  const startedAt = Date.now();
  let received = false;
  try {
    const response = await fetchWithSession(`/api/recetas/${dish.id}/pasos`, {
      method: "POST",
      signal: AbortSignal.timeout(WRITING_TIMEOUT_MS),
    });
    if (!response?.ok) {
      throw new Error(`Los pasos no han llegado: ${response?.status ?? "sin sesión"}`);
    }
    // La respuesta empieza a llegar al recibir la petición, y los pasos, al acabar.
    received = true;
    return (await response.json()) as RecipeStepsState;
  } catch (err) {
    /*
      Se ha cortado la espera, no la escritura: el servidor sigue con lo suyo. Pasa
      con solo bloquear el móvil o cambiar de wifi, así que mientras aún puedan
      llegar se va mirando si ya están. Si la petición no le llegó, con mirar una vez
      basta: nadie los está escribiendo.
    */
    const giveUpAt = received
      ? Math.max(startedAt + WRITING_TIMEOUT_MS, Date.now() + LOOK_AT_LEAST_MS)
      : startedAt;
    for (;;) {
      const recipe = await findWritten(dish.id);
      if (recipe) return { recipe };
      if (Date.now() + LOOK_EVERY_MS > giveUpAt) break;
      await wait(LOOK_EVERY_MS);
    }
    return {
      error: actionErrorMessage(
        `No se pudieron escribir los pasos de «${dish.name}».`,
        err,
      ),
    };
  }
}

/** Pide los pasos y cuenta cómo ha ido. Lo que no resuelve es la falta de permiso. */
export function useWriteSteps() {
  const router = useRouter();

  return async (dish: {
    id: string;
    name: string;
  }): Promise<{ needsAiConsent: boolean }> => {
    if (writing.has(dish.id)) return { needsAiConsent: false };
    setWriting(dish.id, true);
    const { error, needsAiConsent, already, recipe } = await requestSteps(dish);
    const written = recipe !== undefined && recipe.steps.length > 0;
    if (written) for (const arrived of arrivals) arrived(dish.id, recipe);
    setWriting(dish.id, false);
    if (needsAiConsent) return { needsAiConsent };

    // Con el nombre, también en los errores: la ficha puede estar ya cerrada, o
    // haber otra abierta.
    if (error) toast.error(error);
    else if (already) toast.info(`«${dish.name}» ya tenía los pasos escritos`);
    else toast.success(`Ya tienes los pasos de «${dish.name}»`);

    // La pantalla en la que se esté ahora, que puede no ser la que los pidió.
    if (written) router.refresh();
    return { needsAiConsent: false };
  };
}

/**
 * ¿Se están escribiendo los pasos de esta receta? Cuando llegan, `onWritten` recibe
 * la receta como ha quedado guardada, los pidiera quien los pidiera.
 */
export function useStepsBeingWritten(
  recipeId: string | null,
  onWritten: (recipe: RecipeCooking) => void,
): boolean {
  const arrived = useEffectEvent<Arrival>((id, recipe) => {
    if (id === recipeId) onWritten(recipe);
  });
  useEffect(() => {
    const listener: Arrival = (id, recipe) => arrived(id, recipe);
    arrivals.add(listener);
    return () => {
      arrivals.delete(listener);
    };
  }, []);

  return useSyncExternalStore(
    subscribe,
    () => recipeId !== null && writing.has(recipeId),
    () => false,
  );
}
