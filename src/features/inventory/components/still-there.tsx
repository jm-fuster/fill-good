"use client";

import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { safeAction } from "@/lib/action-error";
import { savePantryCatchUpAction } from "../actions";
import type { InventoryEntry } from "../queries";
import { DOUBTFUL_QUESTION } from "../status";

/**
 * Lo primero de la ficha de algo que puede que ya no quede: preguntarlo, y decir qué se
 * da por hecho mientras tanto.
 *
 * Las dos respuestas cierran la ficha. Su campo de cantidad va sin controlar y se
 * quedaría con el número de antes, y al guardar lo demás se escribiría otra vez.
 */
export function StillThereBox({
  entry,
  onAnswered,
}: {
  entry: InventoryEntry;
  onAnswered: () => void;
}) {
  const [saving, setSaving] = useState<"yes" | "no" | null>(null);

  async function answer(here: boolean) {
    setSaving(here ? "yes" : "no");
    const result = await safeAction(
      savePantryCatchUpAction(
        [{ id: entry.id, updatedAt: entry.updatedAt, here }],
        "item",
      ),
      "No se pudo guardar la respuesta.",
    );
    setSaving(null);
    if (result.error) {
      toast.error(result.error);
      return;
    }
    if (result.conflicts) {
      toast.info("Alguien lo acaba de cambiar", {
        description: "Mira cómo ha quedado antes de tocarlo.",
      });
    } else {
      toast.success(
        here
          ? `Volvemos a contar con «${entry.productName}»`
          : `«${entry.productName}» pasa a agotado`,
      );
    }
    onAnswered();
  }

  return (
    <div className="flex flex-col gap-2 rounded-xl border bg-muted/50 p-3">
      <p className="text-sm font-medium">{DOUBTFUL_QUESTION}</p>
      <p className="text-sm text-pretty text-muted-foreground">
        Lleva más de {entry.unseenFor} sin cambios y lo normal es que ya se haya
        gastado. Mientras no digas lo contrario, para los platos y la lista es como
        si no quedara.
      </p>
      <div className="grid grid-cols-2 gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={() => void answer(true)}
          loading={saving === "yes"}
          disabled={saving !== null}
        >
          Sí, hay
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => void answer(false)}
          loading={saving === "no"}
          disabled={saving !== null}
        >
          No queda
        </Button>
      </div>
    </div>
  );
}
