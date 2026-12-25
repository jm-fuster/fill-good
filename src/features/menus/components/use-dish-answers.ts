"use client";

import { useOptimistic, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { safeAction } from "@/lib/action-error";
import { vibrateTick } from "@/lib/haptics";
import {
  computeCookedDeductionsAction,
  setEntrySkippedReasonAction,
  toggleEntryCookedAction,
  toggleEntrySkippedAction,
} from "../actions";
import { noDeductionsReason, type CookedDeduction } from "../cooked";
import type { MenuEntry } from "../queries";
import type { SkipReason } from "../skip-reason";
import type { DeductionData } from "./cooked-deductions-drawer";

/**
 * Marca (o desmarca) "cocinado" y, al marcar una entrada con receta, propone
 * descontar sus ingredientes del inventario (M2). Compartido por la acción
 * rápida (`useDishAnswers`, R1) y el botón del panel del plato: los dos hacen
 * exactamente lo mismo y solo difieren en qué ocurre al terminar, así que la
 * secuencia (toggle → toast → proponer descuento) vive aquí una sola vez.
 *
 * `onResolved` recibe el nuevo `cooked_at` (la fecha de la entrada, o null al
 * desmarcar) cuando no hay nada que descontar; si lo hay, se llama en su lugar
 * a `onProposeDeductions`. El plato queda cocinado pase lo que pase con el
 * descuento: es opt-out por gesto.
 */
export async function runToggleCooked({
  entryId,
  cooked,
  recipeId,
  recipeName,
  date,
  onResolved,
  onProposeDeductions,
}: {
  entryId: string;
  cooked: boolean;
  recipeId: string | null;
  recipeName: string;
  date: string;
  onResolved: (cookedAt: string | null) => void;
  onProposeDeductions: (recipeName: string, items: CookedDeduction[]) => void;
}): Promise<void> {
  const r = await safeAction(
    toggleEntryCookedAction(entryId, cooked),
    "No se pudo marcar el plato.",
  );
  if (r.error) {
    toast.error(r.error);
    return;
  }
  // Ya estaba cocinado (lo marcó otra persona, o una vista vieja): nada que
  // descontar otra vez.
  if (r.already) {
    toast.info("Ya estaba marcado como cocinado.");
    onResolved(date);
    return;
  }
  // Al desmarcar (o si es texto libre) no se toca el inventario.
  if (!cooked || !recipeId) {
    toast.success(cooked ? "Marcado como cocinado" : "Ya no está cocinado");
    onResolved(cooked ? date : null);
    return;
  }
  toast.success("Marcado como cocinado");
  const d = await safeAction(
    computeCookedDeductionsAction(recipeId),
    "No se pudo calcular el descuento.",
  );
  // El plato ya está marcado: si lo que falla es la propuesta, se dice y se da
  // por resuelto, en vez de callarse como si no hubiera nada que descontar.
  if (d.error) {
    toast.error(d.error);
    onResolved(date);
    return;
  }
  const items = d.deductions ?? [];
  if (items.some((it) => it.deductible)) {
    onProposeDeductions(recipeName, items);
    return;
  }
  // Nada que descontar: se DICE por qué. Callarse aquí era indistinguible de que
  // la app no hubiera intentado nada, y encima tenía el motivo calculado.
  const why = noDeductionsReason(items);
  if (why) toast.info(why);
  onResolved(date);
}

/**
 * Contestar a un toque qué pasó con un plato, sin abrir su panel: «lo cocinamos»
 * (R1), con el descuento de la despensa detrás, y «no se hizo», con la pregunta
 * del motivo. Lo comparten la semana de Menús y la pantalla Hoy.
 *
 * `entries` vuelve con el ✔ puesto antes de que el servidor conteste; esa capa
 * se desvanece sola al terminar la transición (con `router.refresh()` dentro, así
 * que ya llega el dato real). Si la action falla, el ✔ se retira igual: la verdad
 * la tiene el servidor.
 *
 * Quien lo use monta además `CookedDeductionsDrawer` con `deductions`.
 */
export function useDishAnswers<T extends MenuEntry>(entries: T[]) {
  const router = useRouter();
  const [deductions, setDeductions] = useState<DeductionData | null>(null);
  // El id que se está guardando, para el spinner de SU botón y no de todos.
  const [markingId, setMarkingId] = useState<string | null>(null);
  const [, startMarkCooked] = useTransition();
  /*
    Descarte de un plato, con la pregunta del motivo detrás. Vive aquí y no en la
    fila por una razón concreta: la tira de Menús se dibuja según lo que queda
    SIN resolver, así que en un hogar que solo planifica cena, descartar el único
    plato del día la desmonta —y con ella se iría el estado de la pregunta antes
    de poder contestarla—. Guardando el plato aquí, la tira se queda montada
    mientras hay algo que preguntar (ver `showTodayStrip` en `MenuView`).

    Hace falta guardarlo entero, y no su id: `toggleEntrySkippedAction` revalida
    `/menus`, y en la ruta revalidada Next devuelve la página ya re-renderizada en
    la MISMA respuesta de la action (el modelo de una sola vuelta de Next 16). O
    sea que en cuanto se escribe el descarte, el plato deja de estar pendiente en
    `entries` y la fila no se puede reconstruir de ahí.
  */
  const [skipAsking, setSkipAsking] = useState<T | null>(null);
  const [skippingId, setSkippingId] = useState<string | null>(null);
  const [, startSkip] = useTransition();

  const [optimisticEntries, markCookedOptimistic] = useOptimistic(
    entries,
    (list: T[], entryId: string) =>
      list.map((e) => (e.id === entryId ? { ...e, cookedAt: e.date } : e)),
  );

  /**
   * «Lo cocinamos»: la misma secuencia que el botón del panel. Solo marca;
   * desmarcar sigue viviendo en el panel para que un toque accidental no
   * des-cocine un plato (el descuento no se revierte).
   */
  function markCooked(entry: T) {
    vibrateTick();
    setMarkingId(entry.id);
    startMarkCooked(async () => {
      markCookedOptimistic(entry.id);
      await runToggleCooked({
        entryId: entry.id,
        cooked: true,
        recipeId: entry.recipeId,
        recipeName: entry.recipeName ?? entry.freeText ?? "",
        date: entry.date,
        onResolved: () => router.refresh(),
        onProposeDeductions: (recipeName, items) => {
          setDeductions({ recipeName, items });
          router.refresh();
        },
      });
      setMarkingId(null);
    });
  }

  /**
   * «No se hizo». Al terminar, la fila pregunta el motivo: es lo único que hace
   * algo con el descarte —decide si el generador puede volver a proponer el plato
   * la semana que viene— y a los dos segundos ya nadie se acuerda de qué plato
   * era.
   *
   * No refresca: la action revalida, así que la página vuelve re-renderizada en
   * la misma respuesta.
   */
  function skip(entry: T) {
    vibrateTick();
    setSkippingId(entry.id);
    startSkip(async () => {
      const r = await safeAction(
        toggleEntrySkippedAction(entry.id, true),
        "No se pudo guardar.",
      );
      setSkippingId(null);
      if (r.error) {
        toast.error(r.error);
        return;
      }
      toast.success("Anotado: no se hizo");
      setSkipAsking(entry);
    });
  }

  /** Motivo del descarte: se guarda y la pregunta se despide. */
  function pickSkipReason(entryId: string, reason: SkipReason | null) {
    setSkippingId(entryId);
    startSkip(async () => {
      const r = await safeAction(
        setEntrySkippedReasonAction(entryId, reason),
        "No se pudo guardar el motivo.",
      );
      setSkippingId(null);
      if (r.error) {
        toast.error(r.error);
        return;
      }
      toast.success("Motivo guardado");
      setSkipAsking(null);
    });
  }

  return {
    /** Los platos, con el ✔ recién puesto ya a la vista. */
    entries: optimisticEntries,
    /** Id del plato que se está marcando como cocinado, o null. */
    markingId,
    markCooked,
    /** Plato recién descartado al que se le pregunta el motivo, o null. */
    skipAsking,
    /** Id del plato con una escritura de descarte en curso, o null. */
    skippingId,
    skip,
    pickSkipReason,
    /** Cerrar la pregunta sin contestarla: el plato ya quedó descartado. */
    closeSkipReason: () => setSkipAsking(null),
    /** Para `CookedDeductionsDrawer`. */
    deductions: {
      data: deductions,
      onClose: () => setDeductions(null),
      onDone: () => {
        setDeductions(null);
        router.refresh();
      },
    },
  };
}
