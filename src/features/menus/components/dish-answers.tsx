"use client";

import Link from "next/link";
import { ChefHat, CircleCheck, CircleX } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { MenuEntry } from "../queries";
import type { SkipReason } from "../skip-reason";
import { SkipReasonChips } from "./skip-reason-chips";

/**
 * Lo que se hace con un plato de hoy, a un toque y sin abrir nada: cocinarlo
 * paso a paso y contestar qué pasó con él. Lo comparten la tira de Menús y la
 * pantalla Hoy; la escritura la lleva `useDishAnswers`.
 *
 * Las dos respuestas van juntas porque un plan de hoy se rompe tanto como se
 * cumple —se come fuera, se pide algo, no apetece—, y sin el «no» la única
 * salida era dejarlo sin contestar hasta que el repaso preguntara al día
 * siguiente.
 */
export function DishAnswerButtons({
  entry,
  cookHref,
  marking,
  skipping,
  onCooked,
  onSkip,
}: {
  entry: MenuEntry;
  /** El modo cocinado de la receta, o null si no tiene pasos que seguir. */
  cookHref: string | null;
  /** Se está guardando «cocinado» de ESTE plato: el spinner va en su botón. */
  marking: boolean;
  skipping: boolean;
  onCooked: () => void;
  onSkip: () => void;
}) {
  const text = entry.recipeName ?? entry.freeText ?? "";
  return (
    <div className="flex shrink-0 items-center gap-2">
      {/*
        Ponerse a cocinar es el tercer botón de una fila que nació con dos, y se
        gana el sitio porque es la acción que se hace ANTES que las otras dos: el
        ✓ y la ✗ contestan qué pasó, y esto es lo que pasa. Solo sale si la
        receta tiene pasos que seguir; si no, no hay modo al que entrar.
      */}
      {cookHref ? (
        <Button
          asChild
          variant="outline"
          size="icon"
          aria-label={`Cocinar paso a paso: ${text}`}
          className="text-muted-foreground"
        >
          <Link href={cookHref}>
            <ChefHat aria-hidden className="size-5" />
          </Link>
        </Button>
      ) : null}
      {/* Mismo icono y mismo aria-label que la acción rápida de la semana: es la
          misma acción, y verla distinta la haría parecer otra cosa. */}
      <Button
        variant="outline"
        size="icon"
        aria-label={`Marcar como cocinado: ${text}`}
        loading={marking}
        disabled={skipping}
        onClick={onCooked}
        className="text-muted-foreground"
      >
        <CircleCheck aria-hidden className="size-5" />
      </Button>
      {/*
        El «no» va con el icono hermano del ✓ y no con el `CalendarOff` que usa el
        panel: aquí los dos botones se leen juntos y de un vistazo, y para eso
        tienen que ser de la misma familia. Cuál es cuál, para quien no ve el
        icono, lo dice el `aria-label`.
      */}
      <Button
        variant="outline"
        size="icon"
        aria-label={`No se hizo: ${text}`}
        loading={skipping}
        disabled={marking}
        onClick={onSkip}
        className="text-muted-foreground"
      >
        <CircleX aria-hidden className="size-5" />
      </Button>
    </div>
  );
}

/**
 * La pregunta del motivo en la propia fila del plato, recién dicho que no se
 * hizo. Sin motivo marcado: aquí es de un solo disparo —al contestar se va—, así
 * que no hay nada que reflejar. El que ya se guardó se ve pulsado en el panel
 * del plato, que es donde se puede volver a mirar y corregir.
 */
export function SkipReasonQuestion({
  busy,
  onPick,
  onClose,
}: {
  busy: boolean;
  onPick: (reason: SkipReason | null) => void;
  /** Cerrarla sin contestar: el plato ya quedó descartado. */
  onClose: () => void;
}) {
  return (
    <>
      <SkipReasonChips value={null} busy={busy} onPick={onPick} />
      <Button
        variant="ghost"
        onClick={onClose}
        disabled={busy}
        className="self-start"
      >
        Ahora no
      </Button>
    </>
  );
}
