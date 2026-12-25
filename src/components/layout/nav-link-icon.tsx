"use client";

import { useLinkStatus } from "next/link";

import type { NavItem } from "@/components/layout/nav-items";
import { NivelNavIcon } from "@/components/layout/nivel-nav-icon";
import { useLook } from "@/components/look-provider";
import { cn } from "@/lib/utils";

/**
 * Icono de una entrada de navegación con indicador de navegación en curso: si
 * la ruta tarda en responder (sin prefetch, arranque en frío…), el icono pulsa
 * suavemente. El delay de la animación (en `--animate-nav-pending`) hace que
 * en navegaciones rápidas no se vea nada. Debe renderizarse DENTRO de un
 * `<Link>` — requisito de `useLinkStatus`.
 */
export function NavLinkIcon({
  item: { href, icon: Icon },
  active,
  className,
}: {
  item: NavItem;
  /** Resaltada. Solo se nota en Nivel, donde el icono se llena. */
  active: boolean;
  className?: string;
}) {
  const { pending } = useLinkStatus();
  const nivel = useLook() === "nivel";
  const icon = {
    "aria-hidden": true,
    "data-pending": pending || undefined,
    className: cn("data-[pending]:animate-nav-pending", className),
  };

  if (nivel) return <NivelNavIcon href={href} active={active} {...icon} />;
  return <Icon {...icon} />;
}
