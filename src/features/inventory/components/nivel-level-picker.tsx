"use client";

import { useId } from "react";

import { NivelProductIcon } from "@/components/nivel-icon";
import { cn } from "@/lib/utils";
import { levelChoices } from "../level";
import type { InventoryEntry } from "../queries";

/**
 * «¿Cuánto queda?» en la ficha de Nivel: se elige el dibujo que más se parece en vez
 * de calcular una cantidad. No sale si no se sabe cuánto es lleno, que es lo que pasa
 * con algo al peso que se ha acabado.
 */
export function LevelPicker({
  entry,
  quantity,
  onPick,
}: {
  entry: InventoryEntry;
  /** Lo que pone ahora en el campo de la cantidad. */
  quantity: number;
  onPick: (quantity: number) => void;
}) {
  const labelId = useId();
  const choices = levelChoices(entry);
  if (choices.length === 0) return null;

  return (
    <div className="flex flex-col gap-2">
      <p id={labelId} className="text-sm leading-none font-medium">
        ¿Cuánto queda?
      </p>
      <div
        role="group"
        aria-labelledby={labelId}
        className="grid auto-cols-fr grid-flow-col gap-1.5"
      >
        {choices.map((choice) => {
          const active = choice.quantity === quantity;
          return (
            <button
              key={choice.label}
              type="button"
              aria-pressed={active}
              onClick={() => onPick(choice.quantity)}
              className={cn(
                "flex min-w-0 flex-col items-center gap-1 rounded-lg border-2 px-1 pt-2 pb-2.5 text-xs leading-tight font-medium transition-colors",
                active
                  ? "border-primary bg-accent text-accent-foreground"
                  : "border-transparent bg-muted text-muted-foreground hover:bg-accent",
              )}
            >
              <NivelProductIcon
                slug={entry.productIcon}
                name={entry.productName}
                categoryIcon={entry.categoryIcon}
                size={40}
                level={choice.level}
              />
              {choice.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
