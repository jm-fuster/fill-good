"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CalendarCheck, CalendarPlus, ChefHat, Pencil } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  ResponsiveModal,
  ResponsiveModalClose,
  ResponsiveModalContent,
  ResponsiveModalFooter,
} from "@/components/ui/responsive-modal";
import { vibrateTick } from "@/lib/haptics";
import { nameList } from "@/lib/name-list";
import { slotOfDay } from "@/features/menus/slots";
import type { BookRecipe, MenuPlan } from "../recipe-book";
import { recipeSheetHref } from "../sheet-href";
import { CostBadge } from "./cost-badge";
import { AddMissingButton, DishDetails, useAddMissing } from "./dish-details";
import { PlanDayView } from "./plan-day-view";
import { RecipeRating } from "./recipe-rating";

/**
 * La ficha de una receta en «Mis recetas». Lleva lo mismo que la de Hoy (`DishSheet`) y
 * lo que en el recetario se decide de una receta: qué día se come, cuánto gusta,
 * cocinarla o editarla.
 */
export function RecipeSheet({
  recipe,
  plan,
  pantryEmpty,
  open,
  onOpenChange,
}: {
  /** La última que se abrió: se queda a la vista mientras la ficha se cierra. */
  recipe: BookRecipe | null;
  plan: MenuPlan;
  pantryEmpty: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <ResponsiveModal open={open} onOpenChange={onOpenChange}>
      <ResponsiveModalContent>
        {recipe ? (
          <RecipePanel
            key={recipe.dish.ref.id}
            recipe={recipe}
            plan={plan}
            pantryEmpty={pantryEmpty}
          />
        ) : null}
      </ResponsiveModalContent>
    </ResponsiveModal>
  );
}

function RecipePanel({
  recipe: { dish, cost, signals },
  plan,
  pantryEmpty,
}: {
  recipe: BookRecipe;
  plan: MenuPlan;
  pantryEmpty: boolean;
}) {
  const { id } = dish.ref;
  const [today] = plan.days;
  const missing = useAddMissing(dish);
  const planned = plan.dishes.filter((d) => d.recipeId === id);
  // Cocinándola desde aquí también se marca la que toca hoy.
  const toCook = planned.find((d) => d.date === today && d.cookedAt === null);

  const [choosingDay, setChoosingDay] = useState(false);
  const planButton = useRef<HTMLButtonElement>(null);
  const cameBack = useRef(false);
  useEffect(() => {
    if (choosingDay || !cameBack.current) return;
    cameBack.current = false;
    planButton.current?.focus();
  }, [choosingDay]);

  /*
    Al irse a otra pantalla, la ficha se queda apuntada en la dirección: la lista no
    sabe cuál estaba abierta, y el «atrás» del móvil dejaba en ella.
  */
  const keepPlace = () =>
    window.history.replaceState(null, "", recipeSheetHref(id));

  if (choosingDay) {
    return (
      <PlanDayView
        dish={dish}
        plan={plan}
        onBack={() => {
          cameBack.current = true;
          setChoosingDay(false);
        }}
      />
    );
  }

  return (
    <DishDetails
      dish={dish}
      pantryEmpty={pantryEmpty}
      facts={
        <>
          <CostBadge cost={cost} className="mt-1 self-center md:self-start" />
          {planned.length > 0 ? (
            <p className="mt-1 text-pretty">
              <CalendarCheck
                className="mr-1 inline size-4 align-text-bottom text-success"
                aria-hidden
              />
              En el menú para{" "}
              <Link
                href={`/menus?week=${planned[0].date}`}
                onNavigate={keepPlace}
                className="font-medium underline underline-offset-2"
              >
                {nameList(planned.map((d) => slotOfDay(d.date, d.slot, today)))}
              </Link>
            </p>
          ) : null}
        </>
      }
    >
      <RecipeRating
        recipeId={id}
        initialUserRating={signals?.userRating ?? null}
        avg={signals?.avgRating ?? null}
        count={signals?.ratingCount ?? 0}
        // Aquí va suelta: el panel ya es su caja.
        className="rounded-none border-0 bg-transparent px-4 pt-4 pb-0"
      />

      <ResponsiveModalFooter>
        <AddMissingButton missing={missing} pantryEmpty={pantryEmpty} />
        <Button
          ref={planButton}
          type="button"
          variant={
            missing.some || planned.length > 0 ? "outline" : "default"
          }
          onClick={() => {
            vibrateTick();
            setChoosingDay(true);
          }}
        >
          <CalendarPlus aria-hidden />
          {planned.length > 0 ? "Añadir otro día" : "Añadir al menú"}
        </Button>
        <div className="grid auto-cols-fr grid-flow-col gap-2">
          {dish.hasSteps ? (
            <Button asChild variant="outline">
              <Link
                href={`/recetas/${id}/cocinar${
                  toCook ? `?entrada=${toCook.id}&desde=receta` : ""
                }`}
                onNavigate={keepPlace}
              >
                <ChefHat aria-hidden />
                Cocinar
              </Link>
            </Button>
          ) : null}
          <Button asChild variant="outline">
            <Link href={`/recetas/${id}`} onNavigate={keepPlace}>
              <Pencil aria-hidden />
              Editar
            </Link>
          </Button>
        </div>
        <ResponsiveModalClose asChild>
          <Button type="button" variant="ghost">
            Cerrar
          </Button>
        </ResponsiveModalClose>
      </ResponsiveModalFooter>
    </DishDetails>
  );
}
