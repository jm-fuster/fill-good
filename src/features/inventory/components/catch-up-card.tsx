"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { PackageSearch, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { PantryStaleness } from "../catch-up";
import { silencePantryWeek } from "./review-silence";

/**
 * La tarjeta del repaso cuando la despensa lleva tiempo parada: en vez de ocho
 * preguntas, la casa entera de una vez (`CatchUp`).
 *
 * Donde la página ya lo pide (la propia pantalla, y el menú de Hoy) no sale. Es CSS
 * porque la monta el shell, que no sabe qué hay debajo: `data-slot="catch-up"`.
 */
export function CatchUpCard({ count, since }: PantryStaleness) {
  const from = usePathname().split("/")[1];
  const [dismissed, setDismissed] = useState(false);
  if (dismissed) return null;

  return (
    <div
      className={cn(
        "mb-4 flex items-start gap-3 rounded-xl border bg-card p-3 print:hidden",
        "[main:has([data-slot=catch-up])_&]:hidden",
      )}
    >
      <span
        aria-hidden
        className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground"
      >
        <PackageSearch className="size-5" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex flex-col gap-0.5">
          <p className="text-sm font-medium">¿Ponemos la despensa al día?</p>
          <p className="text-xs text-pretty text-muted-foreground">
            {count} productos llevan más de {since} sin tocarse. Marca lo que
            tienes y listo.
          </p>
        </div>
        <Button asChild className="self-start">
          <Link href={`/inventario/al-dia?desde=${from}`}>Ponerla al día</Link>
        </Button>
      </div>
      <Button
        variant="ghost"
        size="icon"
        aria-label="No preguntar más esta semana"
        onClick={() => {
          silencePantryWeek();
          setDismissed(true);
        }}
      >
        <X aria-hidden className="text-muted-foreground" />
      </Button>
    </div>
  );
}
