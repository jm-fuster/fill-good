"use client";

import { useRef } from "react";
import { Check, Minus, Plus, ShoppingCart } from "lucide-react";

import { NivelProductIcon } from "@/components/nivel-icon";
import { Button } from "@/components/ui/button";
import type { useSwipeAction } from "@/hooks/use-swipe-action";
import { cn } from "@/lib/utils";
import { contentTotalLabel, stepLabel } from "@/lib/units";
import { levelLabel, levelOf } from "../level";
import type { InventoryEntry } from "../queries";
import { DOUBTFUL_QUESTION, type Due } from "../status";

/** Lo que tarda el botón de la izquierda en dejarse pulsar al cambiar de función. */
const CART_ARMS_MS = 600;

/**
 * La tarjeta del inventario en Nivel. Solo pinta: el estado, las escrituras y el
 * panel de editar son los de `InventoryItemCard`.
 *
 * Cuánto queda lo dice el dibujo y, en palabras, la línea de debajo del nombre, así
 * que entre el «−» y el «+» no hay cifra. El color del líquido avisa de la prisa y
 * se repite en el texto, que es lo que se lee sin distinguir colores.
 */
export function NivelItemCard({
  entry,
  due,
  low,
  doubtful,
  useSoon,
  inList,
  listBusy,
  stateLabel,
  swipe,
  onEdit,
  onStep,
  onToggleList,
}: {
  /** Con la cantidad y el máximo al momento, no los de la carga. */
  entry: InventoryEntry;
  /** Lo que haya que decir de su fecha, o null. */
  due: Due | null;
  low: boolean;
  /** Puede que ya no quede: se pregunta. */
  doubtful: boolean;
  useSoon: boolean;
  inList: boolean;
  listBusy: boolean;
  /** El estado en una frase, para el lector de pantalla. */
  stateLabel: string;
  swipe: ReturnType<typeof useSwipeAction>;
  onEdit: () => void;
  /** Un «−» o un «+». */
  onStep: (direction: -1 | 1) => void;
  onToggleList: () => void;
}) {
  const { armed, swipeProps, actionProps } = swipe;
  const { productName: name, quantity, unit } = entry;
  const emptied = quantity <= 0;
  const amount = levelLabel(entry);
  const total = contentTotalLabel(
    quantity,
    unit,
    entry.contentSize !== null && entry.contentUnit !== null
      ? {
          size: entry.contentSize,
          unit: entry.contentUnit,
          estimate: entry.contentIsEstimate,
        }
      : null,
  );
  const expired = due?.state === "expired";
  const soon = due?.state === "soon" || useSoon;

  const notes = [
    due && {
      text: due.label,
      className: expired
        ? "text-destructive"
        : due.state === "soon"
          ? "text-warning"
          : "font-medium text-muted-foreground",
    },
    // De un bote a medias ya se dice «Queda poco».
    low && !(unit === "ud" && quantity < 1)
      ? { text: "Quedan pocas", className: "text-warning" }
      : null,
    useSoon ? { text: "Consumir pronto", className: "text-warning" } : null,
    doubtful
      ? {
          text: DOUBTFUL_QUESTION,
          className: "font-medium text-muted-foreground",
        }
      : null,
  ].filter((note) => note !== null);

  /*
    A cero no hay nada que bajar, y en el sitio del «−» sale el carrito. Es el mismo
    botón, para que el foco no se pierda al cambiar; y tarda un momento en dejarse
    pulsar, que quien vacía algo a toques seguidos suele dar uno de más.
  */
  const emptiedAt = useRef(-Infinity);
  const cartLabel = inList
    ? `Quitar ${name} de la lista de la compra`
    : `Añadir ${name} a la lista de la compra`;

  return (
    <div
      className="relative overflow-hidden rounded-xl"
      // Safari no recorta al radio del padre cuando un hijo lleva `transform`.
      style={{ WebkitMaskImage: "-webkit-radial-gradient(white, black)" }}
    >
      <button
        {...actionProps}
        className={cn(
          "absolute inset-y-0 left-0 flex items-center justify-center text-sm font-semibold",
          inList
            ? "bg-destructive text-destructive-foreground"
            : "bg-liquid text-on-liquid",
        )}
      >
        <span
          className={cn(
            "flex items-center gap-1.5 transition duration-150 motion-reduce:transition-none",
            armed ? "scale-105 opacity-100" : "scale-95 opacity-60",
          )}
        >
          <ShoppingCart className="size-4" aria-hidden />
          {inList ? "Quitar" : "A la lista"}
        </span>
      </button>

      <div
        className="flex h-full min-h-19.5 items-center gap-2 rounded-xl bg-card py-2.5 pr-3 pl-3.5"
        {...swipeProps}
      >
        <button
          type="button"
          onClick={onEdit}
          className="flex min-w-0 flex-1 items-center gap-3.5 self-stretch text-left"
          aria-label={
            stateLabel ? `Editar ${name}, ${stateLabel}` : `Editar ${name}`
          }
        >
          <span className="relative flex shrink-0">
            <NivelProductIcon
              slug={entry.productIcon}
              name={name}
              categoryIcon={entry.categoryIcon}
              size={52}
              level={levelOf(entry)}
              tone={expired ? "expired" : soon ? "soon" : undefined}
            />
            {inList && !emptied ? (
              <span className="absolute -right-1.5 -bottom-1 flex size-5 items-center justify-center rounded-tag bg-primary text-primary-foreground ring-2 ring-card">
                <ShoppingCart className="size-3" aria-hidden />
              </span>
            ) : null}
          </span>
          <span className="min-w-0 flex-1">
            <span
              className={cn(
                "line-clamp-2 leading-tight font-semibold break-words",
                emptied && "text-muted-foreground",
              )}
            >
              {name}
            </span>
            <span className="mt-0.5 block text-sm leading-snug text-muted-foreground">
              {[amount, total, emptied && inList && "en la lista"]
                .filter(Boolean)
                .join(" · ")}
            </span>
            {notes.length > 0 ? (
              <span className="mt-0.5 flex flex-wrap gap-x-2 text-[13px] leading-snug font-semibold">
                {notes.map((note) => (
                  <span key={note.text} className={note.className}>
                    {note.text}
                  </span>
                ))}
              </span>
            ) : null}
          </span>
        </button>

        <div className="flex shrink-0 gap-1">
          <Button
            variant={emptied && !inList ? "default" : "secondary"}
            size="icon"
            className={cn(
              emptied && inList && "bg-liquid text-on-liquid hover:bg-liquid",
            )}
            aria-label={
              emptied ? cartLabel : `Quitar ${stepLabel(unit)} de ${name}`
            }
            loading={emptied && listBusy}
            onClick={(event) => {
              if (!emptied) {
                emptiedAt.current = event.timeStamp;
                onStep(-1);
              } else if (event.timeStamp - emptiedAt.current > CART_ARMS_MS) {
                onToggleList();
              }
            }}
          >
            {!emptied ? (
              <Minus aria-hidden />
            ) : inList ? (
              <Check aria-hidden />
            ) : (
              <ShoppingCart aria-hidden />
            )}
          </Button>
          <span className="sr-only" aria-live="polite">
            {amount}
          </span>
          <Button
            variant="secondary"
            size="icon"
            aria-label={`Añadir ${stepLabel(unit)} de ${name}`}
            onClick={() => onStep(1)}
          >
            <Plus aria-hidden />
          </Button>
        </div>
      </div>
    </div>
  );
}
