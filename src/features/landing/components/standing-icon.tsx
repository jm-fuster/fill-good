import type { ComponentProps } from "react";

import { NivelIcon } from "@/components/nivel-icon";

/** Lo que le sobra por debajo al lienzo de cada dibujo, en tanto por ciento. */
const FOOT: Record<string, number> = { carrito: 8.7 };
const USUAL_FOOT = 5.8;

/** Un dibujo de pie en una balda: baja lo justo para que su trazo pise la línea. */
export function StandingIcon(props: ComponentProps<typeof NivelIcon>) {
  return (
    <span
      className="block"
      style={{ translate: `0 ${FOOT[props.id] ?? USUAL_FOOT}%` }}
    >
      <NivelIcon {...props} />
    </span>
  );
}
