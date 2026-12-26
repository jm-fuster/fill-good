"use client";

import { useEffect, useEffectEvent, useMemo, useState } from "react";
import { Search } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { normalizeName } from "@/lib/normalize";
import { relativeDaysLabel } from "@/lib/dates";
import type { BookRecipe, RecipeBook } from "../recipe-book";
import { recipeAsked } from "../sheet-href";
import { CostBadge } from "./cost-badge";
import { RecipeSheet } from "./recipe-sheet";
import {
  formatRating,
  MEAL_TYPE_LABELS,
  SEASON_ICONS,
  SEASON_LABELS,
  seasonsToChoice,
} from "../constants";

type MealFilter = "all" | "lunch" | "dinner";

const MEAL_FILTERS: { value: MealFilter; label: string }[] = [
  { value: "all", label: "Todas" },
  { value: "lunch", label: "Comida" },
  { value: "dinner", label: "Cena" },
];

/**
 * Las recetas de la casa y la ficha de cada una. La ficha se busca por su id en lo que
 * llega del servidor, así que al ponerla en el menú o apuntar lo que falta se actualiza
 * sin cerrarse.
 */
export function RecipesList({ recipes, plan, pantryEmpty }: RecipeBook) {
  const [query, setQuery] = useState("");
  const [meal, setMeal] = useState<MealFilter>("all");
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<BookRecipe | null>(null);
  // Si la han borrado en el otro móvil, la ficha se queda con lo último que se supo.
  const shown =
    picked &&
    (recipes.find((r) => r.dish.ref.id === picked.dish.ref.id) ?? picked);

  const filtered = useMemo(() => {
    const q = normalizeName(query);
    return recipes.filter((r) => {
      if (meal !== "all" && !r.mealTypes.includes(meal)) return false;
      if (q && !normalizeName(r.dish.name).includes(q)) return false;
      return true;
    });
  }, [recipes, query, meal]);

  function openRecipe(recipe: BookRecipe) {
    setPicked(recipe);
    setOpen(true);
  }

  /*
    La ficha que pide la dirección se abre al llegar: es a donde se vuelve después de
    editarla o de cocinarla. Se quita de la dirección ANTES de abrir, porque en el móvil
    el panel pone encima su propia entrada del historial, y con ella ahí se abriría otra
    vez al recargar o al volver atrás.
  */
  const openAsked = useEffectEvent(() => {
    const id = recipeAsked();
    if (!id) return;
    window.history.replaceState(null, "", window.location.pathname);
    const recipe = recipes.find((r) => r.dish.ref.id === id);
    if (recipe) openRecipe(recipe);
  });
  useEffect(() => {
    const frame = requestAnimationFrame(() => openAsked());
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <div className="flex flex-col gap-4 pb-fab md:pb-0">
      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <Input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar receta…"
          aria-label="Buscar receta"
          className="pl-9"
        />
      </div>

      <div
        role="group"
        aria-label="Filtrar por tipo de comida"
        className="flex gap-2"
      >
        {MEAL_FILTERS.map((f) => {
          const active = meal === f.value;
          return (
            <Button
              key={f.value}
              type="button"
              aria-pressed={active}
              variant={active ? "default" : "outline"}
              onClick={() => setMeal(f.value)}
              className="flex-1"
            >
              {f.label}
            </Button>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
          No hay recetas que coincidan con la búsqueda.
        </p>
      ) : (
        /* Columnas por el ancho de la COLUMNA, no del viewport: a 768 px la
           columna mide 448 (hay sidebar) y dos tarjetas de ~218 no caben;
           a 1024 son 704 y a 1280, 960. Como la lista de /precios. */
        <ul className="flex flex-col gap-2 lg:grid lg:grid-cols-2 lg:gap-3 xl:grid-cols-3">
          {filtered.map((recipe) => {
            const { dish, signals: sig } = recipe;
            const seasonChoice = seasonsToChoice(recipe.seasons);
            const SeasonIcon = SEASON_ICONS[seasonChoice];
            const hasRating = Boolean(sig && sig.ratingCount > 0 && sig.avgRating != null);
            const hasCooked = Boolean(sig && sig.timesCooked > 0);
            return (
              <li key={dish.ref.id}>
                <button
                  type="button"
                  onClick={() => openRecipe(recipe)}
                  className="flex h-full w-full flex-col gap-2 rounded-xl border bg-card p-3 text-left transition-colors hover:bg-muted"
                >
                  <span className="flex items-start justify-between gap-2">
                    <span className="font-medium text-balance">
                      {dish.name}
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {dish.ingredients.length}{" "}
                      {dish.ingredients.length === 1
                        ? "ingrediente"
                        : "ingredientes"}
                    </span>
                  </span>
                  <span className="flex flex-wrap items-center gap-1.5">
                    {recipe.mealTypes.map((m) => (
                      <Badge key={m} variant="secondary">
                        {MEAL_TYPE_LABELS[m] ?? m}
                      </Badge>
                    ))}
                    <Badge variant="outline">
                      <SeasonIcon aria-hidden />
                      {SEASON_LABELS[seasonChoice]}
                    </Badge>
                    <CostBadge cost={recipe.cost} />
                  </span>
                  {sig && (hasRating || hasCooked) ? (
                    <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      {hasRating ? (
                        <span>
                          <span aria-hidden>★</span> {formatRating(sig.avgRating!)}{" "}
                          · {sig.ratingCount}{" "}
                          {sig.ratingCount === 1 ? "voto" : "votos"}
                        </span>
                      ) : null}
                      {hasCooked ? (
                        <span>
                          Hecha {sig.timesCooked}{" "}
                          {sig.timesCooked === 1 ? "vez" : "veces"}
                          {sig.lastCookedAt
                            ? ` · última vez ${relativeDaysLabel(sig.lastCookedAt)}`
                            : ""}
                        </span>
                      ) : null}
                    </span>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <RecipeSheet
        recipe={shown}
        plan={plan}
        pantryEmpty={pantryEmpty}
        open={open}
        onOpenChange={setOpen}
      />
    </div>
  );
}
