"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { toast } from "sonner";

import { ProductIcon } from "@/components/product-icon";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { safeAction } from "@/lib/action-error";
import { vibrateTick } from "@/lib/haptics";
import { LOCATION_LABELS, LOCATION_ORDER } from "@/lib/units";
import { savePantryCatchUpAction } from "../actions";
import type { WeeklyReview } from "../catch-up";
import type { PantryReviewEntry } from "../queries";

/**
 * Lo que puede que ya no quede, dentro del repaso de la semana: se marca lo que siga
 * en casa y se guarda de una vez. Sale todo sin marcar porque es lo que la app ya da
 * por hecho, así que lo normal es un toque y a otra cosa.
 */
export function DoubtfulGroup({
  items,
  onSaved,
}: {
  items: WeeklyReview<PantryReviewEntry>["doubtful"];
  onSaved: () => void;
}) {
  const [here, setHere] = useState<ReadonlySet<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  function mark(id: string, isHere: boolean) {
    if (isHere) vibrateTick();
    setHere((prev) => {
      const next = new Set(prev);
      if (isHere) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  async function save() {
    setSaving(true);
    const result = await safeAction(
      savePantryCatchUpAction(
        items.map(({ id, updatedAt }) => ({ id, updatedAt, here: here.has(id) })),
        "review",
      ),
      "No se pudo guardar la respuesta.",
    );
    setSaving(false);
    if (result.error) {
      toast.error(result.error);
      return;
    }
    setNote(savedNote(result.gone ?? 0, here.size));
    onSaved();
  }

  return (
    <section
      aria-labelledby="repaso-dudoso"
      className="flex flex-col gap-2 rounded-xl border bg-muted/50 p-3"
    >
      <h3 id="repaso-dudoso" className="text-sm font-medium">
        ¿Sigue algo de esto en casa?
      </h3>
      {note === null ? (
        <>
          <p className="text-xs text-pretty text-muted-foreground">
            Lleva tiempo sin tocarse y no suele aguantar tanto. Marca lo que siga
            ahí.
          </p>
          <ul className="rounded-xl border bg-card p-1">
            {LOCATION_ORDER.flatMap((location) =>
              items.filter((item) => item.location === location),
            ).map((item) => {
              const checkboxId = `repaso-${item.id}`;
              return (
                <li key={item.id}>
                  <Label
                    htmlFor={checkboxId}
                    className="min-h-11 cursor-pointer gap-3 rounded-lg px-2 py-1.5 font-normal hover:bg-muted"
                  >
                    <Checkbox
                      id={checkboxId}
                      checked={here.has(item.id)}
                      onCheckedChange={(v) => mark(item.id, v === true)}
                      disabled={saving}
                      className="size-5"
                    />
                    <span aria-hidden className="flex w-5 shrink-0 justify-center">
                      <ProductIcon
                        slug={item.productIcon}
                        name={item.name}
                        categoryIcon={item.categoryIcon}
                        size={18}
                      />
                    </span>
                    <span className="min-w-0">
                      <span className="block leading-snug break-words">
                        {item.name}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {LOCATION_LABELS[item.location]} · hace más de{" "}
                        {item.unseenFor}
                      </span>
                    </span>
                  </Label>
                </li>
              );
            })}
          </ul>
          <Button type="button" onClick={() => void save()} loading={saving}>
            {here.size === 0 ? "No queda nada" : "Guardar"}
          </Button>
        </>
      ) : null}
      <p
        role="status"
        className="flex items-center gap-1.5 text-xs text-muted-foreground empty:hidden"
      >
        {note === null ? null : (
          <>
            <Check aria-hidden className="size-4 shrink-0 text-success" />
            {note}
          </>
        )}
      </p>
    </section>
  );
}

/** Cómo ha quedado: «5 pasan a agotado y 2 siguen en casa». */
function savedNote(gone: number, here: number): string {
  const parts = [
    gone > 0 && (gone === 1 ? "1 pasa a agotado" : `${gone} pasan a agotado`),
    here > 0 && (here === 1 ? "1 sigue en casa" : `${here} siguen en casa`),
  ].filter(Boolean);
  // Ni una cosa ni la otra: alguien los ha cambiado todos mientras tanto.
  return parts.length > 0
    ? parts.join(" y ")
    : "Alguien los ha cambiado mientras tanto: se quedan como están";
}
