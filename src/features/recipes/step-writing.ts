"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { actionErrorMessage } from "@/lib/action-error";
import { createAiRequests } from "@/lib/ai-requests";
import type { RecipeStepsState } from "./actions";
import type { RecipeCooking } from "./queries";

/**
 * Pedirle a la IA los pasos de una receta que no los tiene, y enterarse de que han
 * llegado. Lo usan la ficha de un plato (en Hoy, «Qué puedes cocinar» y «Mis recetas») y
 * su panel en Menús.
 */

/** Algo más que el plazo del servidor (`RECIPE_DEADLINE_MS`), que se rinde antes. */
const PATIENCE_MS = 60_000;

/** Por receta. */
const { ask, useOpen, useArrival } = createAiRequests<RecipeStepsState>();

/** Pide los pasos y cuenta cómo ha ido. Lo que no resuelve es la falta de permiso. */
export function useWriteSteps() {
  const router = useRouter();

  return async (dish: {
    id: string;
    name: string;
  }): Promise<{ needsAiConsent: boolean }> => {
    const written = await ask(dish.id, `/api/recetas/${dish.id}/pasos`, {
      patienceMs: PATIENCE_MS,
      lost: (err) => ({
        error: actionErrorMessage(
          `No se pudieron escribir los pasos de «${dish.name}».`,
          err,
        ),
      }),
    });
    if (!written) return { needsAiConsent: false };
    const { error, needsAiConsent, already, recipe } = written.answer;
    if (needsAiConsent) return { needsAiConsent };

    // Con el nombre, también en los errores: la ficha puede estar ya cerrada, o
    // haber otra abierta.
    if (error) toast.error(error);
    else if (already) toast.info(`«${dish.name}» ya tenía los pasos escritos`);
    else toast.success(`Ya tienes los pasos de «${dish.name}»`);

    // La pantalla en la que se esté ahora, que puede no ser la que los pidió.
    if (recipe?.steps.length) router.refresh();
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
  useArrival((id, { recipe }) => {
    if (id === recipeId && recipe?.steps.length) onWritten(recipe);
  });
  const open = useOpen();
  return recipeId !== null && open.has(recipeId);
}
