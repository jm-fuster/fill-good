"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { usedUpNote } from "@/features/inventory/restock";
import { useLeave } from "@/hooks/use-leave";
import { safeAction } from "@/lib/action-error";
import { checkoutAction } from "../actions";
import type { ListStore } from "../list-store";
import type { SyncedItem } from "../list-sync";

/**
 * Lógica de "Finalizar compra" compartida por la CheckoutBar de `/lista` y el
 * footer del modo compra (L7). Vuelca lo marcado al inventario y lleva a «Qué
 * gastar primero»; si no hay ids, `exitTo` decide a dónde se va (modo
 * compra → `/lista`). Sin él se queda donde está.
 *
 * `origen=lista` distingue esta entrada a esa pantalla de la que llega tras
 * confirmar un ticket: solo aquí tiene sentido ofrecer escanearlo (quien viene
 * de un ticket ya lo ha hecho).
 */
export function useCheckout<T extends SyncedItem>(
  list: ListStore<T>,
  exitTo?: string,
) {
  const router = useRouter();
  const { leave, leaving } = useLeave();
  const [pending, startTransition] = useTransition();

  function checkout() {
    startTransition(async () => {
      // La compra la cierra el servidor con lo que ÉL tiene marcado: lo que se
      // ha tocado aquí y aún no se ha enviado se quedaría fuera.
      if (!(await list.flush())) {
        toast.error("No se puede finalizar sin conexión", {
          description:
            "Lo que has marcado está guardado en este móvil. Termina la compra cuando vuelva la cobertura.",
          duration: 8000,
        });
        return;
      }
      const r = await safeAction(
        checkoutAction(),
        "No se pudo finalizar la compra.",
      );
      if (r?.error) {
        toast.error(r.error);
        return;
      }
      // Fuera ya, sin esperar al aviso del servidor: si se vuelve a abrir la
      // lista sin cobertura, la copia del móvil no puede traer lo comprado.
      list.discard(r.doneIds ?? []);
      // Conflictos de unidad o líneas que no llegaron al inventario: la compra
      // se cierra igual, pero esto no puede pasar en silencio.
      if (r.warning) toast.warning(r.warning, { duration: 8000 });
      // Con cero no se celebra: «0 productos añadidos» salía en verde, y sin
      // aviso delante parecía que todo había ido bien.
      const added = r.added ?? 0;
      const usedUp = usedUpNote(r.usedUp ?? []);
      if (added > 0) {
        toast.success(
          `${added} producto${added === 1 ? "" : "s"} añadido${
            added === 1 ? "" : "s"
          } al inventario`,
          usedUp ? { description: usedUp, duration: 8000 } : undefined,
        );
      } else if (!r.warning) {
        toast.info("No se ha añadido nada al inventario.");
      }
      const ids = r.inventoryItemIds ?? [];
      const next =
        ids.length > 0
          ? `/inventario/revision?items=${ids.join(",")}&origen=lista`
          : exitTo;
      // El modo compra se acaba con la compra: no se deja detrás.
      if (next && exitTo) leave(next, { saved: true });
      else if (next) router.push(next);
    });
  }

  return { checkout, pending: pending || leaving };
}
