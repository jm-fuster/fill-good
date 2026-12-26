"use client";

import { useState } from "react";
import { ChevronRight } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Dish, DishGroup } from "../cookable";
import { dishLine, mostUrgent } from "../dish-text";
import { DishSheet } from "./dish-sheet";

/** Platos que se ven de cada grupo antes de pedir el resto. */
const VISIBLE_DISHES = 6;

function groupTitle(away: number): string {
  if (away === 0) return "Con lo que tienes";
  return away === 1 ? "Te falta una cosa" : `Te faltan ${away} cosas`;
}

/**
 * Los platos que salen con la despensa, agrupados por lo que les falta, y la
 * ficha de cada uno. La ficha se busca por la clave en los grupos que llegan del
 * servidor, así que al apuntar algo en la lista se actualiza sin cerrarse.
 */
export function CookableDishes({
  groups,
  todayRecipeIds,
}: {
  groups: DishGroup[];
  /** Recetas que ya están en el menú de hoy. */
  todayRecipeIds: string[];
}) {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<Dish | null>(null);
  // Si el plato ha dejado de salir (lo que lo sostenía se ha gastado en el otro
  // móvil), la ficha sigue enseñando lo último que se supo de él.
  const dish =
    picked &&
    (groups.flatMap((g) => g.dishes).find((d) => d.key === picked.key) ??
      picked);

  return (
    <>
      <div className="flex flex-col gap-6">
        {groups.map((group) => (
          <DishGroupSection
            key={group.away}
            group={group}
            onPick={(d) => {
              setPicked(d);
              setOpen(true);
            }}
          />
        ))}
      </div>
      <DishSheet
        dish={dish}
        from="platos"
        plannedToday={dish !== null && todayRecipeIds.includes(dish.ref.id)}
        open={open}
        onOpenChange={setOpen}
      />
    </>
  );
}

function DishGroupSection({
  group,
  onPick,
}: {
  group: DishGroup;
  onPick: (dish: Dish) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const { away, dishes } = group;
  const visible = showAll ? dishes : dishes.slice(0, VISIBLE_DISHES);
  const headingId = `platos-${away}`;

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h2 id={headingId} className="flex items-baseline gap-1.5 font-semibold">
        {groupTitle(away)}{" "}
        <span className="text-sm font-normal text-muted-foreground">
          ({dishes.length})
        </span>
      </h2>
      <ul className="flex flex-col gap-2 lg:grid lg:grid-cols-2 lg:gap-3 xl:grid-cols-3">
        {visible.map((dish) => (
          <li key={dish.key}>
            <DishRow dish={dish} onPick={() => onPick(dish)} />
          </li>
        ))}
      </ul>
      {dishes.length > VISIBLE_DISHES ? (
        <Button
          type="button"
          variant="ghost"
          aria-expanded={showAll}
          onClick={() => setShowAll((v) => !v)}
          className="self-center"
        >
          {showAll ? "Ver menos" : `Ver los ${dishes.length}`}
        </Button>
      ) : null}
    </section>
  );
}

function DishRow({ dish, onPick }: { dish: Dish; onPick: () => void }) {
  const urgent = mostUrgent(dish);
  return (
    <button
      type="button"
      onClick={onPick}
      className="flex h-full w-full items-center gap-3 rounded-xl border bg-card p-3 text-left transition-colors hover:bg-muted"
    >
      {/* Arriba y no centrado: en escritorio las tarjetas de una fila igualan la
          altura, y los nombres tienen que quedar en la misma línea. */}
      <span className="flex min-w-0 flex-1 flex-col gap-1 self-start">
        <span className="font-medium text-balance">{dish.name}</span>
        <span className="line-clamp-2 text-sm text-muted-foreground">
          {dishLine(dish)}
        </span>
        {urgent || dish.ref.kind === "saved" ? (
          <span className="flex flex-wrap gap-1.5 pt-0.5">
            {dish.ref.kind === "saved" ? (
              <Badge variant="secondary">Tu receta</Badge>
            ) : null}
            {urgent?.urgency ? (
              <Badge
                className={cn(
                  "h-auto shrink whitespace-normal border-transparent",
                  urgent.urgency.state === "expired"
                    ? "bg-destructive/15 text-destructive"
                    : "bg-warning/15 text-warning",
                )}
              >
                {urgent.name}: {urgent.urgency.label.toLowerCase()}
              </Badge>
            ) : null}
          </span>
        ) : null}
      </span>
      {dish.prepMinutes !== null ? (
        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
          {dish.prepMinutes} min
        </span>
      ) : null}
      <ChevronRight
        className="size-4 shrink-0 text-muted-foreground"
        aria-hidden
      />
    </button>
  );
}
