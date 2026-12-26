"use client";

import { useTransition } from "react";
import { BookmarkPlus } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { safeAction } from "@/lib/action-error";
import { vibrateTick } from "@/lib/haptics";
import { SEASON_LABELS } from "../constants";
import type { Dish } from "../cookable";
import { savePackRecipeAction } from "../cookable-actions";
import type { PackRecipe } from "../recipe-book";

/** Lo que comparten la tarjeta y la ficha de una de las recetas de la app. */

/** De qué temporada es y qué dieta sigue. Nada, si es de todo el año y lleva de todo. */
export function PackBadges({ recipe }: { recipe: PackRecipe }) {
  const diet = recipe.vegan
    ? "Vegano"
    : recipe.vegetarian
      ? "Vegetariano"
      : null;
  return (
    <>
      {recipe.seasons
        .filter((s) => s !== "all")
        .map((s) => (
          <Badge key={s} variant="outline">
            {SEASON_LABELS[s] ?? s}
          </Badge>
        ))}
      {diet ? <Badge variant="secondary">{diet}</Badge> : null}
      {recipe.glutenFree ? <Badge variant="secondary">Sin gluten</Badge> : null}
    </>
  );
}

/**
 * Guardarla en «Mis recetas». Al volver la pantalla ya es una receta de la casa, así que
 * el botón se va él solo.
 */
export function SaveRecipeButton({
  dish,
  className,
}: {
  dish: Dish;
  className?: string;
}) {
  const [saving, startSaving] = useTransition();

  function save() {
    vibrateTick();
    startSaving(async () => {
      const r = await safeAction(
        savePackRecipeAction(dish.ref.id),
        "No se pudo guardar la receta.",
      );
      if (r.error) {
        toast.error(r.error);
        return;
      }
      toast.success(
        r.already ? "Ya la tenías guardada" : "Guardada en tus recetas",
      );
    });
  }

  return (
    <Button
      type="button"
      variant="outline"
      onClick={save}
      loading={saving}
      className={className}
    >
      <BookmarkPlus aria-hidden />
      <span>
        Guardar en mis recetas
        <span className="sr-only">: {dish.name}</span>
      </span>
    </Button>
  );
}
