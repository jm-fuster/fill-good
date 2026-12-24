"use client";

import { useEffect, useRef, useState } from "react";
import { Trash } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  ResponsiveModal,
  ResponsiveModalClose,
  ResponsiveModalContent,
  ResponsiveModalFooter,
  ResponsiveModalHeader,
  ResponsiveModalDescription,
  ResponsiveModalTitle,
} from "@/components/ui/responsive-modal";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  defaultListQuantity,
  effectivePackSize,
  formatPurchaseQuantity,
  formatQuantity,
  listTotalLabel,
  roundQuantity,
  UNIT_OPTIONS,
} from "@/lib/units";
import { actionErrorMessage } from "@/lib/action-error";
import type { UnitType } from "@/lib/supabase/types";
import type { ListStore } from "../list-store";
import { MAX_QUANTITY } from "../outbox";
import type { ListItem } from "../queries";
import { updateListItemAction } from "../actions";

export function EditListItemDrawer({
  list,
  item,
  open,
  onOpenChange,
  onRemove,
}: {
  list: ListStore<ListItem>;
  item: ListItem;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Quitar de la lista con ventana de "Deshacer" (L6). */
  onRemove: (id: string) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  /*
    «Quitar de la lista» pide un segundo toque, como «Eliminar del inventario» en
    la ficha del producto (edit-item-drawer.tsx), que es su hermano: el mismo
    sheet de edición con el destructivo en el pie. Antes cerraba y quitaba al
    primero, y el botón está entre «Guardar cambios» y «Cancelar».
  */
  const [confirmRemove, setConfirmRemove] = useState(false);
  const confirmTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current);
    },
    [],
  );
  // Al cerrar, el botón vuelve a su estado normal (patrón de ajuste en render).
  const [prevOpen, setPrevOpen] = useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (!open) setConfirmRemove(false);
  }

  // Unidad y cantidad controladas para poder decir a qué equivale la línea
  // mientras se teclea. Se resincronizan comparando el propio item —y no sus
  // campos— porque dos artículos distintos pueden compartir unidad y cantidad, y
  // ahí una comparación por valor no detectaría el cambio.
  const [unit, setUnit] = useState<UnitType>(item.unit ?? "ud");
  const [quantity, setQuantity] = useState(item.quantity?.toString() ?? "");
  const [shownItem, setShownItem] = useState(item);
  if (shownItem !== item) {
    setShownItem(item);
    setUnit(item.unit ?? "ud");
    setQuantity(item.quantity?.toString() ?? "");
  }

  // Pack (F4): con él, la cantidad de la lista cuenta COMPRAS, no unidades. Se
  // resuelve contra la unidad ELEGIDA aquí, no la guardada: pasar el artículo a
  // kg desactiva el pack, y el aviso tiene que caerse con él.
  const pack = effectivePackSize(unit, item.packSize);
  const typed = quantity.trim() === "" ? Number.NaN : Number(quantity);
  const total = listTotalLabel(
    Number.isFinite(typed) ? typed : null,
    unit,
    item.content ?? null,
    item.packSize ?? null,
  );
  // Con cantidad, la equivalencia completa ("2 packs = 20 ud"); sin ella, al
  // menos el factor, que es lo que hay que saber ANTES de escribir el número.
  const equivalence = total
    ? `${formatPurchaseQuantity(typed, unit, item.packSize ?? null)} ${total}`
    : pack
      ? `Viene en pack de ${formatQuantity(pack, "ud")}.`
      : null;

  function saved() {
    toast.success("Cambios guardados");
    onOpenChange(false);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setError(null);

    const amount =
      quantity.trim() === "" ? null : roundQuantity(Number(quantity));
    if (amount !== null && !(amount > 0 && amount <= MAX_QUANTITY)) {
      setError("Cantidad no válida.");
      return;
    }
    // La cantidad y la unidad son de esta línea: se guardan como el resto de la
    // lista, al instante y aunque no haya cobertura.
    if (String(formData.get("name")).trim() === item.name) {
      if (!list.items().some((i) => i.id === item.id)) {
        setError("Ese artículo ya no está en la lista.");
        return;
      }
      list.change(item.id, {
        quantity: amount ?? defaultListQuantity(unit),
        unit,
      });
      saved();
      return;
    }

    // El nombre es el del producto en todo el hogar y puede chocar con otro, así
    // que eso lo decide el servidor. Antes tiene que conocer la fila tal como se
    // ve: puede haberse apuntado aquí hace un momento.
    setPending(true);
    try {
      if (!(await list.flush())) {
        setError(
          "Sin conexión no se puede cambiar el nombre. La cantidad y la unidad, sí.",
        );
        return;
      }
      const result = await updateListItemAction({}, formData);
      if (result.error) {
        setError(result.error);
        return;
      }
      // Sin `router.refresh()`: la acción ya revalida `/lista` y devuelve la
      // página con el nombre nuevo.
      saved();
    } catch (err) {
      setError(actionErrorMessage("No se pudieron guardar los cambios.", err));
    } finally {
      setPending(false);
    }
  }

  function handleDelete() {
    if (!confirmRemove) {
      setConfirmRemove(true);
      if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current);
      confirmTimerRef.current = setTimeout(() => setConfirmRemove(false), 5000);
      return;
    }
    if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current);
    setConfirmRemove(false);
    // Cierra el drawer y quita la línea, con su "Deshacer" (L6).
    onOpenChange(false);
    onRemove(item.id);
  }

  return (
    <ResponsiveModal open={open} onOpenChange={onOpenChange}>
      <ResponsiveModalContent>
        <ResponsiveModalHeader>
          <ResponsiveModalTitle>Editar producto</ResponsiveModalTitle>
          {/* Sin descripción el diálogo no tenía nada que lo describiera (y
              Radix/vaul avisan). Dice además qué se edita: la línea de esta
              lista, que es lo que «Quitar de la lista» quita. */}
          <ResponsiveModalDescription>
            Nombre, cantidad y unidad de esta línea de la lista.
          </ResponsiveModalDescription>
        </ResponsiveModalHeader>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4 px-4">
          <input type="hidden" name="itemId" value={item.id} />

          <div className="flex flex-col gap-2">
            <Label htmlFor="edit-list-name">Producto</Label>
            <Input
              id="edit-list-name"
              name="name"
              required
              maxLength={120}
              autoComplete="off"
              defaultValue={item.name}
              aria-describedby={
                item.productId ? "edit-list-name-hint" : undefined
              }
            />
            {/* El ítem vinculado muestra el nombre del producto, así que
                editarlo aquí lo renombra en todo el hogar. Decirlo evita la
                sorpresa de ver cambiado el inventario sin haber entrado. */}
            {item.productId ? (
              <p
                id="edit-list-name-hint"
                className="text-xs text-muted-foreground"
              >
                Cambiarlo renombra el producto también en el inventario.
              </p>
            ) : null}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-2">
              <Label htmlFor="edit-list-quantity">
                Cantidad{" "}
                <span className="text-muted-foreground">(opcional)</span>
              </Label>
              <Input
                id="edit-list-quantity"
                name="quantity"
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                aria-describedby={
                  equivalence ? "edit-list-equivalence" : undefined
                }
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="edit-list-unit">Unidad</Label>
              <Select
                value={unit}
                onValueChange={(v) => setUnit(v as UnitType)}
                name="unit"
              >
                <SelectTrigger id="edit-list-unit" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {UNIT_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Fuera del grid a propósito: a media columna la frase se parte en
              tres líneas justo cuando más se necesita leer de un golpe. */}
          {equivalence ? (
            <p
              id="edit-list-equivalence"
              className="-mt-2 text-xs text-muted-foreground"
            >
              {equivalence}
            </p>
          ) : null}

          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}

          <ResponsiveModalFooter className="gap-2 px-0">
            <Button type="submit" size="lg" loading={pending}>
              {pending ? "Guardando…" : "Guardar cambios"}
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={handleDelete}
              disabled={pending}
              aria-live="polite"
            >
              <Trash aria-hidden />
              {confirmRemove ? "¿Seguro? Quitar de la lista" : "Quitar de la lista"}
            </Button>
            <ResponsiveModalClose asChild>
              <Button type="button" variant="ghost">
                Cancelar
              </Button>
            </ResponsiveModalClose>
          </ResponsiveModalFooter>
        </form>
      </ResponsiveModalContent>
    </ResponsiveModal>
  );
}
