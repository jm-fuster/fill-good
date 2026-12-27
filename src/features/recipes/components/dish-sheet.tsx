"use client";

import { useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarDays,
  CalendarPlus,
  Check,
  ChefHat,
  Pencil,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  ResponsiveModal,
  ResponsiveModalClose,
  ResponsiveModalContent,
  ResponsiveModalFooter,
} from "@/components/ui/responsive-modal";
import { safeAction } from "@/lib/action-error";
import { vibrateTick } from "@/lib/haptics";
import type { MenuPlan } from "@/features/menus/queries";
import type { Dish } from "../cookable";
import { planDishTodayAction } from "../cookable-actions";
import { AddMissingButton, DishDetails, useAddMissing } from "./dish-details";
import {
  PlanDayView,
  PlannedDays,
  plannedFor,
  useDayChoice,
} from "./plan-day-view";

const SLOT_PHRASE: Record<string, string> = {
  breakfast: "para el desayuno",
  lunch: "para la comida",
  dinner: "para la cena",
};

/**
 * La ficha de un plato que se puede comer hoy: qué lleva, qué falta, cómo se hace, y
 * lo que se hace con ello: ponerlo hoy, dejarlo para otro día o apuntar lo que falta. La
 * abren «Qué puedes cocinar» y Hoy; desde el recetario la ficha es `RecipeSheet`.
 */
export function DishSheet({
  dish,
  from,
  pantryEmpty = false,
  plan,
  cookHref = null,
  open,
  onOpenChange,
}: {
  /** El último que se abrió: se queda a la vista mientras la ficha se cierra. */
  dish: Dish | null;
  /** La pantalla que la abre, para volver a ella después de editar la receta. */
  from: "hoy" | "platos";
  /** Nadie ha apuntado qué hay en casa. */
  pantryEmpty?: boolean;
  /** Lo que hay en el menú, de hoy en adelante. */
  plan: MenuPlan;
  /** Su modo cocinado, si toca hoy y tiene pasos que seguir. */
  cookHref?: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <ResponsiveModal open={open} onOpenChange={onOpenChange}>
      <ResponsiveModalContent>
        {dish ? (
          <DishPanel
            key={dish.key}
            dish={dish}
            from={from}
            pantryEmpty={pantryEmpty}
            plan={plan}
            cookHref={cookHref}
            onClose={() => onOpenChange(false)}
          />
        ) : null}
      </ResponsiveModalContent>
    </ResponsiveModal>
  );
}

function DishPanel({
  dish,
  from,
  pantryEmpty,
  plan,
  cookHref,
  onClose,
}: {
  dish: Dish;
  from: "hoy" | "platos";
  pantryEmpty: boolean;
  plan: MenuPlan;
  cookHref: string | null;
  onClose: () => void;
}) {
  const router = useRouter();
  const missing = useAddMissing(dish);
  const [planning, startPlanning] = useTransition();
  const { choosing, opener, open, close } = useDayChoice();
  const [today] = plan.days;
  const planned = plannedFor(dish, plan);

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

  if (choosing) {
    return <PlanDayView dish={dish} plan={plan} onBack={close} />;
  }

  return (
    <DishDetails
      dish={dish}
      pantryEmpty={pantryEmpty}
      facts={
        <PlannedDays
          // Lo de hoy lo dice el botón.
          planned={planned.filter((d) => d.date !== today)}
          today={today}
        />
      }
      cook={
        cookHref ? (
          <Button asChild variant={missing.some ? "outline" : "default"}>
            <Link href={cookHref}>
              <ChefHat aria-hidden />
              Cocinar paso a paso
            </Link>
          </Button>
        ) : null
      }
    >
      <ResponsiveModalFooter>
        <AddMissingButton
          missing={missing}
          pantryEmpty={pantryEmpty}
          disabled={planning}
        />
        {planned.some((d) => d.date === today) ? (
          <Button asChild variant="outline">
            <Link href="/menus">
              <Check aria-hidden />
              En el menú de hoy
            </Link>
          </Button>
        ) : (
          <Button
            type="button"
            variant={missing.some ? "outline" : "default"}
            onClick={planToday}
            loading={planning}
            disabled={missing.adding}
          >
            <CalendarPlus aria-hidden />
            Añadir al menú de hoy
          </Button>
        )}
        <div className="grid auto-cols-fr grid-flow-col gap-2">
          <Button
            ref={opener}
            type="button"
            variant="outline"
            onClick={open}
            disabled={planning}
            aria-label="Añadir al menú otro día"
          >
            <CalendarDays aria-hidden />
            Otro día
          </Button>
          {dish.ref.kind === "saved" ? (
            <Button asChild variant="outline">
              <Link href={`/recetas/${dish.ref.id}?desde=${from}`}>
                <Pencil aria-hidden />
                Editar
              </Link>
            </Button>
          ) : null}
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
