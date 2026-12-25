"use client";

import { Plus, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { Suggestion } from "../queries";
import type { AddInput } from "../quick-add";
import { suggestedQuantityLabel } from "../suggested-quantity";
import { suggestionReasonLabel } from "../suggestion-reason";

/**
 * Una cosa que te puede faltar, con su porqué. Fila y no chip porque tiene que
 * caber el motivo —una sugerencia sin explicar por qué aparece se ignora— y un
 * «Descartar» con área táctil de verdad al lado del de añadir.
 */
export function SuggestionRow({
  suggestion: s,
  onAdd,
  onDismiss,
}: {
  suggestion: Suggestion;
  onAdd: (input: AddInput) => void;
  onDismiss: (s: Suggestion) => void;
}) {
  const quantity = suggestedQuantityLabel(s);
  return (
    <li className="flex items-center gap-1">
      <button
        type="button"
        onClick={() =>
          onAdd({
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
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Plus className="size-4" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{s.name}</span>
          <span className="block text-xs text-muted-foreground">
            {suggestionReasonLabel(s)}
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
      >
        <X aria-hidden className="text-muted-foreground" />
      </Button>
    </li>
  );
}
