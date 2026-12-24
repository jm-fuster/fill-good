"use client";

import { useSyncExternalStore } from "react";
import { toast } from "sonner";

import { trackFromClient } from "@/features/usage/track";

/**
 * Copiar y compartir el enlace de invitación. En un solo sitio porque invitan
 * dos pantallas, `/bienvenida` y «Mi hogar», y tienen que mandar lo mismo.
 *
 * Medición de uso: compartir solo lo ve el navegador. Se anota al TERMINAR
 * —copiado de verdad, o el diálogo de compartir completado— y no al pulsar,
 * porque lo que se quiere comparar con las invitaciones aceptadas son los
 * enlaces que salieron, no los diálogos que se abrieron y se cancelaron.
 */
export function useInviteLink({
  householdName,
  invitePath,
}: {
  householdName: string;
  /** Sin el dominio, que solo lo sabe el navegador (`getMyInvitePath`). */
  invitePath: string;
}) {
  // navigator.share solo existe en cliente; useSyncExternalStore devuelve false
  // en servidor e hidratación, evitando el desajuste de hidratación.
  const canShare = useSyncExternalStore(
    () => () => {},
    () => "share" in navigator,
    () => false,
  );

  const inviteUrl = () => window.location.origin + invitePath;

  function copyLink() {
    navigator.clipboard
      .writeText(inviteUrl())
      .then(() => {
        toast.success("Enlace copiado");
        trackFromClient({ name: "invite_shared", props: { via: "copy" } });
      })
      .catch(() => toast.error("No se pudo copiar"));
  }

  function shareLink() {
    navigator
      .share({
        title: `Únete a ${householdName} en Fill Good`,
        // Para quien no conoce la app, «hogar» no significa nada: la lista, sí.
        text: "Te invito a nuestra lista de la compra en Fill Good: lo que apunte cada uno lo vemos todos.",
        url: inviteUrl(),
      })
      .then(() =>
        trackFromClient({ name: "invite_shared", props: { via: "share" } }),
      )
      .catch(() => {
        // El usuario canceló el diálogo de compartir: no es un error.
      });
  }

  return { canShare, copyLink, shareLink };
}
