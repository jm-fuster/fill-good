"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { format, parseISO } from "date-fns";
import { es } from "date-fns/locale";
import { toast } from "sonner";

import { newRowId } from "@/features/shopping-list/row-id";
import { actionErrorMessage } from "@/lib/action-error";
import { createAiRequests } from "@/lib/ai-requests";
import type { MenuState } from "./actions";
import { slotOfDay } from "./slots";

/**
 * Pedirle platos a la IA —la semana entera, uno para un hueco u otra idea para el que
 * hay— y enterarse de que han llegado, se siga o no en Menús.
 */

/** Lo que se pide, con lo que hace falta para contar después cómo ha ido. */
export type MenuAsk =
  | { kind: "week"; mode: "fill" | "replace" }
  | { kind: "slot"; date: string; slot: string }
  | { kind: "dish"; entryId: string; name: string; date: string; slot: string };

/** Lo que se da el servidor (60 s) y lo que tarda en guardarlo. */
const PATIENCE_MS = 80_000;

const { ask, useOpen, useArrival } = createAiRequests<MenuState>();

/**
 * De una en una, aunque se pidan varias: cada plato se elige mirando los que ya hay en
 * la semana, y dos a la vez podrían salir iguales.
 */
let turn: Promise<unknown> = Promise.resolve();

/** Qué parte de la semana está esperando: entera, un hueco o un plato. */
export const WHOLE_WEEK = "semana";
export const slotKey = (date: string, slot: string) => `${date}|${slot}`;

const keyOf = (weekStart: string, part: string) => `${weekStart} ${part}`;

function partOf(asked: MenuAsk): string {
  if (asked.kind === "week") return WHOLE_WEEK;
  return asked.kind === "slot" ? slotKey(asked.date, asked.slot) : asked.entryId;
}

/** Lo pide y cuenta cómo ha ido. Lo que no resuelve es la falta de permiso. */
export function useAskMenu(weekStart: string) {
  const router = useRouter();

  return async (asked: MenuAsk): Promise<{ needsAiConsent: boolean }> => {
    const place =
      asked.kind === "week" ? "el menú" : slotOfDay(asked.date, asked.slot);
    const failed =
      asked.kind === "dish"
        ? `No se pudo cambiar «${asked.name}».`
        : `No se pudo generar ${place}.`;

    const request = ask(
      keyOf(weekStart, partOf(asked)),
      `/api/menus/generar/${newRowId()}`,
      {
        after: turn,
        body: JSON.stringify({ weekStart, ...asked }),
        patienceMs: PATIENCE_MS,
        lost: (err) => ({ error: actionErrorMessage(failed, err) }),
      },
    );
    turn = Promise.allSettled([turn, request]);
    const made = await request;
    if (!made) return { needsAiConsent: false };
    const { onScreen, answer } = made;
    if (answer.needsAiConsent) return { needsAiConsent: true };
    if (answer.error) {
      toast.error(answer.error);
      if (answer.outdated) router.refresh();
      return { needsAiConsent: false };
    }

    const goSee = onScreen
      ? undefined
      : {
          duration: 10_000,
          action: {
            label: "Verlo",
            onClick: () => router.push(`/menus?week=${weekStart}`),
          },
        };
    if (answer.already) toast.info("No quedan huecos libres en esta semana");
    else if (asked.kind === "slot") {
      toast.success(`Ya tienes ${place}: «${answer.dish}»`, goSee);
    } else if (asked.kind === "dish") {
      toast.success(`Nueva idea para ${place}: «${answer.dish}»`, goSee);
    } else if (!onScreen) {
      const from = format(parseISO(weekStart), "d 'de' MMMM", { locale: es });
      toast.success(`Ya tienes el menú de la semana del ${from}`, {
        ...goSee,
        description: answer.note,
      });
    }
    // La pantalla en la que se esté ahora puede enseñar algo de esa semana.
    if (!onScreen) router.refresh();
    return { needsAiConsent: false };
  };
}

/**
 * Lo que se está esperando de la IA en la semana que se tiene delante. La función que
 * devuelve dice si una parte (`WHOLE_WEEK`, un hueco o un plato) sigue sin verse.
 *
 * Al llegar, la semana se refresca sola. Lo que cambie `onArrived` se ve a la vez que
 * los platos nuevos, ni antes ni después.
 */
export function useMenuBeingMade(
  weekStart: string,
  onArrived: (part: string, answer: MenuState) => void,
): (part: string) => boolean {
  const router = useRouter();
  const open = useOpen();
  const [arrived, setArrived] = useState<string | null>(null);
  const [refreshing, startRefresh] = useTransition();

  useArrival((key, answer) => {
    if (!answer.ok || !key.startsWith(keyOf(weekStart, ""))) return false;
    const part = key.slice(keyOf(weekStart, "").length);
    setArrived(part);
    startRefresh(() => {
      router.refresh();
      onArrived(part, answer);
    });
    return true;
  });

  return (part) =>
    open.has(keyOf(weekStart, part)) || (refreshing && arrived === part);
}
