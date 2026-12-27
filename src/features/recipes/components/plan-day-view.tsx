"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { CalendarCheck, ChevronLeft } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  enterModalView,
  ResponsiveModalDescription,
  ResponsiveModalFooter,
  ResponsiveModalHeader,
  ResponsiveModalTitle,
} from "@/components/ui/responsive-modal";
import { safeAction } from "@/lib/action-error";
import { vibrateTick } from "@/lib/haptics";
import { nameList } from "@/lib/name-list";
import { normalizeName } from "@/lib/normalize";
import { SlotPickerGrid } from "@/features/menus/components/slot-picker-grid";
import type { MenuPlan, UpcomingDish } from "@/features/menus/queries";
import { slotOfDay } from "@/features/menus/slots";
import type { Dish } from "../cookable";
import { planRecipeAction } from "../cookable-actions";

const TITLE = "¿Para qué día?";
/** Los que se ven al entrar: una semana, contando hoy. */
const FIRST_DAYS = 7;

/** El mismo plato, sea de la casa, del pack o escrito a mano: todos se llaman igual. */
const isSame = (dish: Dish, planned: UpcomingDish) =>
  normalizeName(planned.name) === dish.key;

/** Las veces que ese plato está ya en el menú, de hoy en adelante. */
export const plannedFor = (dish: Dish, plan: MenuPlan): UpcomingDish[] =>
  plan.dishes.filter((planned) => isSame(dish, planned));

/** «En el menú para la cena de mañana», con el enlace a esa semana. */
export function PlannedDays({
  planned,
  today,
  onNavigate,
}: {
  planned: readonly UpcomingDish[];
  today: string;
  onNavigate?: () => void;
}) {
  if (planned.length === 0) return null;
  return (
    <p className="mt-1 text-pretty">
      <CalendarCheck
        className="mr-1 inline size-4 align-text-bottom text-success"
        aria-hidden
      />
      En el menú para{" "}
      <Link
        href={`/menus?week=${planned[0].date}`}
        onNavigate={onNavigate}
        className="font-medium underline underline-offset-2"
      >
        {nameList(planned.map((d) => slotOfDay(d.date, d.slot, today)))}
      </Link>
    </p>
  );
}

/** Ir a elegir el día desde una ficha y volver a ella, con el foco donde estaba. */
export function useDayChoice() {
  const [choosing, setChoosing] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const cameBack = useRef(false);
  useEffect(() => {
    if (choosing || !cameBack.current) return;
    cameBack.current = false;
    opener.current?.focus();
  }, [choosing]);

  return {
    choosing,
    /** El botón que la abre. */
    opener,
    open: () => {
      vibrateTick();
      setChoosing(true);
    },
    close: () => {
      cameBack.current = true;
      setChoosing(false);
    },
  };
}

/** Elegir el día y la comida de una receta, viendo lo que ya hay en cada hueco. */
export function PlanDayView({
  dish,
  plan,
  onBack,
}: {
  dish: Dish;
  plan: MenuPlan;
  /** De vuelta a la ficha, con día elegido o sin él. */
  onBack: () => void;
}) {
  const [saving, startSaving] = useTransition();
  const [allDays, setAllDays] = useState(false);
  const [today] = plan.days;

  const view = useRef<HTMLDivElement>(null);
  useEffect(() => enterModalView(view.current), []);

  const dishesAt = (date: string, slot: string) =>
    plan.dishes.filter((d) => d.date === date && d.slot === slot);
  const isHere = (date: string, slot: string) =>
    dishesAt(date, slot).some((d) => isSame(dish, d));

  function pick(date: string, slot: string) {
    vibrateTick();
    startSaving(async () => {
      const r = await safeAction(
        planRecipeAction(dish.ref, date, slot),
        "No se pudo añadir al menú.",
      );
      if (r.error) {
        toast.error(r.error);
        return;
      }
      const meal = slotOfDay(date, slot, today);
      // Sin «Ver menú»: con el panel abierto, los avisos no se pueden tocar. El enlace
      // está en la ficha, al lado de los días.
      toast.success(
        r.already ? `Ya estaba en el menú para ${meal}` : `En el menú para ${meal}`,
        {
          description: r.saved
            ? "También la hemos guardado en tus recetas."
            : undefined,
        },
      );
      onBack();
    });
  }

  return (
    <>
      <ResponsiveModalHeader>
        <ResponsiveModalTitle>{TITLE}</ResponsiveModalTitle>
        <ResponsiveModalDescription>{dish.name}</ResponsiveModalDescription>
      </ResponsiveModalHeader>
      <div
        ref={view}
        tabIndex={-1}
        role="group"
        aria-label={TITLE}
        className="flex flex-col gap-2 px-4 outline-none"
      >
        <SlotPickerGrid
          days={allDays ? plan.days : plan.days.slice(0, FIRST_DAYS)}
          today={today}
          slots={plan.slots}
          busy={saving}
          isBlocked={isHere}
          noteAt={(date, slot) => {
            if (isHere(date, slot)) return "Ya está aquí";
            const names = dishesAt(date, slot).map((d) => d.name);
            return names.length > 0 ? (
              <>
                <span className="sr-only">Ya hay: </span>
                {names.join(", ")}
              </>
            ) : null;
          }}
          onPick={pick}
        />
        <Button
          type="button"
          variant="ghost"
          aria-expanded={allDays}
          onClick={() => setAllDays((all) => !all)}
          disabled={saving}
          className="self-center"
        >
          {allDays ? "Ver menos días" : "Ver más días"}
        </Button>
      </div>
      <ResponsiveModalFooter>
        <Button
          type="button"
          variant="ghost"
          onClick={onBack}
          disabled={saving}
        >
          <ChevronLeft aria-hidden />
          Volver
        </Button>
      </ResponsiveModalFooter>
    </>
  );
}
