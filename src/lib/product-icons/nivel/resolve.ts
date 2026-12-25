import { ICON_SECTIONS, isKnownIcon } from "../catalog";
import { guessProductIcon, resolveCategoryIcon } from "../guess";
import type { NIVEL_LABELS } from "./labels";

export type NivelVessel = keyof typeof NIVEL_LABELS;

/** Qué se dibuja: el icono, o un envase con el nombre abreviado si no se sabe cuál es. */
export type NivelDrawing = { id: string; letters?: string };

/**
 * El envase de un producto que la app no reconoce, según la sección del selector de
 * iconos a la que pertenece el de su categoría. Lo que falta aquí va en caja.
 */
const VESSEL_OF_SECTION: Record<string, NivelVessel> = {
  Fruta: "envase-cuenco",
  Verdura: "envase-cuenco",
  Carne: "envase-taper",
  "Pescado y marisco": "envase-taper",
  "Platos preparados": "envase-taper",
  "Lácteos y huevos": "envase-tarro",
  Despensa: "envase-tarro",
  Dulces: "envase-tarro",
  Bebidas: "envase-botella",
  "Limpieza e higiene": "envase-garrafa",
};

const VESSEL_OF_ICON = new Map(
  ICON_SECTIONS.flatMap(({ title, slugs }) =>
    slugs.map((slug) => [slug, VESSEL_OF_SECTION[title]] as const),
  ),
);

/** Las dos primeras letras de la primera palabra: «Ñoras secas» → «Ño». */
function lettersOf(name: string): string | undefined {
  const word = name.match(/\p{L}{2,}/u)?.[0];
  return word && word[0].toUpperCase() + word[1].toLowerCase();
}

/**
 * El dibujo de Nivel que le toca a un producto, o a una categoría si no lleva nombre.
 *
 * El de la categoría no pasa al producto como con los de siempre: un skyr con un
 * cartón de leche dice otra cosa, y en su tarro pone «Sk».
 */
export function resolveNivelIcon({
  slug,
  name,
  categoryIcon,
}: {
  slug?: string | null;
  name?: string | null;
  categoryIcon?: string | null;
}): NivelDrawing {
  const own = slug && isKnownIcon(slug) ? slug : guessProductIcon(name);
  if (own) return { id: own };

  const category = resolveCategoryIcon(categoryIcon);
  const icon = category.kind === "slug" ? category.slug : null;
  if (name) {
    return {
      id: (icon && VESSEL_OF_ICON.get(icon)) ?? "envase-caja",
      letters: lettersOf(name),
    };
  }
  // El de los congelados es un cubito, y la app ya tiene dibujado el congelador.
  if (icon === "hielo") return { id: "congelador" };
  return { id: icon ?? "envase-caja" };
}
