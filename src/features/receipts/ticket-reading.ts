"use client";

import { useEffect, useEffectEvent } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { newRowId } from "@/features/shopping-list/row-id";
import { actionErrorMessage } from "@/lib/action-error";
import { createAiRequests, type AiPhase } from "@/lib/ai-requests";
import type { ScanState } from "./actions";

/**
 * Mandar un ticket a leer y enterarse de que está leído, se siga o no en la pantalla
 * de los tickets.
 */

/** Se lee uno cada vez. */
const KEY = "ticket";

/** Una foto sale en segundos, pero un PDF de 4 MB con mala cobertura, no. */
const ARRIVE_MS = 60_000;
/** Lo que se da el servidor (60 s) y lo que tarda en guardarlo. */
const PATIENCE_MS = 80_000;

const { ask, resume, useOpen, useArrival } = createAiRequests<ScanState>();

/**
 * Los que ya ha mandado o esperado este navegador. Al volver atrás, Next enseña la
 * página como estaba, y puede seguir diciendo que uno de ellos se está leyendo.
 */
const known = new Set<string>();
/** Lo mismo con el que acaba de llegar: esa copia de la página aún no lo tiene. */
let outdated = false;

const pathOf = (receiptId: string) => `/api/tickets/${receiptId}`;

const lost = (err: unknown): ScanState => ({
  error: actionErrorMessage("No se pudo leer el ticket.", err),
  retry: true,
});

export const reviewHref = (receiptId: string) => `/escanear/${receiptId}/revisar`;

/** En qué punto va el ticket que se está leyendo, o null si no hay ninguno. */
export function useTicketPhase(): AiPhase | null {
  return useOpen().get(KEY) ?? null;
}

/** La pantalla de los tickets, cuando está delante, se encarga del que llega. */
export function useTicketRead(onRead: (receiptId: string) => void) {
  const router = useRouter();
  useArrival((_key, { receiptId }) => {
    if (!receiptId) return false;
    outdated = true;
    onRead(receiptId);
    return true;
  });
  // Quien vuelve de la revisión sin acabarla tiene que verlo entre los pendientes. Si
  // no, parece que se ha perdido y lo escanea otra vez.
  useEffect(() => {
    if (!outdated) return;
    outdated = false;
    router.refresh();
  }, [router]);
}

/** Cuenta cómo ha ido, cuando no lo está enseñando ya la pantalla. */
function useTell() {
  const router = useRouter();

  return function tell(
    receiptId: string,
    read: Awaited<ReturnType<typeof ask>>,
    again?: () => void,
  ) {
    if (!read) return;
    const { error, retry, store } = read.answer;
    if (error) {
      toast.error(
        error,
        retry && again
          ? { duration: 10_000, action: { label: "Reintentar", onClick: again } }
          : undefined,
      );
      return;
    }
    if (read.onScreen) return;
    toast.success(
      store
        ? `Ya puedes revisar el ticket de ${store}`
        : "Ya puedes revisar el ticket",
      {
        duration: 10_000,
        action: {
          label: "Revisar",
          onClick: () => router.push(reviewHref(receiptId)),
        },
      },
    );
    // Para que «Añadir ticket» lo tenga entre los pendientes al volver a ella.
    router.refresh();
  };
}

export function useReadTicket() {
  const tell = useTell();

  /** Manda el ticket. Repetirlo con el mismo id no lo lee ni lo guarda dos veces. */
  return async function readTicket(file: File, receiptId = newRowId()) {
    known.add(receiptId);
    const body = new FormData();
    body.append("file", file);
    const read = await ask(KEY, pathOf(receiptId), {
      body,
      arriveMs: ARRIVE_MS,
      patienceMs: PATIENCE_MS,
      lost,
    });
    tell(receiptId, read, () => void readTicket(file, receiptId));
  };
}

/**
 * Sigue esperando el ticket que ya se estaba leyendo al abrir la página, que se mandó
 * antes de recargarla. Dice si está a punto de hacerlo: es lo que hay que pintar
 * mientras la página arranca, hasta que `useTicketPhase` lo sepa.
 */
export function useResumeTicket(reading: string | null): boolean {
  const tell = useTell();
  const resumeReading = useEffectEvent(async (receiptId: string) => {
    if (known.has(receiptId)) return;
    known.add(receiptId);
    tell(receiptId, await resume(KEY, pathOf(receiptId), lost));
  });
  useEffect(() => {
    if (reading) void resumeReading(reading);
  }, [reading]);

  return reading !== null && !known.has(reading);
}
