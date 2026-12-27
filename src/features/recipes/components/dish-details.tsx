"use client";

import { Fragment, useEffect, useRef, useState, useTransition } from "react";
import {
  Check,
  ChefHat,
  ChevronDown,
  Dot,
  ShoppingCart,
  TriangleAlert,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  ResponsiveModalDescription,
  ResponsiveModalHeader,
  ResponsiveModalTitle,
} from "@/components/ui/responsive-modal";
import { keepFocusIn } from "@/hooks/use-focus-return";
import { safeAction } from "@/lib/action-error";
import { vibrateTick } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import { AiConsentView } from "@/features/ai-consent/components/ai-consent-modal";
import { useAskConsent } from "@/features/ai-consent/use-ask-consent";
import { DOUBTFUL_LABEL } from "@/features/inventory/status";
import type { Dish, DishIngredient } from "../cookable";
import {
  addDishMissingToListAction,
  getDishStepsAction,
  type DishStepsState,
} from "../cookable-actions";
import { asSentences, splitLinks } from "../recipe-link";
import { useStepsBeingWritten, useWriteSteps } from "../step-writing";
import { AllergenNote, amountLabel, RecipeStepList } from "./recipe-cooking";
import { WriteStepsButton } from "./write-steps-button";

/**
 * Un plato por dentro: qué lleva, qué falta y cómo se hace. Es lo que tienen en común
 * la ficha de Hoy y «Qué puedes cocinar» (`DishSheet`) y la del recetario
 * (`RecipeSheet`). Lo que se hace con él lo pone cada una en `children`.
 */
export function DishDetails({
  dish,
  pantryEmpty,
  facts,
  cook,
  children,
}: {
  dish: Dish;
  /** Nadie ha apuntado qué hay en casa, así que no se sabe qué falta. */
  pantryEmpty: boolean;
  /** Lo que se dice de él bajo el nombre, además de para cuántos es. */
  facts?: React.ReactNode;
  /** Lo que se ofrece al acabar de leer los pasos. */
  cook?: React.ReactNode;
  children: React.ReactNode;
}) {
  const writeSteps = useWriteSteps();
  const consent = useAskConsent();
  const servings =
    dish.servings === 1 ? "1 ración" : `${dish.servings} raciones`;

  function write() {
    vibrateTick();
    void consent.run(() => writeSteps({ id: dish.ref.id, name: dish.name }));
  }

  if (consent.asking) {
    return (
      <AiConsentView onAccepted={consent.accept} onBack={consent.dismiss} />
    );
  }

  return (
    <>
      <ResponsiveModalHeader>
        <ResponsiveModalTitle>{dish.name}</ResponsiveModalTitle>
        <ResponsiveModalDescription>
          {dish.description ? (
            <>
              <Description text={dish.description} />{" "}
            </>
          ) : null}
          Para {servings}
          {dish.prepMinutes !== null ? ` · ${dish.prepMinutes}\u00a0min` : ""}.
        </ResponsiveModalDescription>
        {facts}
      </ResponsiveModalHeader>

      {dish.clash ? (
        <div className="mx-4 mb-4 flex items-start gap-2 rounded-xl border border-warning/40 bg-warning/15 p-3 text-sm">
          <TriangleAlert
            className="mt-0.5 size-4 shrink-0 text-warning"
            aria-hidden
          />
          <div className="flex min-w-0 flex-col gap-1 text-pretty">
            <p className="font-medium text-warning">{dish.clash}</p>
            {dish.clashTip ? <p>{dish.clashTip}</p> : null}
          </div>
        </div>
      ) : null}

      {dish.ingredients.length > 0 ? (
        <ul className="flex flex-col gap-2.5 px-4 pb-2 text-sm">
          {dish.ingredients.map((i) => (
            <IngredientRow
              key={i.key}
              ingredient={i}
              // Sin nada apuntado en casa faltaría todo, y no es verdad.
              unknown={i.status === "missing" && pantryEmpty}
            />
          ))}
        </ul>
      ) : (
        <p className="px-4 pb-2 text-sm text-muted-foreground">
          Todavía no dice qué ingredientes lleva.
        </p>
      )}
      <AllergenNote allergens={dish.allergens} className="px-4 py-2" />

      {/* Las del pack los traen todas; a una del hogar le pueden faltar. */}
      {dish.hasSteps || dish.ref.kind !== "seed" ? (
        <DishSteps dish={dish} onWrite={write} cook={cook} />
      ) : null}

      {children}
    </>
  );
}

/** Apuntar en la lista lo que le falta al plato. */
export function useAddMissing(dish: Dish) {
  const [adding, startAdding] = useTransition();
  const toBuy = dish.ingredients.filter(
    (i) => i.status === "missing" && !i.optional,
  );

  function add() {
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

  return { some: toBuy.length > 0, adding, add };
}

/** El botón de apuntarlo, que solo sale si falta algo. */
export function AddMissingButton({
  missing,
  pantryEmpty,
  disabled,
}: {
  missing: ReturnType<typeof useAddMissing>;
  pantryEmpty: boolean;
  disabled?: boolean;
}) {
  if (!missing.some) return null;
  return (
    <Button
      type="button"
      onClick={missing.add}
      loading={missing.adding}
      disabled={disabled}
    >
      <ShoppingCart aria-hidden />
      {pantryEmpty ? "Apuntar los ingredientes" : "Apuntar lo que falta"}
    </Button>
  );
}

/** Lo que el hogar dice del plato, con sus enlaces por el nombre de la web. */
function Description({ text }: { text: string }) {
  return splitLinks(asSentences(text)).map((piece, i) =>
    piece.href ? (
      <a
        key={i}
        href={piece.href}
        target="_blank"
        rel="noreferrer"
        className="font-medium text-foreground underline underline-offset-2"
      >
        {piece.text}
      </a>
    ) : (
      <Fragment key={i}>{piece.text}</Fragment>
    ),
  );
}

/**
 * Cómo se hace, plegado: quien abre la ficha mira antes si lo tiene todo. Los
 * pasos se piden la primera vez que se despliega. Si nadie los ha escrito, en su
 * sitio está el botón que se los pide a la IA, y al llegar se ven ya desplegados.
 */
function DishSteps({
  dish,
  onWrite,
  cook,
}: {
  dish: Dish;
  onWrite: () => void;
  /** Lo que se ofrece al acabar de leerlos. */
  cook?: React.ReactNode;
}) {
  const [recipe, setRecipe] = useState<DishStepsState | null>(null);
  const [open, setOpen] = useState(false);
  const [loading, startLoading] = useTransition();
  const writing = useStepsBeingWritten(dish.ref.id, (written) => {
    setRecipe({ steps: written.steps, fromAi: written.stepsFromAi });
    setOpen(true);
  });

  // Mientras llegan, el botón se desactiva y suelta el foco.
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => keepFocusIn(box.current), [loading, writing]);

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

  // Recién escritos están aquí antes de que la pantalla sepa que los tiene.
  if (!dish.hasSteps && !recipe) {
    return (
      <div ref={box} className="mx-4 mt-2 rounded-lg border">
        <WriteStepsButton
          writing={writing}
          onWrite={onWrite}
          variant="ghost"
          className="w-full justify-start px-3"
          hintClassName="px-3 pb-3"
        />
      </div>
    );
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
        <div className="flex flex-col gap-3 border-t p-3 animate-in fade-in duration-200">
          <RecipeStepList
            steps={recipe.steps ?? []}
            fromAi={recipe.fromAi ?? false}
          />
          {cook}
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
  unknown: { Icon: Dot, tone: "text-muted-foreground" },
} as const;

/** El icono no se lee, así que el estado va siempre también en palabras. */
function IngredientRow({
  ingredient,
  unknown,
}: {
  ingredient: DishIngredient;
  /** No se sabe si lo hay, así que no se dice nada. */
  unknown: boolean;
}) {
  const { status, madeWith, doubtful, urgency } = ingredient;
  const { Icon, tone } = STATUS_ICON[unknown ? "unknown" : status];
  return (
    <li className="flex items-start gap-2.5">
      <Icon className={cn("mt-0.5 size-4 shrink-0", tone)} aria-hidden />
      <span className="min-w-0 flex-1">
        {ingredient.name}
        {ingredient.optional ? (
          <span className="text-muted-foreground"> (opcional)</span>
        ) : null}
        {unknown ? null : status === "missing" ? (
          <span className="block text-xs text-warning">
            {doubtful ? DOUBTFUL_LABEL : "No lo tienes"}
          </span>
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
