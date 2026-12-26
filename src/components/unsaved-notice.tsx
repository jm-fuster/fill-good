"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Pencil } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";

/** Dice que se sigue con lo que se dejó sin guardar la otra vez, y deja tirarlo. */
export function UnsavedNotice({
  children,
  action,
  discarded,
  onDiscard,
}: {
  children: React.ReactNode;
  /** El botón que lo tira. */
  action: string;
  /** Lo que se dice al tirarlo. */
  discarded: string;
  /** Devuelve cómo recuperarlo: un toque no puede llevarse una receta entera. */
  onDiscard: () => () => void;
}) {
  const [isOpen, setIsOpen] = useState(true);
  const box = useRef<HTMLDivElement>(null);
  const undoToast = useRef<string | number | null>(null);

  // «Deshacer» solo vale mientras se siga en la pantalla.
  const onLeave = useEffectEvent(() => {
    if (undoToast.current !== null) toast.dismiss(undoToast.current);
  });
  useEffect(() => () => onLeave(), []);

  function discard() {
    // El botón se va, y con él el foco.
    box.current?.focus({ preventScroll: true });
    const undo = onDiscard();
    setIsOpen(false);
    undoToast.current = toast(discarded, {
      duration: 8000,
      action: {
        label: "Deshacer",
        onClick: () => {
          undo();
          setIsOpen(true);
        },
      },
    });
  }

  return (
    // Vacío va fuera del flujo, para no dejar su hueco.
    <div ref={box} tabIndex={-1} className="outline-none empty:absolute">
      {isOpen ? (
        <div className="flex flex-col items-start gap-3 rounded-lg bg-muted p-3 text-sm">
          <p className="flex items-start gap-2 text-pretty">
            <Pencil
              className="mt-0.5 size-4 shrink-0 text-muted-foreground"
              aria-hidden
            />
            <span className="min-w-0">{children}</span>
          </p>
          <Button
            type="button"
            variant="outline"
            onClick={discard}
            className="bg-background"
          >
            {action}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
