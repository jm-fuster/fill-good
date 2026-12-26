"use client";

import { useState, useTransition } from "react";
import { Check, ShoppingCart } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  ResponsiveModal,
  ResponsiveModalContent,
  ResponsiveModalDescription,
  ResponsiveModalFooter,
  ResponsiveModalHeader,
  ResponsiveModalTitle,
} from "@/components/ui/responsive-modal";
import { safeAction } from "@/lib/action-error";
import { addListItemsAction } from "@/features/shopping-list/actions";
import type { RestockCandidate } from "@/features/shopping-list/queries";
import { confirmCookedDeductionsAction } from "../actions";
import type { CookedDeduction } from "../cooked";
import {
  CookedDeductionsFields,
  deductionCount,
  deductionPayload,
  initialDeductionQty,
} from "./cooked-deductions-fields";
import {
  CookedRestockFields,
  initialRestockSelection,
  restockPayload,
  restockToastMessage,
} from "./cooked-restock-fields";

/**
 * "Lo cocinamos" descuenta ingredientes (M2). Lista los ingredientes con match y
 * stock (cantidad editable, prellenada con la de la receta) y, aparte, los que
 * no se pueden descontar (sin match, sin stock o unidad incompatible). Confirmar
 * ejecuta el descuento FIFO por caducidad. Es opt-out por gesto: el plato ya
 * quedó cocinado; "No descontar" cierra sin tocar el inventario.
 *
 * Si el descuento deja algo a cero o bajo mínimo, el modal NO se cierra: pasa a
 * un segundo paso que ofrece apuntarlo en la lista. Cerrar el círculo aquí es lo
 * que evita el viaje al supermercado sin lo que se acabó anteayer. Es un paso
 * dentro del MISMO modal —vista que sustituye a la anterior, como el "Mover a…"
 * del repaso— porque anidar `ResponsiveModal` hace que el segundo se cierre solo.
 */
export type DeductionData = { recipeName: string; items: CookedDeduction[] };

/**
 * Estado del flujo «descontar → ¿lo apuntamos?» tras marcar un plato como
 * cocinado. Va en un hook y no dentro de un modal porque se pinta en dos
 * sitios: en su propio modal (el ✔ de la celda o de la tira, que no tienen
 * ningún panel abierto) y como VISTA del panel del plato (ver
 * `EditEntryDrawer`), que es la única forma de encadenarlo sin que se cierre
 * solo.
 */
export function useDeductionFlow(data: DeductionData | null, onDone: () => void) {
  const [qty, setQty] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();
  /*
    Segundo paso: lo que se ha quedado sin existencias al descontar. Que no sea
    null significa además que el descuento YA está aplicado, así que a partir de
    ahí cerrar de cualquier forma (botón o gesto) tiene que refrescar los datos.
  */
  const [restock, setRestock] = useState<RestockCandidate[] | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  // Al abrir con un conjunto nuevo, prellenar cantidades de los descontables.
  const [lastKey, setLastKey] = useState<string | null>(null);
  const key = data ? data.items.map((i) => i.key).join(",") : null;
  if (key !== lastKey) {
    setLastKey(key);
    setQty(initialDeductionQty(data?.items ?? []));
    setRestock(null);
    setSelected(new Set());
  }

  const items = data?.items ?? [];
  const count = deductionCount(items, qty);

  function confirm() {
    if (!data) return;
    startTransition(async () => {
      const r = await safeAction(
        confirmCookedDeductionsAction(deductionPayload(items, qty)),
        "No se pudo descontar del inventario.",
      );
      if (r.error) {
        toast.error(r.error);
        return;
      }
      const n = r.deducted ?? 0;
      toast.success(
        n === 0
          ? "No se descontó nada"
          : n === 1
            ? "Descontado 1 ingrediente"
            : `Descontados ${n} ingredientes`,
      );
      const ranOut = r.restock ?? [];
      if (ranOut.length > 0) {
        setRestock(ranOut);
        setSelected(initialRestockSelection(ranOut));
        return;
      }
      onDone();
    });
  }

  function addToList() {
    if (!restock) return;
    startTransition(async () => {
      const r = await safeAction(
        addListItemsAction(restockPayload(restock, selected)),
        "No se pudo apuntar en la lista.",
      );
      if (r.error) {
        toast.error(r.error);
        return;
      }
      toast.success(restockToastMessage(r));
      onDone();
    });
  }

  return {
    items,
    qty,
    setQty,
    restock,
    selected,
    setSelected,
    pending,
    count,
    confirm,
    addToList,
    /** El descuento ya se escribió: cerrar tiene que refrescar. */
    applied: restock !== null,
  };
}

type DeductionFlow = ReturnType<typeof useDeductionFlow>;

export function deductionTitle(flow: DeductionFlow): string {
  return flow.restock ? "¿Lo apuntamos?" : "Descontar del inventario";
}

export function deductionDescription(
  flow: DeductionFlow,
  recipeName: string | undefined,
): string {
  return flow.restock
    ? "Al cocinar se te ha terminado esto. Desmarca lo que no quieras apuntar."
    : `Ajusta lo que has gastado de «${recipeName ?? ""}». Se descuenta del lote que caduca antes. Desmarcar «cocinado» no repone el stock.`;
}

/**
 * Los dos pasos (campos y botones), sin modal alrededor ni cabecera: quien los
 * monta pone el título con `deductionTitle`/`deductionDescription`.
 */
export function CookedDeductionsSteps({
  flow,
  onSkip,
  onDone,
}: {
  flow: DeductionFlow;
  /** «No descontar»: el plato se queda cocinado y la despensa, como estaba. */
  onSkip: () => void;
  onDone: () => void;
}) {
  const { restock, selected, setSelected, pending, count } = flow;
  return (
    <>
      {/* Con `key`, porque son dos listas: compartiendo el hueco, la segunda se
          abría por donde se había dejado la primera. */}
      <div
        key={restock ? "restock" : "deduct"}
        className="flex max-h-[55vh] flex-col gap-3 overflow-y-auto px-4"
      >
        {restock ? (
          <CookedRestockFields
            candidates={restock}
            selected={selected}
            onToggle={(productId, on) =>
              setSelected((prev) => {
                const next = new Set(prev);
                if (on) next.add(productId);
                else next.delete(productId);
                return next;
              })
            }
          />
        ) : (
          <CookedDeductionsFields
            items={flow.items}
            qty={flow.qty}
            onQtyChange={(k, value) =>
              flow.setQty((prev) => ({ ...prev, [k]: value }))
            }
          />
        )}
      </div>

      <ResponsiveModalFooter className="gap-2">
        {restock ? (
          <>
            <Button
              type="button"
              size="lg"
              onClick={flow.addToList}
              disabled={selected.size === 0}
              loading={pending}
            >
              <ShoppingCart aria-hidden />
              {/* Con `<= 1` el cero decía «Apuntar 1»: con nada marcado el botón
                  (deshabilitado) prometía apuntar algo. */}
              {pending
                ? "Apuntando…"
                : selected.size === 0
                  ? "Apuntar en la lista"
                  : selected.size === 1
                    ? "Apuntar 1 en la lista"
                    : `Apuntar ${selected.size} en la lista`}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={onDone}
              disabled={pending}
            >
              Ahora no
            </Button>
          </>
        ) : (
          <>
            <Button
              type="button"
              size="lg"
              onClick={flow.confirm}
              disabled={count === 0}
              loading={pending}
            >
              <Check aria-hidden />
              {pending
                ? "Descontando…"
                : count === 0
                  ? "Descontar"
                  : count === 1
                    ? "Descontar 1 ingrediente"
                    : `Descontar ${count} ingredientes`}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={onSkip}
              disabled={pending}
            >
              No descontar
            </Button>
          </>
        )}
      </ResponsiveModalFooter>
    </>
  );
}

/**
 * El descuento en su propio modal: para el ✔ de la celda o de la tira, que
 * marcan sin tener ningún panel abierto. Desde el panel del plato NO se usa
 * (ahí es una vista del mismo panel, ver `EditEntryDrawer`).
 */
export function CookedDeductionsDrawer({
  data,
  onClose,
  onDone,
}: {
  data: DeductionData | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const flow = useDeductionFlow(data, onDone);
  return (
    <ResponsiveModal
      open={data !== null}
      // Con el descuento ya aplicado, cerrar sin apuntar sigue necesitando
      // refresco: el inventario cambió aunque no se apunte nada.
      onOpenChange={(o) => !o && (flow.applied ? onDone() : onClose())}
    >
      <ResponsiveModalContent>
        <ResponsiveModalHeader>
          <ResponsiveModalTitle>{deductionTitle(flow)}</ResponsiveModalTitle>
          <ResponsiveModalDescription>
            {deductionDescription(flow, data?.recipeName)}
          </ResponsiveModalDescription>
        </ResponsiveModalHeader>
        <CookedDeductionsSteps flow={flow} onSkip={onClose} onDone={onDone} />
      </ResponsiveModalContent>
    </ResponsiveModal>
  );
}
