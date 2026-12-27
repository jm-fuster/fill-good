"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { ChevronLeft } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  enterModalView,
  ResponsiveModal,
  ResponsiveModalContent,
  ResponsiveModalDescription,
  ResponsiveModalFooter,
  ResponsiveModalHeader,
  ResponsiveModalTitle,
} from "@/components/ui/responsive-modal";
import { safeAction } from "@/lib/action-error";
import { AiConsentView } from "@/features/ai-consent/components/ai-consent-modal";
import { saveHowYouEatAction } from "../actions";
import type { MenuPrefs } from "../queries";
import {
  AvoidField,
  DietField,
  prefsSaved,
  ServingsField,
  type EatingState,
} from "./menu-prefs";

const TITLE = "¿Cómo se come en casa?";

/**
 * Lo que hay que saber de una casa para proponerle platos: para cuántos se cocina, qué
 * dieta se sigue y qué se evita. Se pregunta cuando sirve de algo, que es al pedirlos por
 * primera vez, y viene contestado con lo más corriente: de un toque se pasa.
 *
 * Eran seis preguntas en un panel que se abría solo al entrar en Menús, antes de haber
 * visto nada. De las cinco casas que habían pasado por él en dic-2026, ninguna tocó la
 * dieta, lo que evita ni las raciones: la que tiene tres personas se quedó con platos
 * para dos.
 */
export function HowYouEat({
  prefs,
  action,
  beforeAi = false,
  isView = false,
  onSaved,
  onBack,
}: {
  prefs: MenuPrefs;
  /** Lo que dice el botón: lo que pasa al contestar. */
  action: string;
  /** Detrás va la IA. Si falta su permiso, se pide aquí: otro panel no se abriría. */
  beforeAi?: boolean;
  /** Es otra vista de un panel que ya estaba abierto, y no lo primero que enseña. */
  isView?: boolean;
  onSaved: () => void;
  onBack: () => void;
}) {
  const [answer, setAnswer] = useState<EatingState>({
    servings: prefs.servings,
    dietStyle: prefs.dietStyle,
    avoidText: prefs.avoidText ?? "",
  });
  const [saving, startSaving] = useTransition();
  const [consenting, setConsenting] = useState(false);

  // Se queda con lo del principio: al cerrarse el panel, «Volver» pasaría a ser
  // «Cancelar» a la vista.
  const [canGoBack] = useState(isView);
  const view = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (canGoBack) enterModalView(view.current);
  }, [canGoBack]);

  function save() {
    startSaving(async () => {
      const r = await safeAction(
        saveHowYouEatAction(answer, beforeAi),
        "No se pudo guardar.",
      );
      if (r.error) {
        toast.error(r.error);
        return;
      }
      if (r.already) {
        toast.info("En tu casa ya habían contestado", {
          description:
            "Mira lo que pone en los ajustes del menú y cámbialo si hace falta.",
          duration: 9000,
        });
        onBack();
        return;
      }
      if (r.note || !beforeAi) prefsSaved("Preferencias guardadas", r.note);
      if (r.needsAiConsent) setConsenting(true);
      else onSaved();
    });
  }

  if (consenting) return <AiConsentView onAccepted={onSaved} onBack={onBack} />;

  return (
    <div
      ref={view}
      tabIndex={-1}
      role="group"
      aria-label={TITLE}
      className="flex flex-col outline-none"
    >
      <ResponsiveModalHeader>
        <ResponsiveModalTitle>{TITLE}</ResponsiveModalTitle>
        <ResponsiveModalDescription>
          Es para elegir los platos. Puedes cambiarlo cuando quieras en los ajustes
          del menú.
        </ResponsiveModalDescription>
      </ResponsiveModalHeader>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
        className="flex flex-col gap-4 px-4"
      >
        <ServingsField
          value={answer.servings}
          onChange={(servings) => setAnswer({ ...answer, servings })}
        />
        <DietField
          value={answer.dietStyle}
          onChange={(dietStyle) => setAnswer({ ...answer, dietStyle })}
        />
        <AvoidField
          value={answer.avoidText}
          onChange={(avoidText) => setAnswer({ ...answer, avoidText })}
        />
        <ResponsiveModalFooter sticky>
          <Button type="submit" size="lg" loading={saving}>
            {action}
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={onBack}
            disabled={saving}
          >
            {canGoBack ? (
              <>
                <ChevronLeft aria-hidden />
                Volver
              </>
            ) : (
              "Cancelar"
            )}
          </Button>
        </ResponsiveModalFooter>
      </form>
    </div>
  );
}

/**
 * La misma pregunta en una línea, encima de unos platos que salen sin saber nada de la
 * casa. Va siempre puesta aunque no pregunte: contestada, la línea se va, y con ella se
 * iría el panel a medio cerrar.
 */
export function HowYouEatLine({
  prefs,
  asks,
}: {
  prefs: MenuPrefs;
  asks: boolean;
}) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  return (
    <>
      {asks ? (
        <p className="mb-2 flex flex-wrap items-center gap-x-1 text-sm text-muted-foreground">
          Salen platos de todo tipo.
          <Button
            type="button"
            variant="link"
            onClick={() => setOpen(true)}
            className="px-0"
          >
            ¿En casa no se come algo?
          </Button>
        </p>
      ) : null}
      <ResponsiveModal open={open} onOpenChange={setOpen}>
        <ResponsiveModalContent>
          <HowYouEat
            prefs={prefs}
            action="Guardar"
            onSaved={close}
            onBack={close}
          />
        </ResponsiveModalContent>
      </ResponsiveModal>
    </>
  );
}
