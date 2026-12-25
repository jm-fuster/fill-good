"use client";

import { Minus, Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { UnitType } from "@/lib/supabase/types";
import { cn } from "@/lib/utils";
import {
  formatQuantity,
  formatQuantityValue,
  isCountable,
  isCountableOrUnset,
  quantityStep,
  roundQuantity,
  stepLabel,
} from "@/lib/units";

/**
 * Stepper ± inline para la cantidad de un artículo de la lista (L9).
 *
 * El paso depende de la unidad (`quantityStep`): los contables van de uno en
 * uno y lo que se compra al peso salta ¼ kg, ½ l o 100 g/ml. A granel el número
 * se muestra CON su unidad, porque ahí "1,5" a secas no dice nada.
 *
 * Mínimo = un paso: para un contable, «sin cantidad» y «1» acaban igual al
 * finalizar la compra, así que el estado nulo solo escondía los controles, y las
 * filas antiguas con null se pintan como 1 (que es lo que valen). A granel, en
 * cambio, «sin cantidad» sí significa algo distinto de «1 kg» ("tomates, ya veré
 * cuántos cojo"), así que se respeta y se muestra "—" hasta el primer «+». Para
 * quitar el artículo están el deslizamiento y la papelera, no el «−».
 *
 * Se usa en `/lista` (al montar la lista) y en el modo compra (para corregir en
 * el pasillo lo que no había: apuntaste 3 cajas y solo quedaban 2, o la bolsa
 * pesó 0,75 kg y no 1). Es el mismo campo en los dos sitios, así que lo que
 * entra al inventario al finalizar es siempre lo que de verdad se metió en el
 * carro.
 *
 * No guarda la cantidad: la tiene la lista (`ListStore.step`), que es quien
 * espera a que se deje de pulsar para enviarla y quien no deja que lo que llegue
 * del servidor pise un toque.
 */
export function QuantityStepper({
  name,
  quantity,
  unit,
  onStep,
}: {
  /** Nombre del artículo, solo para las etiquetas accesibles de los botones. */
  name: string;
  quantity: number | null;
  /** Unidad del artículo: fija el paso y si el número se muestra con unidad. */
  unit: UnitType | null;
  /**
   * Da un paso. Recibe la cuenta y no el resultado: dos toques seguidos caen en
   * el mismo render, y los dos partirían del mismo número.
   */
  onStep: (next: (quantity: number | null) => number | null) => void;
}) {
  const step = quantityStep(unit);
  const stepName = stepLabel(unit);
  const countable = isCountableOrUnset(unit);
  // Valor efectivo: un contable sin cantidad vale 1 en la compra, así que se
  // muestra como 1; a granel el null se conserva (no es lo mismo que 0,25 kg).
  const effective = (v: number | null) => v ?? (countable ? 1 : null);
  const shown = effective(quantity);
  const text =
    shown === null
      ? "—"
      : unit === null || isCountable(unit)
        ? formatQuantityValue(shown)
        : formatQuantity(shown, unit);

  return (
    <div className="flex shrink-0 items-center">
      <Button
        variant="ghost"
        size="icon"
        aria-label={`Restar ${stepName} a ${name}`}
        onClick={() =>
          onStep((current) => {
            const base = effective(current);
            return base !== null && base > step
              ? roundQuantity(base - step)
              : current;
          })
        }
        disabled={shown === null || shown <= step}
      >
        <Minus aria-hidden className="text-muted-foreground" />
      </Button>
      <span
        className={cn(
          "text-center text-sm tabular-nums nivel:text-[15px] nivel:font-semibold",
          // A granel el número lleva unidad ("0,75 kg"): un suelo algo mayor
          // evita el baile de anchura, y los valores largos crecen solos.
          countable ? "min-w-6" : "min-w-10",
        )}
        aria-live="polite"
      >
        {/* La key remonta solo el número: pequeño "pop" al cambiar sin
            reemplazar la región aria-live. */}
        <span
          key={text}
          className="inline-block animate-in zoom-in-50 duration-150"
        >
          {text}
        </span>
      </span>
      <Button
        variant="ghost"
        size="icon"
        aria-label={`Sumar ${stepName} a ${name}`}
        onClick={() =>
          onStep((current) => roundQuantity((effective(current) ?? 0) + step))
        }
      >
        <Plus aria-hidden className="text-muted-foreground" />
      </Button>
    </div>
  );
}
