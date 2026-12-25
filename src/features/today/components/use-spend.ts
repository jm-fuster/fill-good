"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { changeInventoryQuantityAction } from "@/features/inventory/actions";
import {
  latestQuantity,
  rememberQuantity,
} from "@/features/inventory/quantity-store";
import { safeAction } from "@/lib/action-error";
import { vibrateTick } from "@/lib/haptics";
import { formatQuantity } from "@/lib/units";
import { inSpendOrder, type SpendItem } from "../today";

/**
 * Lo que corre prisa y darlo por terminado. Lo terminado sigue en su sitio aunque
 * el servidor ya no lo mande: que la fila se fuera al tocarla subiría las demás
 * justo bajo el dedo, y ahí mismo se ofrece apuntarlo en la lista.
 */
export function useSpend(items: SpendItem[], today: string) {
  const router = useRouter();
  const [finished, setFinished] = useState<ReadonlyMap<string, SpendItem>>(
    new Map(),
  );
  // La app se queda abierta de un día para otro, y lo que se terminó ayer ya no
  // pinta nada aquí.
  const [day, setDay] = useState(today);
  if (day !== today) {
    setDay(today);
    setFinished(new Map());
  }
  // El id que se está guardando, para el spinner de SU botón y no de todos.
  const [savingId, setSavingId] = useState<string | null>(null);
  const [, startSaving] = useTransition();

  /** Suma o resta en el inventario. null = no se pudo, y ya está dicho. */
  async function change(id: string, delta: number): Promise<number | null> {
    const r = await safeAction(
      changeInventoryQuantityAction(id, delta),
      "No se pudo guardar.",
    );
    if (r.error || r.quantity === undefined || !r.updatedAt) {
      toast.error(r.error ?? "No se pudo guardar.");
      return null;
    }
    rememberQuantity(id, r.quantity, r.updatedAt);
    // Los platos dicen qué falta, y acaba de cambiar.
    router.refresh();
    return r.quantity;
  }

  function finish(item: SpendItem) {
    vibrateTick();
    setSavingId(item.id);
    const had = latestQuantity(item);
    startSaving(async () => {
      const left = await change(item.id, -had);
      setSavingId(null);
      if (left === null) return;
      // Entretanto se ha repuesto desde otro móvil: no se ha acabado.
      if (left > 0) {
        toast.info(
          `En el inventario quedan ${formatQuantity(left, item.unit)} de ${item.name}`,
        );
        return;
      }
      setFinished((prev) => new Map(prev).set(item.id, item));
      toast(`${item.name}: se acabó`, {
        duration: 5000,
        action: {
          label: "Deshacer",
          onClick: async () => {
            if ((await change(item.id, had)) === null) return;
            setFinished((prev) => {
              const next = new Map(prev);
              next.delete(item.id);
              return next;
            });
          },
        },
      });
    });
  }

  // La página puede ser de antes de un cambio hecho en el inventario.
  const alive = items.filter(
    (i) => !finished.has(i.id) && latestQuantity(i) > 0,
  );
  const inDate = (i: SpendItem) => i.due.state !== "expired";
  return {
    /** Lo que se puede gastar, con lo recién terminado en su sitio. */
    rows: inSpendOrder([...alive, ...finished.values()]).filter(inDate),
    /** Lo caducado, que solo se cuenta. */
    expired: alive.filter((i) => !inDate(i)),
    /** El número del filtro «Gastar pronto» del inventario. */
    count: alive.filter((i) => i.soon).length,
    /** Ids de las filas y de los productos recién terminados. */
    finished,
    finishedProductIds: new Set([...finished.values()].map((i) => i.productId)),
    savingId,
    finish,
  };
}
