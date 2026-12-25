import { ICON_SECTIONS, isKnownIcon } from "../catalog";
import { guessProductIcon, resolveCategoryIcon } from "../guess";
import { NIVEL_LABELS, NIVEL_SLUGS } from "./slugs";

export type NivelVessel = keyof typeof NIVEL_LABELS;

/** Qué se dibuja: un producto que ya lo está, o un envase con su nombre abreviado. */
export type NivelDrawing = { id: string; letters?: string };

/**
 * El envase de lo que aún no tiene dibujo, según la sección del selector de iconos
 * a la que pertenece. Lo que falta aquí va en caja.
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

/** Las dos primeras letras de la primera palabra: «Lentejas pardinas» → «Le». */
function lettersOf(name: string): string | undefined {
  const word = name.match(/\p{L}{2,}/u)?.[0];
  return word && word[0].toUpperCase() + word[1].toLowerCase();
}

/**
 * El dibujo de Nivel que le toca a un producto, o a una categoría si no lleva
 * nombre. Null si se pide un icono suelto que aún no está dibujado, que es lo que
 * hace el selector: ahí hace falta ver cuál es, y un envase no lo dice.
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
}): NivelDrawing | null {
  const own = slug && isKnownIcon(slug) ? slug : guessProductIcon(name);
  if (own && NIVEL_SLUGS.has(own)) return { id: own };
  if (own && !name) return null;

  const category = resolveCategoryIcon(categoryIcon);
  const fallback = category.kind === "slug" ? category.slug : "";
  if (!name && NIVEL_SLUGS.has(fallback)) return { id: fallback };
  if (!name && fallback === "hielo") return { id: "congelador" };

  return {
    id: VESSEL_OF_ICON.get(own ?? fallback) ?? "envase-caja",
    letters: name ? lettersOf(name) : undefined,
  };
}
