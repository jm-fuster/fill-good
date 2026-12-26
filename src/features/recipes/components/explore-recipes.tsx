"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Compass } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { keepFocusIn } from "@/hooks/use-focus-return";
import { cn } from "@/lib/utils";
import type { PackRecipe } from "../recipe-book";
import { SEASON_LABELS } from "../constants";
import { PackBadges, SaveRecipeButton } from "./pack-recipe";

/** Lo que se pide en los desplegables de esta sección. */
export type PackFilters = {
  season: "all" | "winter" | "summer";
  diet: "all" | "vegetarian" | "vegan" | "gluten_free";
};

const NO_FILTERS: PackFilters = { season: "all", diet: "all" };

const DIET_LABELS: Record<PackFilters["diet"], string> = {
  all: "Cualquiera",
  vegetarian: "Vegetariano",
  vegan: "Vegano",
  gluten_free: "Sin gluten",
};

/** Si una receta pasa los desplegables. Con `null`, nadie los ha tocado. */
export function fitsFilters(
  recipe: PackRecipe,
  filters: PackFilters | null,
): boolean {
  const { season, diet } = filters ?? NO_FILTERS;
  if (
    season !== "all" &&
    !recipe.seasons.includes(season) &&
    !recipe.seasons.includes("all")
  ) {
    return false;
  }
  if (diet === "vegetarian") return recipe.vegetarian;
  if (diet === "vegan") return recipe.vegan;
  if (diet === "gluten_free") return recipe.glutenFree;
  return true;
}

/**
 * Las recetas que trae la app. El buscador y los botones de comida son los de la pantalla
 * (`RecipesList`); de aquí son la temporada y la dieta, que las de la casa no apuntan.
 */
export function ExploreRecipes({
  recipes,
  filters,
  onFilter,
  savedKeys,
  searching,
  defaultOpen,
  onOpen,
}: {
  /** Las que pasan el buscador y los botones de comida. */
  recipes: PackRecipe[];
  /** Lo elegido en los desplegables, o `null` si no se han tocado. */
  filters: PackFilters | null;
  onFilter: (filters: PackFilters) => void;
  /** Las que la casa ya tiene, por su nombre. */
  savedKeys: ReadonlySet<string>;
  /** Hay algo escrito en el buscador: se ven sin tener que desplegar nada. */
  searching: boolean;
  defaultOpen: boolean;
  onOpen: (recipe: PackRecipe) => void;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const { season, diet } = filters ?? NO_FILTERS;
  const filtered = recipes.filter((r) => fitsFilters(r, filters));
  // Buscando, los desplegables dejaban lo encontrado debajo del teclado del móvil. Solo
  // están si se han usado, que entonces puede ser por ellos por lo que falta algo.
  const showFilters = !searching || filters !== null;

  // Si nada se llama así, lo dice la pantalla una sola vez.
  if (searching && recipes.length === 0) return null;

  const title = (
    <>
      <Compass className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <span className="font-medium">Explorar recetas</span>
      <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
        {filtered.length}
      </span>
    </>
  );

  return (
    <section className="mt-2 rounded-xl border">
      <h2>
        {searching ? (
          <span className="flex min-h-11 items-center gap-2 p-3">{title}</span>
        ) : (
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-controls="explore-recipes-body"
            className="flex min-h-11 w-full items-center gap-2 p-3 text-left"
          >
            {title}
            <ChevronDown
              className={cn(
                "ml-auto size-4 shrink-0 text-muted-foreground transition-transform",
                open && "rotate-180",
              )}
              aria-hidden
            />
          </button>
        )}
      </h2>

      {open || searching ? (
        <div id="explore-recipes-body" className="flex flex-col gap-3 px-3 pb-3">
          {searching ? null : (
            <p className="text-xs text-muted-foreground">
              Recetas españolas de diario, con sus pasos. Toca una para ver qué
              lleva y qué te falta. Las que guardes las puedes cambiar a tu
              gusto.
            </p>
          )}

          {showFilters ? (
            <div className="grid grid-cols-2 gap-2">
              <div className="flex flex-col gap-1">
                <Label htmlFor="explore-season" className="text-xs">
                  Temporada
                </Label>
                <Select
                  value={season}
                  onValueChange={(v) =>
                    onFilter({ season: v as PackFilters["season"], diet })
                  }
                >
                  <SelectTrigger id="explore-season" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Cualquiera</SelectItem>
                    <SelectItem value="winter">
                      {SEASON_LABELS.winter}
                    </SelectItem>
                    <SelectItem value="summer">
                      {SEASON_LABELS.summer}
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="explore-diet" className="text-xs">
                  Dieta
                </Label>
                <Select
                  value={diet}
                  onValueChange={(v) =>
                    onFilter({ season, diet: v as PackFilters["diet"] })
                  }
                >
                  <SelectTrigger id="explore-diet" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(DIET_LABELS).map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          ) : null}

          {filtered.length === 0 ? (
            <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
              No hay recetas con esos filtros. Prueba a ampliarlos.
            </p>
          ) : (
            <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {filtered.map((recipe) => (
                <ExploreCard
                  key={recipe.dish.key}
                  recipe={recipe}
                  saved={savedKeys.has(recipe.dish.key)}
                  onOpen={() => onOpen(recipe)}
                />
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </section>
  );
}

function ExploreCard({
  recipe,
  saved,
  onOpen,
}: {
  recipe: PackRecipe;
  /** La casa ya la tiene en «Mis recetas». */
  saved: boolean;
  onOpen: () => void;
}) {
  const { dish } = recipe;
  // Al guardarla, su botón se va y se llevaba el foco.
  const card = useRef<HTMLLIElement>(null);
  useEffect(() => keepFocusIn(card.current), [saved]);

  return (
    <li
      ref={card}
      className="flex flex-col rounded-xl border transition-colors has-[>button:hover]:bg-muted"
    >
      <button
        type="button"
        onClick={onOpen}
        className="flex flex-1 flex-col gap-2 rounded-[inherit] p-3 text-left"
      >
        <span className="flex flex-col gap-1">
          <span className="font-medium text-balance">{dish.name}</span>
          <span className="line-clamp-2 text-sm text-muted-foreground">
            {dish.description}
          </span>
        </span>
        <span className="flex flex-wrap items-center gap-1.5">
          <Badge variant="outline">{dish.prepMinutes} min</Badge>
          <PackBadges recipe={recipe} />
        </span>
      </button>
      <div className="px-3 pb-3">
        {saved ? (
          <p className="flex min-h-11 items-center justify-center gap-2 text-sm text-muted-foreground">
            <Check className="size-4 shrink-0" aria-hidden />
            Ya está en tus recetas
          </p>
        ) : (
          <SaveRecipeButton dish={dish} className="w-full" />
        )}
      </div>
    </li>
  );
}
