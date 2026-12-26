"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import Link from "next/link";
import { Plus, Search } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { keepFocusIn } from "@/hooks/use-focus-return";
import { normalizeName } from "@/lib/normalize";
import { relativeDaysLabel } from "@/lib/dates";
import type { BookRecipe, PackRecipe, RecipeBook } from "../recipe-book";
import { takeAskedRecipe } from "../sheet-href";
import { ClashNote } from "./clash-note";
import { CostBadge } from "./cost-badge";
import {
  ExploreRecipes,
  fitsFilters,
  type PackFilters,
} from "./explore-recipes";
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

const FOR_MEAL: Record<MealFilter, string> = {
  all: "",
  lunch: " para la comida",
  dinner: " para la cena",
};

/**
 * «Mis recetas»: las de la casa, las que trae la app y la ficha de cada una. El buscador y
 * los botones de comida miran en las dos listas.
 */
export function RecipesList({ book }: { book: RecipeBook }) {
  const { recipes, pack } = book;
  const [query, setQuery] = useState("");
  const [meal, setMeal] = useState<MealFilter>("all");
  const [packFilters, setPackFilters] = useState<PackFilters | null>(null);
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<BookRecipe | PackRecipe | null>(null);

  /*
    La ficha abierta se busca en lo que llega del servidor, así que se pone al día sin
    cerrarse: al apuntar lo que falta, al ponerla en el menú, y al guardar una de la app,
    que pasa a ser la de la casa. Por eso va también por el nombre. Si la han borrado en el
    otro móvil, se queda con lo último que se supo.
  */
  const isPicked = ({ dish }: BookRecipe | PackRecipe) =>
    dish.ref.id === picked?.dish.ref.id || dish.key === picked?.dish.key;
  const shown = recipes.find(isPicked) ?? pack.find(isPicked) ?? picked;

  const q = normalizeName(query);
  const fits = ({ dish, mealTypes }: BookRecipe | PackRecipe) =>
    dish.key.includes(q) && (meal === "all" || mealTypes.includes(meal));
  const own = recipes.filter(fits);
  const ownKeys = new Set(recipes.map((r) => r.dish.key));
  // Las de la app salen ya con la dieta de la casa. Buscando no, que los desplegables no
  // están a la vista y no se sabría por qué falta una.
  const filters: PackFilters = packFilters ?? {
    season: "all",
    diet: q || book.diet === "omnivore" ? "all" : book.diet,
  };
  // Buscando, una que ya está guardada sale arriba y no hace falta otra vez.
  const toExplore = pack.filter(
    (r) => fits(r) && !(q && ownKeys.has(r.dish.key)),
  );
  const found =
    own.length + toExplore.filter((r) => fitsFilters(r, filters)).length;

  const nothing = q
    ? own.length + toExplore.length === 0 &&
      `No hay recetas${FOR_MEAL[meal]} que coincidan con la búsqueda.`
    : own.length === 0 &&
      recipes.length > 0 &&
      `No tienes ninguna receta${FOR_MEAL[meal]}.`;

  function openRecipe(recipe: BookRecipe | PackRecipe) {
    setPicked(recipe);
    setOpen(true);
  }

  // Al guardar una que se había buscado, su tarjeta sube a las de la casa y se llevaba
  // el foco.
  const results = useRef<HTMLDivElement>(null);
  useEffect(() => keepFocusIn(results.current), [toExplore.length]);

  // La ficha que pide la dirección se abre al llegar: es a donde se vuelve después de
  // editarla o de cocinarla.
  const openAsked = useEffectEvent(() => {
    const id = takeAskedRecipe();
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
        <p role="status" className="sr-only">
          {q ? (found === 1 ? "1 receta" : `${found} recetas`) : null}
        </p>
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

      <div ref={results} className="flex flex-col gap-4">
        {own.length > 0 ? (
          /* Columnas por el ancho de la COLUMNA, no del viewport: a 768 px la
             columna mide 448 (hay sidebar) y dos tarjetas de ~218 no caben;
             a 1024 son 704 y a 1280, 960. Como la lista de /precios. */
          <ul className="flex flex-col gap-2 lg:grid lg:grid-cols-2 lg:gap-3 xl:grid-cols-3">
            {own.map((recipe) => (
              <li key={recipe.dish.ref.id}>
                <OwnRecipeCard
                  recipe={recipe}
                  onOpen={() => openRecipe(recipe)}
                />
              </li>
            ))}
          </ul>
        ) : nothing ? (
          <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
            {nothing}
          </p>
        ) : q || meal !== "all" ? null : (
          <NoRecipesYet />
        )}

        <ExploreRecipes
          recipes={toExplore}
          filters={filters}
          touched={packFilters !== null}
          onFilter={setPackFilters}
          savedKeys={ownKeys}
          searching={q !== ""}
          defaultOpen={recipes.length === 0}
          onOpen={openRecipe}
        />
      </div>

      <RecipeSheet
        recipe={shown}
        plan={book.plan}
        pantryEmpty={book.pantryEmpty}
        open={open}
        onOpenChange={setOpen}
      />
    </div>
  );
}

/** A una casa que no ha guardado ninguna. Corto, porque tiene 43 justo debajo. */
function NoRecipesYet() {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed p-4 text-center">
      <p className="text-sm text-pretty text-muted-foreground">
        Aún no tienes ninguna receta. Guarda las de abajo que te gusten, escribe
        las tuyas o trae las de otras webs con su enlace.
      </p>
      <Button asChild variant="outline">
        <Link href="/recetas/nueva">
          <Plus aria-hidden /> Añade tu primera receta
        </Link>
      </Button>
    </div>
  );
}

function OwnRecipeCard({
  recipe,
  onOpen,
}: {
  recipe: BookRecipe;
  onOpen: () => void;
}) {
  const { dish, signals: sig } = recipe;
  const seasonChoice = seasonsToChoice(recipe.seasons);
  const SeasonIcon = SEASON_ICONS[seasonChoice];
  const hasRating = Boolean(sig && sig.ratingCount > 0 && sig.avgRating != null);
  const hasCooked = Boolean(sig && sig.timesCooked > 0);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex h-full w-full flex-col gap-2 rounded-xl border bg-card p-3 text-left transition-colors hover:bg-muted"
    >
      <span className="flex items-start justify-between gap-2">
        <span className="font-medium text-balance">{dish.name}</span>
        <span className="shrink-0 text-xs text-muted-foreground">
          {dish.ingredients.length}{" "}
          {dish.ingredients.length === 1 ? "ingrediente" : "ingredientes"}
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
      {dish.clash ? <ClashNote text={dish.clash} /> : null}
      {sig && (hasRating || hasCooked) ? (
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          {hasRating ? (
            <span>
              <span aria-hidden>★</span> {formatRating(sig.avgRating!)} ·{" "}
              {sig.ratingCount} {sig.ratingCount === 1 ? "voto" : "votos"}
            </span>
          ) : null}
          {hasCooked ? (
            <span>
              Hecha {sig.timesCooked} {sig.timesCooked === 1 ? "vez" : "veces"}
              {sig.lastCookedAt
                ? ` · última vez ${relativeDaysLabel(sig.lastCookedAt)}`
                : ""}
            </span>
          ) : null}
        </span>
      ) : null}
    </button>
  );
}
