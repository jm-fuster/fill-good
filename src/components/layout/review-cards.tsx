"use client";

import { Fragment } from "react";
import { usePathname } from "next/navigation";

import { InstallCard } from "@/features/push/components/install-card";

/**
 * Coloca las tarjetas de los repasos: encima de la página en toda la app y debajo
 * en Hoy, que ya empieza con lo que se viene a ver y no con una pregunta.
 *
 * Es la misma tarjeta en los dos sitios, movida con `key`: con una por sitio, la
 * que se acaba de cerrar volvería a salir al cambiar de pantalla.
 *
 * La de instalar la app solo sale en Hoy, y detrás de los repasos: por eso está aquí
 * y no en la página.
 */
export function ReviewCards({
  cards,
  children,
}: {
  cards: React.ReactNode;
  children: React.ReactNode;
}) {
  const below = usePathname() === "/hoy";
  const review = (
    <div
      key="repasos"
      data-slot="reviews"
      className={below ? "mt-4" : undefined}
    >
      {cards}
    </div>
  );
  const page = <Fragment key="pagina">{children}</Fragment>;
  return below
    ? [page, review, <InstallCard key="instalar" />]
    : [review, page];
}
