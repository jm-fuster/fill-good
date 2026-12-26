"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { CalendarCheck, CalendarPlus, ChefHat, Pencil } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  ResponsiveModal,
  ResponsiveModalClose,
  ResponsiveModalContent,
  ResponsiveModalFooter,
} from "@/components/ui/responsive-modal";
import { keepFocusIn } from "@/hooks/use-focus-return";
import { vibrateTick } from "@/lib/haptics";
import { nameList } from "@/lib/name-list";
import { keepPanel } from "@/lib/panel-history";
import { slotOfDay } from "@/features/menus/slots";
import type { BookRecipe, MenuPlan, PackRecipe } from "../recipe-book";
import { recipeSheetHref } from "../sheet-href";
import { CostBadge } from "./cost-badge";
import { AddMissingButton, DishDetails, useAddMissing } from "./dish-details";
import { PackBadges, SaveRecipeButton } from "./pack-recipe";
import { PlanDayView } from "./plan-day-view";
import { RecipeRating } from "./recipe-rating";

/**
 * La ficha de una receta en «Mis recetas», de la casa o de las que trae la app. Lleva lo
 * mismo que la de Hoy (`DishSheet`) y lo que en el recetario se decide de una receta: qué
 * día se come y, si es de la casa, cuánto gusta, cocinarla o editarla. Si no, guardarla.
 */
export function RecipeSheet({
  recipe,
  plan,
  pantryEmpty,
  open,
  onOpenChange,
}: {
  /** La última que se abrió: se queda a la vista mientras la ficha se cierra. */
  recipe: BookRecipe | PackRecipe | null;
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
            // Por su nombre: al guardar una de la app cambia de id, y es el mismo plato.
            key={recipe.dish.key}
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
  recipe,
  plan,
  pantryEmpty,
}: {
  recipe: BookRecipe | PackRecipe;
  plan: MenuPlan;
  pantryEmpty: boolean;
}) {
  const { dish } = recipe;
  const own = "signals" in recipe ? recipe : null;
  const { id } = dish.ref;
  const [today] = plan.days;
  const missing = useAddMissing(dish);
  // Las estrellas no salen en una que se acaba de guardar: nadie sabe aún si le gusta, y
  // al aparecer echaban los botones fuera de la vista.
  const [showRating] = useState(own !== null);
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

  // Al guardarla, su botón deja el sitio a «Cocinar» y «Editar», y el foco se queda ahí.
  // Antes de pintar: después ya lo ha recogido el panel entero.
  const lastRow = useRef<HTMLDivElement>(null);
  const isOwn = own !== null;
  useLayoutEffect(() => keepFocusIn(lastRow.current), [isOwn]);

  // Al irse a otra pantalla, la ficha se queda apuntada: la lista no sabe cuál estaba
  // abierta, y el «atrás» del móvil dejaba en ella.
  const keepPlace = () => keepPanel(recipeSheetHref(id));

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
          {"signals" in recipe ? (
            <CostBadge
              cost={recipe.cost}
              className="mt-1 self-center md:self-start"
            />
          ) : (
            <p className="mt-1 flex flex-wrap justify-center gap-1.5 empty:hidden md:justify-start">
              <PackBadges recipe={recipe} />
            </p>
          )}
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
      {own && showRating ? (
        <RecipeRating
          recipeId={id}
          initialUserRating={own.signals?.userRating ?? null}
          avg={own.signals?.avgRating ?? null}
          count={own.signals?.ratingCount ?? 0}
          // Aquí va suelta: el panel ya es su caja.
          className="rounded-none border-0 bg-transparent px-4 pt-4 pb-0"
        />
      ) : null}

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
        <div ref={lastRow} className="grid auto-cols-fr grid-flow-col gap-2">
          {own ? (
            <>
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
            </>
          ) : (
            <SaveRecipeButton dish={dish} />
          )}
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
