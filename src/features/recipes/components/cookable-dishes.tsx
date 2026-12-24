"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarPlus,
  Check,
  ChevronRight,
  ShoppingCart,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  ResponsiveModal,
  ResponsiveModalClose,
  ResponsiveModalContent,
  ResponsiveModalDescription,
  ResponsiveModalFooter,
  ResponsiveModalHeader,
  ResponsiveModalTitle,
} from "@/components/ui/responsive-modal";
import { safeAction } from "@/lib/action-error";
import { expiryLabel } from "@/lib/dates";
import { vibrateTick } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import type { Dish, DishGroup, DishIngredient, Urgency } from "../cookable";
import {
  addDishMissingToListAction,
  planDishTodayAction,
} from "../cookable-actions";
import { amountLabel } from "./recipe-cooking";

/** Platos que se ven de cada grupo antes de pedir el resto. */
const VISIBLE_DISHES = 6;

const SLOT_PHRASE: Record<string, string> = {
  breakfast: "para el desayuno",
  lunch: "para la comida",
  dinner: "para la cena",
};

function groupTitle(away: number): string {
  if (away === 0) return "Con lo que tienes";
  return away === 1 ? "Te falta una cosa" : `Te faltan ${away} cosas`;
}

function names(ingredients: DishIngredient[]): string {
  return ingredients.map((i) => i.name).join(", ");
}

/** Lo que sale de la despensa, o lo que no: es lo que explica por qué está ahí. */
function dishLine(dish: Dish): string {
  const needed = dish.ingredients.filter((i) => !i.optional);
  if (dish.away === 0) {
    return names(needed.filter((i) => i.status === "stock" && !i.basic));
  }

  const toBuy = needed.filter((i) => i.status === "missing");
  const onList = needed.filter((i) => i.status === "list");
  return [
    toBuy.length > 0 ? `Te falta: ${names(toBuy)}` : null,
    onList.length > 0 ? `Ya en la lista: ${names(onList)}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

function urgencyLabel({ days }: Urgency): string {
  return days === null ? "Consumir pronto" : expiryLabel(days);
}

/** El ingrediente que antes se pasa; sin fecha va detrás de los que la tienen. */
function mostUrgent(dish: Dish): DishIngredient | null {
  const when = (i: DishIngredient) => i.urgency?.days ?? Infinity;
  return dish.ingredients
    .filter((i) => i.urgency !== null)
    .reduce<DishIngredient | null>(
      (first, i) => (first === null || when(i) < when(first) ? i : first),
      null,
    );
}

/**
 * Los platos que salen con la despensa, agrupados por lo que les falta, y la
 * ficha de cada uno. La ficha se busca por la clave en los grupos que llegan del
 * servidor, así que al apuntar algo en la lista se actualiza sin cerrarse.
 */
export function CookableDishes({
  groups,
  todayRecipeIds,
}: {
  groups: DishGroup[];
  /** Recetas que ya están en el menú de hoy. */
  todayRecipeIds: string[];
}) {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<Dish | null>(null);
  const pickedRow = useRef<HTMLButtonElement | null>(null);
  // Si el plato ha dejado de salir (lo que lo sostenía se ha gastado en el otro
  // móvil), la ficha sigue enseñando lo último que se supo de él.
  const dish =
    picked &&
    (groups.flatMap((g) => g.dishes).find((d) => d.key === picked.key) ??
      picked);

  return (
    <>
      <div className="flex flex-col gap-6">
        {groups.map((group) => (
          <DishGroupSection
            key={group.away}
            group={group}
            onPick={(d, row) => {
              pickedRow.current = row;
              setPicked(d);
              setOpen(true);
            }}
          />
        ))}
      </div>
      <ResponsiveModal open={open} onOpenChange={setOpen}>
        {/* La lista se recorre abriendo un plato tras otro, así que el foco entra
            en la ficha —en móvil el panel no lo coge solo y el teclado seguía en
            la lista de detrás— y al cerrarla vuelve al plato, no al principio. */}
        <ResponsiveModalContent
          className="outline-none"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            (event.target as HTMLElement).focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            pickedRow.current?.focus();
          }}
        >
          {dish ? (
            <DishDetails
              dish={dish}
              plannedToday={todayRecipeIds.includes(dish.ref.id)}
              onClose={() => setOpen(false)}
            />
          ) : null}
        </ResponsiveModalContent>
      </ResponsiveModal>
    </>
  );
}

function DishGroupSection({
  group,
  onPick,
}: {
  group: DishGroup;
  onPick: (dish: Dish, row: HTMLButtonElement) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const { away, dishes } = group;
  const visible = showAll ? dishes : dishes.slice(0, VISIBLE_DISHES);
  const headingId = `platos-${away}`;

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h2 id={headingId} className="flex items-baseline gap-1.5 font-semibold">
        {groupTitle(away)}{" "}
        <span className="text-sm font-normal text-muted-foreground">
          ({dishes.length})
        </span>
      </h2>
      <ul className="flex flex-col gap-2 lg:grid lg:grid-cols-2 lg:gap-3 xl:grid-cols-3">
        {visible.map((dish) => (
          <li key={dish.key}>
            <DishRow dish={dish} onPick={(row) => onPick(dish, row)} />
          </li>
        ))}
      </ul>
      {dishes.length > VISIBLE_DISHES ? (
        <Button
          type="button"
          variant="ghost"
          aria-expanded={showAll}
          onClick={() => setShowAll((v) => !v)}
          className="self-center"
        >
          {showAll ? "Ver menos" : `Ver los ${dishes.length}`}
        </Button>
      ) : null}
    </section>
  );
}

function DishRow({
  dish,
  onPick,
}: {
  dish: Dish;
  onPick: (row: HTMLButtonElement) => void;
}) {
  const urgent = mostUrgent(dish);
  return (
    <button
      type="button"
      onClick={(event) => onPick(event.currentTarget)}
      className="flex h-full w-full items-center gap-3 rounded-xl border bg-card p-3 text-left transition-colors hover:bg-muted"
    >
      {/* Arriba y no centrado: en escritorio las tarjetas de una fila igualan la
          altura, y los nombres tienen que quedar en la misma línea. */}
      <span className="flex min-w-0 flex-1 flex-col gap-1 self-start">
        <span className="font-medium text-balance">{dish.name}</span>
        <span className="line-clamp-2 text-sm text-muted-foreground">
          {dishLine(dish)}
        </span>
        {urgent || dish.ref.kind === "saved" ? (
          <span className="flex flex-wrap gap-1.5 pt-0.5">
            {dish.ref.kind === "saved" ? (
              <Badge variant="secondary">Tu receta</Badge>
            ) : null}
            {urgent?.urgency ? (
              <Badge
                className={cn(
                  "h-auto shrink whitespace-normal border-transparent",
                  urgent.urgency.expired
                    ? "bg-destructive/15 text-destructive"
                    : "bg-warning/15 text-warning",
                )}
              >
                {urgent.name}: {urgencyLabel(urgent.urgency).toLowerCase()}
              </Badge>
            ) : null}
          </span>
        ) : null}
      </span>
      <ChevronRight
        className="size-4 shrink-0 text-muted-foreground"
        aria-hidden
      />
    </button>
  );
}

function DishDetails({
  dish,
  plannedToday,
  onClose,
}: {
  dish: Dish;
  plannedToday: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const [adding, startAdding] = useTransition();
  const [planning, startPlanning] = useTransition();
  const toBuy = dish.ingredients.filter(
    (i) => i.status === "missing" && !i.optional,
  );
  const servings =
    dish.servings === 1 ? "1 ración" : `${dish.servings} raciones`;

  function addMissing() {
    vibrateTick();
    startAdding(async () => {
      const r = await safeAction(
        addDishMissingToListAction(
          dish.ref,
          toBuy.map((i) => i.key),
        ),
        "No se pudo apuntar en la lista.",
      );
      if (r.error) {
        toast.error(r.error);
        return;
      }
      const added = r.added ?? 0;
      toast.success(
        added === 0
          ? "No quedaba nada por apuntar"
          : added === 1
            ? "1 producto apuntado en la lista"
            : `${added} productos apuntados en la lista`,
      );
    });
  }

  function planToday() {
    vibrateTick();
    startPlanning(async () => {
      const r = await safeAction(
        planDishTodayAction(dish.ref),
        "No se pudo añadir al menú de hoy.",
      );
      if (r.error) {
        toast.error(r.error);
        return;
      }
      onClose();
      toast.success(
        r.already
          ? "Ya estaba en el menú de hoy"
          : `En el menú de hoy, ${SLOT_PHRASE[r.slot ?? "dinner"]}`,
        {
          description: r.saved
            ? "También la hemos guardado en tus recetas."
            : undefined,
          action: { label: "Ver menú", onClick: () => router.push("/menus") },
        },
      );
    });
  }

  return (
    <>
      <ResponsiveModalHeader>
        <ResponsiveModalTitle>{dish.name}</ResponsiveModalTitle>
        <ResponsiveModalDescription>
          {dish.description ? `${dish.description} ` : ""}Para {servings}
          {dish.prepMinutes !== null ? ` · ${dish.prepMinutes} min` : ""}.
        </ResponsiveModalDescription>
      </ResponsiveModalHeader>

      <ul className="flex flex-col gap-2.5 px-4 pb-2 text-sm">
        {dish.ingredients.map((i) => (
          <IngredientRow key={i.key} ingredient={i} />
        ))}
      </ul>

      <ResponsiveModalFooter>
        {toBuy.length > 0 ? (
          <Button
            type="button"
            onClick={addMissing}
            loading={adding}
            disabled={planning}
          >
            <ShoppingCart aria-hidden />
            Apuntar lo que falta
          </Button>
        ) : null}
        {plannedToday ? (
          <Button asChild variant="outline">
            <Link href="/menus">
              <Check aria-hidden />
              En el menú de hoy
            </Link>
          </Button>
        ) : (
          <Button
            type="button"
            variant={toBuy.length > 0 ? "outline" : "default"}
            onClick={planToday}
            loading={planning}
            disabled={adding}
          >
            <CalendarPlus aria-hidden />
            Añadir al menú de hoy
          </Button>
        )}
        {dish.ref.kind === "saved" ? (
          <Button asChild variant="outline">
            <Link href={`/recetas/${dish.ref.id}`}>Ver receta</Link>
          </Button>
        ) : null}
        <ResponsiveModalClose asChild>
          <Button type="button" variant="ghost">
            Cerrar
          </Button>
        </ResponsiveModalClose>
      </ResponsiveModalFooter>
    </>
  );
}

const STATUS_ICON = {
  stock: { Icon: Check, tone: "text-success" },
  list: { Icon: ShoppingCart, tone: "text-muted-foreground" },
  assumed: { Icon: Check, tone: "text-muted-foreground" },
  missing: { Icon: X, tone: "text-warning" },
} as const;

/** El icono no se lee, así que el estado va siempre también en palabras. */
function IngredientRow({ ingredient }: { ingredient: DishIngredient }) {
  const { status, madeWith, urgency } = ingredient;
  const { Icon, tone } = STATUS_ICON[status];
  return (
    <li className="flex items-start gap-2.5">
      <Icon className={cn("mt-0.5 size-4 shrink-0", tone)} aria-hidden />
      <span className="min-w-0 flex-1">
        {ingredient.name}
        {ingredient.optional ? (
          <span className="text-muted-foreground"> (opcional)</span>
        ) : null}
        {status === "missing" ? (
          <span className="block text-xs text-warning">No lo tienes</span>
        ) : status === "list" ? (
          <span className="block text-xs text-muted-foreground">
            En la lista{madeWith ? `: ${madeWith}` : ""}
          </span>
        ) : status === "assumed" ? (
          <span className="block text-xs text-muted-foreground">
            Damos por hecho que tienes
          </span>
        ) : madeWith ? (
          <span className="block text-xs text-muted-foreground">
            Tienes {madeWith}
          </span>
        ) : (
          <span className="sr-only">, lo tienes</span>
        )}
        {urgency ? (
          <span
            className={cn(
              "block text-xs",
              urgency.expired ? "text-destructive" : "text-warning",
            )}
          >
            {urgencyLabel(urgency)}
          </span>
        ) : null}
      </span>
      <span className="shrink-0 text-muted-foreground tabular-nums">
        {amountLabel(ingredient)}
      </span>
    </li>
  );
}
