"use client";

import { Check, Plus, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Suggestion } from "../queries";
import type { AddInput } from "../quick-add";
import { suggestedQuantityLabel } from "../suggested-quantity";
import { suggestionReasonLabel } from "../suggestion-reason";

/**
 * Una cosa que te puede faltar, con su porqué. Fila y no chip porque tiene que
 * caber el motivo —una sugerencia sin explicar por qué aparece se ignora— y un
 * «Descartar» con área táctil de verdad al lado del de añadir. La comparten la
 * lista y Hoy.
 *
 * En la lista, lo que se apunta se va de aquí porque aparece arriba. En Hoy no se
 * ve la lista, así que la fila se queda, marcada, y tocarla otra vez lo quita.
 */
export function SuggestionRow({
  suggestion: s,
  added = false,
  onAdd,
  onRemove,
  onDismiss,
}: {
  suggestion: Suggestion;
  /** Ya está en la lista. */
  added?: boolean;
  onAdd: (input: AddInput) => void;
  /** Sin él, la fila solo añade. */
  onRemove?: () => void;
  onDismiss: (s: Suggestion) => void;
}) {
  const quantity = suggestedQuantityLabel(s);
  return (
    // El botón lleva 4 px de aire para su fondo; sin compensarlos, el icono no cuadra
    // con el título de encima.
    <li className="-mx-1 flex items-center gap-1">
      <button
        type="button"
        aria-pressed={onRemove ? added : undefined}
        onClick={() =>
          added
            ? onRemove?.()
            : onAdd({
                kind: "product",
                productId: s.productId,
                name: s.name,
                quantity: s.suggestedQuantity,
                unit: s.unit,
              })
        }
        className="flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-lg px-1 text-left transition-colors hover:bg-muted"
        aria-label={`Añadir ${s.name}${quantity ? `, ${quantity}` : ""}`}
      >
        <span
          className={cn(
            "flex size-8 shrink-0 items-center justify-center rounded-full nivel:rounded-control",
            added
              ? "bg-success/10 text-success"
              : "bg-primary/10 text-primary",
          )}
        >
          {added ? (
            <Check className="size-4" aria-hidden />
          ) : (
            <Plus className="size-4" aria-hidden />
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{s.name}</span>
          <span className="block text-xs text-muted-foreground">
            {added ? "En la lista" : suggestionReasonLabel(s)}
          </span>
        </span>
        {/* En una línea, no apilado: apilarlo hacía más alta justo la fila con
            pack y desalineaba la columna de números, así que la sugerencia que más
            destacaba era la que traía envase, no la más urgente. */}
        <span className="shrink-0 whitespace-nowrap text-sm tabular-nums text-muted-foreground">
          {quantity}
        </span>
      </button>
      <Button
        variant="ghost"
        size="icon"
        aria-label={`Descartar ${s.name}`}
        onClick={() => onDismiss(s)}
        // Sin sitio propio, las cantidades de la columna se moverían al apuntar.
        className={cn(added && "invisible")}
      >
        <X aria-hidden className="text-muted-foreground" />
      </Button>
    </li>
  );
}
