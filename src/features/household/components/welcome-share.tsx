"use client";

import { useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, Copy, Share2, User, Users } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { safeAction } from "@/lib/action-error";
import { trackFromClient } from "@/features/usage/track";

import { finishWelcomeAction } from "../actions";
import { useInviteLink } from "../use-invite-link";

/**
 * «¿Compartes la compra con alguien?», al terminar de crear un hogar.
 *
 * La pregunta existe porque la invitación es lo único que separa, en los datos
 * del 28-sep, a los hogares que siguen de los que se fueron; pero no da por
 * hecho que haya alguien a quien invitar. Quien vive solo contesta «solo yo» y
 * no se le vuelve a hablar de invitar: insistir es justo lo que le haría irse.
 * El texto no dice «pareja» a propósito, porque el hogar más activo son tres
 * personas.
 */
export function WelcomeShare({
  householdName,
  invitePath,
  inviteNote,
}: {
  householdName: string;
  invitePath: string;
  /** Quién no podrá unirse con el registro cerrado, o null (`invite-note.tsx`). */
  inviteNote: ReactNode;
}) {
  const [shares, setShares] = useState(false);
  const [pending, startTransition] = useTransition();
  const [leaving, setLeaving] = useState<"solo" | "skip" | null>(null);
  const { canShare, copyLink, shareLink } = useInviteLink({
    householdName,
    invitePath,
  });

  function answerYes() {
    setShares(true);
    trackFromClient({ name: "onboarding_shares", props: { answer: "yes" } });
  }

  function leave(answer: "solo" | "skip") {
    setLeaving(answer);
    startTransition(async () => {
      // Si sale bien no vuelve: la acción redirige a la lista.
      const r = await safeAction(
        finishWelcomeAction(answer),
        "No se pudo abrir la lista",
      );
      if (r.error) {
        toast.error(r.error);
        setLeaving(null);
      }
    });
  }

  if (shares) {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground text-pretty">
          Invita a quien compra contigo: pareja, familia, compañeros de piso…
          Al abrir el enlace verá tu nombre y el de «{householdName}», y en
          cuanto se una tendréis la misma lista. Caduca en 7 días; puedes
          generar otro en Ajustes.
        </p>
        {inviteNote}
        <div className="flex flex-col gap-2">
          {canShare ? (
            <Button size="lg" onClick={shareLink}>
              <Share2 aria-hidden />
              Compartir enlace
            </Button>
          ) : null}
          <Button
            size="lg"
            variant={canShare ? "outline" : "default"}
            onClick={copyLink}
          >
            <Copy aria-hidden />
            Copiar enlace
          </Button>
        </div>
        <Button asChild size="lg" variant="ghost">
          <Link href="/lista">
            Seguir a mi lista
            <ArrowRight aria-hidden />
          </Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <Button size="lg" onClick={answerYes} disabled={pending}>
        <Users aria-hidden />
        Sí, con alguien más
      </Button>
      <Button
        size="lg"
        variant="outline"
        onClick={() => leave("solo")}
        loading={pending && leaving === "solo"}
        disabled={pending}
      >
        <User aria-hidden />
        No, solo yo
      </Button>
      <Button
        variant="ghost"
        onClick={() => leave("skip")}
        loading={pending && leaving === "skip"}
        disabled={pending}
        className="self-center text-muted-foreground"
      >
        Ahora no
      </Button>
    </div>
  );
}
