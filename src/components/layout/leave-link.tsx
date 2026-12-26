"use client";

import Link from "next/link";

import { useLeave } from "@/hooks/use-leave";

/**
 * Un enlace para salir de la pantalla en la que está: la flecha de arriba, la X, «Listo».
 * Vuelve de verdad, como el «atrás» del móvil, en vez de poner otra pantalla encima.
 */
export function LeaveLink({
  href,
  ...props
}: Omit<React.ComponentProps<typeof Link>, "href"> & { href: string }) {
  const { leave } = useLeave();
  return (
    <Link
      {...props}
      href={href}
      onNavigate={(event) => {
        event.preventDefault();
        leave(href);
      }}
    />
  );
}
