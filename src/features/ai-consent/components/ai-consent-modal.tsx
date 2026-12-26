"use client";

import { useEffect, useRef } from "react";
import { ChevronLeft } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  ResponsiveModal,
  ResponsiveModalContent,
  ResponsiveModalDescription,
  ResponsiveModalFooter,
  ResponsiveModalHeader,
  ResponsiveModalTitle,
  enterModalView,
} from "@/components/ui/responsive-modal";
import { AiConsentCard } from "./ai-consent-card";

/**
 * Consentimiento de IA en un overlay, para dispararlo bajo demanda cuando una
 * acción de IA devuelve `needsAiConsent` (p. ej. generar menú sin haber
 * consentido; ver `useAskConsent`). No anidar bajo otro ResponsiveModal (ver
 * regla del proyecto): con un panel ya abierto va `AiConsentView`.
 */
export function AiConsentModal({
  open,
  onOpenChange,
  onAccepted,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAccepted: () => void;
}) {
  return (
    <ResponsiveModal open={open} onOpenChange={onOpenChange}>
      <ResponsiveModalContent>
        <ConsentNotice onAccepted={onAccepted} />
      </ResponsiveModalContent>
    </ResponsiveModal>
  );
}

/**
 * El mismo aviso como otra vista de un panel ya abierto, porque dos modales
 * encadenados se cierran solos. A un toque de seguir: quien no ha usado nunca la IA
 * es muchas veces la otra persona de la casa, y mandarla a Ajustes era dejarla sin
 * saber cómo se hace la cena.
 */
export function AiConsentView({
  onAccepted,
  onBack,
}: {
  onAccepted: () => void;
  onBack: () => void;
}) {
  const view = useRef<HTMLDivElement>(null);
  useEffect(() => enterModalView(view.current), []);
  return (
    <div
      ref={view}
      tabIndex={-1}
      role="group"
      aria-label="Antes de usar la IA"
      className="flex flex-col outline-none"
    >
      <ConsentNotice onAccepted={onAccepted} />
      <ResponsiveModalFooter className="pt-0">
        <Button type="button" variant="ghost" onClick={onBack}>
          <ChevronLeft aria-hidden />
          Volver
        </Button>
      </ResponsiveModalFooter>
    </div>
  );
}

function ConsentNotice({ onAccepted }: { onAccepted: () => void }) {
  return (
    <>
      <ResponsiveModalHeader className="sr-only">
        <ResponsiveModalTitle>Antes de usar la IA</ResponsiveModalTitle>
        <ResponsiveModalDescription>
          Consentimiento para procesar tus datos con la IA de Google.
        </ResponsiveModalDescription>
      </ResponsiveModalHeader>
      <div className="px-4 pt-2 pb-4 md:pt-4">
        <AiConsentCard onAccepted={onAccepted} className="border-0 p-0" />
      </div>
    </>
  );
}
