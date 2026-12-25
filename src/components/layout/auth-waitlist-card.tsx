"use client";

import { useState } from "react";
import { Waitlist } from "@clerk/nextjs";

/**
 * La tarjeta de Clerk para dejar el correo. Al apuntarte cambia el formulario por «Ya
 * estás en la lista de espera» sin decírselo a un lector de pantalla, así que se anuncia
 * lo que cambie desde que se envía. Desde el principio no: leería la tarjeta entera en
 * cuanto Clerk la pinta.
 *
 * En captura porque el formulario de Clerk no deja subir el envío.
 */
export function AuthWaitlistCard() {
  const [sent, setSent] = useState(false);
  return (
    <div
      aria-live={sent ? "polite" : undefined}
      onSubmitCapture={() => setSent(true)}
    >
      <Waitlist appearance={{ elements: { logoBox: "hidden!" } }} />
    </div>
  );
}
