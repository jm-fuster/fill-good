"use client";

import { startTransition, useState, useTransition } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { PackageSearch, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { safeAction } from "@/lib/action-error";
import { todayLocalISO } from "@/lib/dates";
import { trackFromClient } from "@/features/usage/track";
import { setPantryReviewEnabledAction } from "../actions";
import type { WeeklyReview } from "../catch-up";
import type { PantryReviewEntry } from "../queries";
import { setReviewCookie, silencePantryWeek } from "./review-silence";
// Diferido: esta tarjeta vive en el shell, o sea en TODAS las rutas, y el
// modal arrastra `ProductIcon` y con él el registro de iconos (~78 KB gz).
// Importado directo, ese registro se cargaba en /ajustes, /perfil o /precios,
// que no pintan un solo icono de producto, aunque nadie abriera el repaso.
const PantryReviewModal = dynamic(
  () => import("./pantry-review-modal").then((m) => m.PantryReviewModal),
  { ssr: false },
);

/**
 * Tarjeta del repaso semanal de despensa: aparece en cualquier página de la app,
 * porque el insight es el mismo que el del repaso de platos — nadie entra al
 * inventario a corregir cantidades. Se aprovechan las visitas que ya ocurren
 * (mirar la lista, apuntar algo) para pedir veinte segundos.
 *
 * Recibe los candidatos ya elegidos por el servidor (`PantryReviewBanner`), así
 * que abrir el repaso no navega ni vuelve a consultar. Sin nada que preguntar recibe
 * null y no pinta nada, pero sigue montada: el panel vive dentro.
 */
export function PantryReviewCard({
  review: latest,
}: {
  review: WeeklyReview<PantryReviewEntry> | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [, startDisable] = useTransition();
  /*
    Lo que se está contestando. Con la primera respuesta la semana queda repasada, así que
    en cuanto algo vuelve a pintar la página —apuntar en la lista lo que falta, por
    ejemplo— el servidor deja de ofrecerlo, y el panel se cerraba de golpe en vez de
    despedirse.
  */
  const [held, setHeld] = useState<typeof latest>(null);
  const review = held ?? latest;

  // Apartada hasta mañana, o hasta la semana que viene: el servidor deja de mandarla, y
  // cuando vuelva a hacerlo hay que enseñarla otra vez.
  if (dismissed && latest === null) setDismissed(false);
  if (dismissed || review === null) return null;
  const offered = review.doubtful.length + review.items.length;

  /*
    Medición de uso: abrir y aplazar solo los ve el navegador —aplazar es una
    cookie, no pasa por el servidor—, así que se avisan desde aquí. Responder y
    desactivar se anotan en sus propias acciones.
  */
  function openReview() {
    setHeld(latest);
    setOpen(true);
    trackFromClient({
      name: "pantry_review_opened",
      props: { offered },
    });
  }

  /** La X no niega nada: solo aparta la pregunta hasta mañana. */
  function snooze() {
    setReviewCookie("pantry_review_snooze", todayLocalISO(), 2);
    setDismissed(true);
    trackFromClient({
      name: "pantry_review_postponed",
      props: { until: "tomorrow" },
    });
  }

  /** Lo aparta desde el panel: se cierra ya, sin esperar a que se guarde nada. */
  function putAway() {
    setOpen(false);
    setHeld(null);
    setDismissed(true);
  }

  function silenceWeek() {
    silencePantryWeek();
    putAway();
  }

  function disable() {
    putAway();
    startDisable(async () => {
      const r = await safeAction(
        setPantryReviewEnabledAction(false),
        "No se pudo guardar la preferencia.",
      );
      if (r.error) {
        toast.error(r.error);
        setDismissed(false);
        return;
      }
      toast.success("Puedes reactivarlo en Ajustes");
      router.refresh();
    });
  }

  return (
    <>
      <div className="mb-4 flex items-start gap-3 rounded-xl border bg-card p-3 print:hidden">
        <span
          aria-hidden
          className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground"
        >
          <PackageSearch className="size-5" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="flex flex-col gap-0.5">
            <p className="text-sm font-medium">¿Repasamos la despensa?</p>
            {/* Se promete el coste, no el beneficio: lo que frena a alguien que
                va con prisa es no saber si esto son veinte segundos o diez
                minutos. El número de productos ya dice que tiene final. */}
            <p className="line-clamp-2 text-xs text-muted-foreground">
              {offered} productos que llevan tiempo sin mirarse.{" "}
              {review.doubtful.length > 0
                ? "Es un minuto."
                : "Un toque cada uno."}
            </p>
          </div>
          {/* Tamaño por defecto (h-11): la tarjeta se toca con el pulgar, y
              `sm` (36 px) es para contextos densos no táctiles. */}
          <Button onClick={openReview} className="self-start">
            Repasar
          </Button>
        </div>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Recordármelo mañana"
          onClick={snooze}
        >
          <X aria-hidden className="text-muted-foreground" />
        </Button>
      </div>

      <PantryReviewModal
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          /*
            El refresco se aplaza al cierre, igual que en el repaso de platos. Y lo que se
            estaba contestando se suelta con él, a la vez: antes, el panel se quedaría sin
            nada dentro mientras baja.
          */
          if (!o) {
            startTransition(() => {
              router.refresh();
              setHeld(null);
            });
          }
        }}
        review={review}
        onSilenceWeek={silenceWeek}
        onDisable={disable}
      />
    </>
  );
}
