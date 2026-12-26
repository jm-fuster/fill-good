"use client";

import { useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarPlus, Check, ChefHat, Pencil } from "lucide-react";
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
import type { Dish } from "../cookable";
import { planDishTodayAction } from "../cookable-actions";
import { AddMissingButton, DishDetails, useAddMissing } from "./dish-details";

const SLOT_PHRASE: Record<string, string> = {
  breakfast: "para el desayuno",
  lunch: "para la comida",
  dinner: "para la cena",
};

/**
 * La ficha de un plato que se puede comer hoy: qué lleva, qué falta, cómo se hace, y
 * las dos cosas que se hacen con ello. La abren «Qué puedes cocinar» y Hoy; desde el
 * recetario, donde se elige el día, la ficha es `RecipeSheet`.
 */
export function DishSheet({
  dish,
  from,
  pantryEmpty = false,
  plannedToday,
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
  /** Ya está en el menú de hoy. */
  plannedToday: boolean;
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
            plannedToday={plannedToday}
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
  plannedToday,
  cookHref,
  onClose,
}: {
  dish: Dish;
  from: "hoy" | "platos";
  pantryEmpty: boolean;
  plannedToday: boolean;
  cookHref: string | null;
  onClose: () => void;
}) {
  const router = useRouter();
  const missing = useAddMissing(dish);
  const [planning, startPlanning] = useTransition();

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
    <DishDetails
      dish={dish}
      pantryEmpty={pantryEmpty}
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
            variant={missing.some ? "outline" : "default"}
            onClick={planToday}
            loading={planning}
            disabled={missing.adding}
          >
            <CalendarPlus aria-hidden />
            Añadir al menú de hoy
          </Button>
        )}
        {dish.ref.kind === "saved" ? (
          <Button asChild variant="outline">
            <Link href={`/recetas/${dish.ref.id}?desde=${from}`}>
              <Pencil aria-hidden />
              Editar receta
            </Link>
          </Button>
        ) : null}
        <ResponsiveModalClose asChild>
          <Button type="button" variant="ghost">
            Cerrar
          </Button>
        </ResponsiveModalClose>
      </ResponsiveModalFooter>
    </DishDetails>
  );
}
