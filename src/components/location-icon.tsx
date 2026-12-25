"use client";

import { useLook } from "@/components/look-provider";
import { NivelIcon } from "@/components/nivel-icon";
import type { LocationType } from "@/lib/supabase/types";
import { LOCATION_ICONS } from "@/lib/units";

/** El dibujo de Nivel de cada sitio. «Otros» es una caja sin nombre. */
const NIVEL_PLACE: Record<LocationType, string> = {
  fridge: "nevera",
  freezer: "congelador",
  pantry: "despensa",
  other: "envase-caja",
};

/** El icono de un sitio de la casa. Decorativo: el nombre va siempre al lado. */
export function LocationIcon({
  location,
  size = 20,
  level,
}: {
  location: LocationType;
  size?: number;
  /** En Nivel, lo lleno que está. Con el aspecto de siempre no se ve. */
  level?: number;
}) {
  const nivel = useLook() === "nivel";
  return (
    <span aria-hidden className="inline-flex shrink-0">
      {nivel ? (
        <NivelIcon id={NIVEL_PLACE[location]} size={size} level={level} />
      ) : (
        LOCATION_ICONS[location]
      )}
    </span>
  );
}
