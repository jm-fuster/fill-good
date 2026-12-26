"use client";

import { Trash } from "lucide-react";

import { NivelCount } from "@/components/nivel-count";
import { Button } from "@/components/ui/button";
import { useSwipeAction } from "@/hooks/use-swipe-action";
import { listTotalLabel } from "@/lib/units";
import { cn } from "@/lib/utils";
import { groupByCategory } from "../grouping";
import type { EditableList } from "../list-store";
import { sortSyncedItems } from "../list-sync";
import type { ListItem } from "../queries";
import { ChainBadge, SavingsBadge } from "./list-badges";
import type { ListRowsProps } from "./list-rows";
import { QuantityStepper } from "./quantity-stepper";
import { useSettling } from "./use-settling";
import { VesselCheckbox } from "./vessel-checkbox";

/**
 * Los artículos de la lista en Nivel. El dibujo es la casilla: vacío es lo que falta
 * y se llena al cogerlo.
 */
export function NivelListRows({
  pending,
  done,
  grouped,
  chainOrder,
  onToggle,
  onEdit,
  onRemove,
  onStep,
}: ListRowsProps) {
  const { hold, inCart } = useSettling();

  function toggle(item: ListItem) {
    hold(item);
    onToggle(item.id, !item.isChecked);
  }

  const items = sortSyncedItems([...pending, ...done], { checkedLast: false });
  const toBuy = items.filter((item) => !inCart(item));
  const cart = items.filter(inCart);

  const row = (item: ListItem) => (
    <NivelListRow
      // Con el sitio en la clave, al cambiar de sección la fila entra animada.
      key={`${item.id}:${inCart(item) ? "c" : "p"}`}
      item={item}
      onToggle={toggle}
      onEdit={onEdit}
      onRemove={onRemove}
      onStep={onStep}
    />
  );

  return (
    <div className="flex flex-col">
      {cart.length === 0 ? (
        <p className="text-sm text-muted-foreground print:hidden">
          Toca el dibujo de lo que vayas cogiendo.
        </p>
      ) : null}
      {grouped
        ? groupByCategory(toBuy, chainOrder).map((group) => (
            <section
              key={group.name}
              aria-label={group.name}
              className="mt-4 first:mt-0"
            >
              <h2 className="mb-0.5 text-[15px] font-bold">{group.name}</h2>
              {group.items.map(row)}
            </section>
          ))
        : toBuy.map(row)}

      {cart.length > 0 ? (
        <h2 className="mt-6 mb-1.5 flex items-center gap-2 text-[19px] font-bold tracking-[-0.01em] first:mt-0">
          En el carro
          <NivelCount>{cart.length}</NivelCount>
        </h2>
      ) : null}
      {cart.map(row)}
    </div>
  );
}

function NivelListRow({
  item,
  onToggle,
  onEdit,
  onRemove,
  onStep,
}: {
  item: ListItem;
  onToggle: (item: ListItem) => void;
  onEdit: (item: ListItem) => void;
  onRemove: (id: string) => void;
  onStep: EditableList["step"];
}) {
  const { swipeProps, actionProps } = useSwipeAction(() => onRemove(item.id));
  const total = listTotalLabel(
    item.quantity,
    item.unit,
    item.content ?? null,
    item.packSize ?? null,
  );

  return (
    <div
      className="group relative animate-in overflow-hidden rounded-lg duration-200 fade-in zoom-in-95"
      // Safari no recorta al radio del padre cuando un hijo lleva `transform`.
      style={{ WebkitMaskImage: "-webkit-radial-gradient(white, black)" }}
    >
      {/* Deslizar solo lo destapa; quitar es tocarlo (ver `useSwipeAction`). */}
      <button
        {...actionProps}
        aria-label={`Quitar ${item.name}`}
        className="absolute inset-y-0 right-0 flex items-center justify-center gap-1.5 bg-destructive text-sm font-semibold text-destructive-foreground"
      >
        <Trash className="size-4" aria-hidden />
        Quitar
      </button>
      <div
        className="relative flex min-h-13.5 items-center bg-background"
        {...swipeProps}
      >
        <VesselCheckbox
          item={item}
          onCheckedChange={() => onToggle(item)}
          aria-label={`Marcar ${item.name}`}
        />
        <button
          type="button"
          // La etiqueta tapa el texto de dentro, así que el total va también aquí.
          aria-label={total ? `Editar ${item.name} ${total}` : `Editar ${item.name}`}
          onClick={() => onEdit(item)}
          className="-ml-1.5 flex min-w-0 flex-1 items-center self-stretch rounded-control pl-1.5 text-left leading-tight font-medium -outline-offset-2"
        >
          <span
            className={cn(
              "min-w-0 flex-1 break-words",
              item.isChecked && "text-muted-foreground line-through",
            )}
          >
            {item.name}
            {total ? (
              <span className="ml-1.5 inline-block whitespace-nowrap text-muted-foreground no-underline">
                {total}
              </span>
            ) : null}
            {item.savings ? (
              <SavingsBadge tip={item.savings} />
            ) : item.preferredChain ? (
              <ChainBadge chain={item.preferredChain} />
            ) : null}
          </span>
        </button>
        <QuantityStepper
          name={item.name}
          quantity={item.quantity}
          unit={item.unit}
          onStep={(next) => onStep(item.id, (i) => next(i.quantity))}
        />
        {/* En escritorio sale al pasar por la fila; en el móvil no hay ratón que lo
            descubra y está siempre. */}
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Quitar ${item.name}`}
          onClick={() => onRemove(item.id)}
          className="transition-opacity md:pointer-events-none md:opacity-0 md:group-focus-within:pointer-events-auto md:group-focus-within:opacity-100 md:group-hover:pointer-events-auto md:group-hover:opacity-100"
        >
          <Trash aria-hidden className="text-muted-foreground" />
        </Button>
      </div>
    </div>
  );
}
