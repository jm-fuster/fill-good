"use client";

import { Store, Trash, TrendingDown } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ProductIcon } from "@/components/product-icon";
import { cn } from "@/lib/utils";
import { useSwipeAction } from "@/hooks/use-swipe-action";
import { chainLabel } from "@/features/prices/chains";
import type { ChainSavingsTip } from "@/features/prices/chain-savings";
import { listTotalLabel } from "@/lib/units";
import type { EditableList } from "../list-store";
import type { ListItem } from "../queries";
import { groupByCategory } from "../grouping";
import { QuantityStepper } from "./quantity-stepper";

/**
 * Los artículos de la lista: lo que falta por coger, de una pieza o por pasillos, y
 * debajo lo que ya está en el carro. La comparten `/lista` y la lista sin cuenta.
 */
export function ListRows({
  pending,
  done,
  grouped,
  chainOrder,
  onToggle,
  onEdit,
  onRemove,
  onStep,
}: {
  pending: ListItem[];
  done: ListItem[];
  grouped: boolean;
  /** Orden de pasillos de la tienda elegida, si tiene uno propio. */
  chainOrder?: Record<string, number>;
  onToggle: (id: string, checked: boolean) => void;
  onEdit: (item: ListItem) => void;
  onRemove: (id: string) => void;
  onStep: EditableList["step"];
}) {
  const row = (item: ListItem) => (
    <ListRow
      // La key incluye el estado marcado: al (des)marcar, la fila se desmonta y
      // entra animada en su nueva sección, en vez de teletransportarse (React
      // reutilizaría el nodo con la key sola).
      key={`${item.id}:${item.isChecked ? "c" : "p"}`}
      item={item}
      onToggle={onToggle}
      onEdit={onEdit}
      onRemove={onRemove}
      onStep={onStep}
    />
  );

  return (
    <div className="flex flex-col gap-1">
      {grouped
        ? groupByCategory(pending, chainOrder).map((g) => (
            <section key={g.name} aria-label={g.name}>
              <h2 className="mt-2 mb-1 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                <ProductIcon categoryIcon={g.icon} size={16} />
                {g.name}
              </h2>
              {g.items.map(row)}
            </section>
          ))
        : pending.map(row)}

      {done.length > 0 ? (
        <p className="mt-4 mb-1 text-xs font-medium text-muted-foreground">
          En el carro ({done.length})
        </p>
      ) : null}
      {done.map(row)}
    </div>
  );
}

function ListRow({
  item,
  onToggle,
  onEdit,
  onRemove,
  onStep,
}: {
  item: ListItem;
  onToggle: (id: string, checked: boolean) => void;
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
      className="group relative overflow-hidden rounded-lg animate-in fade-in zoom-in-95 duration-200"
      // Safari no recorta al border-radius del padre cuando un hijo usa
      // transform (bleed de las esquinas del fondo rojo al deslizar); esta
      // máscara fuerza el clip correcto sin afectar a otros navegadores.
      style={{ WebkitMaskImage: "-webkit-radial-gradient(white, black)" }}
    >
      {/* Lo que hay detrás de la fila NO es un fondo decorativo: es el botón que
          destapa el deslizamiento, y quitar es tocarlo. Deslizar no borra (ver
          `useSwipeAction`). */}
      <button
        {...actionProps}
        aria-label={`Quitar ${item.name}`}
        className="absolute inset-y-0 right-0 flex items-center justify-center gap-1.5 bg-destructive text-sm font-medium text-destructive-foreground"
      >
        <Trash className="size-4" aria-hidden />
        Quitar
      </button>
      <div
        className="relative flex items-center gap-1 rounded-lg bg-background"
        {...swipeProps}
      >
        {/* Zona 1: checkbox con área táctil generosa (marca/desmarca).
            htmlFor/id asocian explícitamente el label con el Checkbox de Radix
            (que renderiza un <button>, no un <input> nativo). */}
        <label
          htmlFor={`chk-${item.id}`}
          className="flex min-h-12 shrink-0 cursor-pointer items-center py-1 pr-3 pl-1"
        >
          <Checkbox
            id={`chk-${item.id}`}
            checked={item.isChecked}
            onCheckedChange={(v) => onToggle(item.id, v === true)}
            aria-label={`Marcar ${item.name}`}
            className="size-5"
          />
        </label>
        <span aria-hidden className="flex w-5 shrink-0 justify-center">
          <ProductIcon
            slug={item.productIcon}
            name={item.name}
            categoryIcon={item.categoryIcon}
            size={18}
          />
        </span>
        {/* Zona 2: el texto abre el editor directamente (L5, sin modo edición). */}
        <button
          type="button"
          // El total va en la etiqueta accesible porque el aria-label tapa el
          // texto visible: sin esto, quien navega con lector solo oye "Huevos"
          // y se pierde justo el dato que evita multiplicar de más.
          aria-label={total ? `Editar ${item.name} ${total}` : `Editar ${item.name}`}
          onClick={() => onEdit(item)}
          // `min-w-0` + `break-words`: un nombre sin espacios (hasta 120
          // caracteres válidos) no tiene punto de corte, y el mínimo implícito
          // de flex (min-width: auto) ensancharía la fila entera hasta sacar el
          // stepper y la papelera de la pantalla. Mismo patrón que la tarjeta
          // de inventario.
          className="flex min-h-12 min-w-0 flex-1 items-center text-left text-sm"
        >
          <span
            className={cn(
              "min-w-0 flex-1 break-words underline decoration-dotted decoration-muted-foreground/30 underline-offset-4",
              item.isChecked && "text-muted-foreground line-through",
            )}
          >
            {item.name}
            {/* A qué equivale la línea de verdad: un «1» con pack de 10 repone
                10 ud, y "3 bricks" no dice si es litro y medio o tres. Con
                `nowrap` para que no se parta por dentro y deje el «=» colgando
                al final de una línea con los nombres largos. */}
            {/* El punteado de esta fila significa «toca para editar el nombre»,
                y corriendo bajo el total lo hacía pasar por parte del nombre.
                `inline-block` es lo que de verdad lo corta: la decoración del
                padre se propaga a los hijos EN LÍNEA y un `no-underline` suelto
                no la apaga; hace falta una caja atómica, que es justo por lo que
                los badges de tienda y ahorro son `inline-flex`. */}
            {total ? (
              <span className="ml-1.5 inline-block whitespace-nowrap text-muted-foreground no-underline">
                {total}
              </span>
            ) : null}
            {/* L15: si otra tienda sale más barata (fase 3), el aviso de ahorro
                sustituye al badge neutro (es estrictamente más útil); si no, la
                pista discreta de dónde comprarlo (fase 1/2). */}
            {item.savings ? (
              <SavingsBadge tip={item.savings} />
            ) : item.preferredChain ? (
              <ChainBadge chain={item.preferredChain} />
            ) : null}
          </span>
        </button>
        {/* Stepper inline para cualquier unidad (L9): ±1 en contables, ±¼ kg /
            ±½ l / ±100 g-ml a granel, que ahí muestra también la unidad. */}
        <QuantityStepper
          name={item.name}
          quantity={item.quantity}
          unit={item.unit}
          onStep={(next) => onStep(item.id, (i) => next(i.quantity))}
        />
        {/* Papelera: siempre visible en táctil (móvil, donde no hay hover ni se
            descubre el swipe); en escritorio se oculta y se revela al hover/foco. */}
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Quitar ${item.name}`}
          onClick={() => onRemove(item.id)}
          className="opacity-100 transition-opacity md:pointer-events-none md:opacity-0 md:group-hover:pointer-events-auto md:group-hover:opacity-100 md:group-focus-within:pointer-events-auto md:group-focus-within:opacity-100 md:focus-visible:pointer-events-auto md:focus-visible:opacity-100"
        >
          <Trash aria-hidden className="text-muted-foreground" />
        </Button>
      </div>
    </div>
  );
}

/** Pista discreta de la tienda preferida de un producto (L15). */
function ChainBadge({ chain }: { chain: string }) {
  return (
    <span className="ml-1.5 inline-flex items-center gap-0.5 rounded-md bg-muted px-1.5 py-0.5 align-middle text-[11px] font-medium text-muted-foreground no-underline">
      <Store className="size-3" aria-hidden />
      {chainLabel(chain)}
    </span>
  );
}

/** Aviso de ahorro: otra cadena sale más barata (L15, fase 3; acento de precios). */
function SavingsBadge({ tip }: { tip: ChainSavingsTip }) {
  return (
    <span
      className="ml-1.5 inline-flex items-center gap-0.5 rounded-md bg-chart-3/10 px-1.5 py-0.5 align-middle text-[11px] font-medium text-price no-underline"
      title={`Más barato en ${chainLabel(tip.cheaperChain)} que en ${chainLabel(tip.currentChain)}`}
    >
      <TrendingDown className="size-3" aria-hidden />
      {chainLabel(tip.cheaperChain)} −{tip.savingsPct}%
    </span>
  );
}
