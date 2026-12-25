"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarPlus,
  Check,
  ChefHat,
  ChevronDown,
  ShoppingCart,
  X,
} from "lucide-react";
import { toast } from "sonner";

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
import { keepFocusIn } from "@/hooks/use-focus-return";
import { safeAction } from "@/lib/action-error";
import { vibrateTick } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import type { Dish, DishIngredient } from "../cookable";
import {
  addDishMissingToListAction,
  getDishStepsAction,
  planDishTodayAction,
  type DishStepsState,
} from "../cookable-actions";
import { amountLabel, RecipeStepList } from "./recipe-cooking";

const SLOT_PHRASE: Record<string, string> = {
  breakfast: "para el desayuno",
  lunch: "para la comida",
  dinner: "para la cena",
};

/**
 * La ficha de un plato: qué lleva, qué falta, cómo se hace, y las dos cosas que
 * se hacen con ello. La abren «Qué puedes cocinar» y Hoy.
 */
export function DishSheet({
  dish,
  plannedToday,
  open,
  onOpenChange,
}: {
  /** El último que se abrió: se queda a la vista mientras la ficha se cierra. */
  dish: Dish | null;
  /** Ya está en el menú de hoy. */
  plannedToday: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <ResponsiveModal open={open} onOpenChange={onOpenChange}>
      <ResponsiveModalContent>
        {dish ? (
          <DishDetails
            dish={dish}
            plannedToday={plannedToday}
            onClose={() => onOpenChange(false)}
          />
        ) : null}
      </ResponsiveModalContent>
    </ResponsiveModal>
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

      {dish.hasSteps ? <DishSteps key={dish.key} dish={dish} /> : null}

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

/**
 * Cómo se hace, plegado: quien abre la ficha mira antes si lo tiene todo. Los
 * pasos se piden la primera vez que se despliega.
 */
function DishSteps({ dish }: { dish: Dish }) {
  const [recipe, setRecipe] = useState<DishStepsState | null>(null);
  const [open, setOpen] = useState(false);
  const [loading, startLoading] = useTransition();

  // Mientras llegan, el botón se desactiva y suelta el foco.
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => keepFocusIn(box.current), [loading]);

  function toggle() {
    vibrateTick();
    if (recipe) {
      setOpen(!open);
      return;
    }
    startLoading(async () => {
      const r = await safeAction(
        getDishStepsAction(dish.ref),
        "No se pudo cargar la receta.",
      );
      if (r.error) {
        toast.error(r.error);
        return;
      }
      setRecipe(r);
      setOpen(true);
    });
  }

  return (
    <div ref={box} className="mx-4 mt-2 rounded-lg border">
      <Button
        type="button"
        variant="ghost"
        aria-expanded={open}
        onClick={toggle}
        loading={loading}
        className="w-full px-3 aria-expanded:bg-transparent"
      >
        <ChefHat aria-hidden />
        <span className="flex-1 text-left">Cómo se cocina</span>
        <ChevronDown
          aria-hidden
          className={cn(
            "text-muted-foreground transition-transform",
            open && "rotate-180",
          )}
        />
      </Button>
      {open && recipe ? (
        <div className="border-t p-3 animate-in fade-in duration-200">
          <RecipeStepList
            steps={recipe.steps ?? []}
            fromAi={recipe.fromAi ?? false}
          />
        </div>
      ) : null}
    </div>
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
              urgency.state === "expired" ? "text-destructive" : "text-warning",
            )}
          >
            {urgency.label}
          </span>
        ) : null}
      </span>
      <span className="shrink-0 text-muted-foreground tabular-nums">
        {amountLabel(ingredient)}
      </span>
    </li>
  );
}
