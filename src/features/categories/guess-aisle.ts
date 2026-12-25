import { normalizeName } from "@/lib/normalize";
import { ICON_SECTIONS } from "@/lib/product-icons/catalog";
import { guessProductIcon } from "@/lib/product-icons/guess";

/**
 * En qué pasillo está algo de lo que solo se sabe el nombre.
 *
 * El pasillo lo pone la categoría del producto, y la mayoría de lo que se apunta
 * no la tiene: lo que entra por un ticket se da de alta sin ella (en los dos
 * hogares con más tickets, dos de cada tres productos, dic-2026) y lo escrito a
 * mano no tiene ni producto. Todo eso caía en «Otros», al final de la lista y
 * lejos de su estantería.
 *
 * El dibujo que se adivina del nombre (`guessProductIcon`) ya sabe qué es cada
 * cosa, así que el pasillo sale de él. Solo se escribe aquí lo que el dibujo no
 * distingue. Lo fija `npm run check:adivina`.
 *
 * Los nombres son los de las 14 categorías con las que nace un hogar.
 */

/** Lo que el dibujo no dice, o no hay dibujo que lo diga. */
const BY_NAME: [RegExp, string][] = [
  [
    /\b((ultra)?congelad|cong\b|helad[oa]|croqueta|nugget|finger|varita|san jacobo)|^polos?\b/,
    "Congelados",
  ],
  // El bote de champú y el de lejía son el mismo dibujo, y la compresa y el papel
  // de cocina también.
  [
    /^(champu|acondicionador|desodorante|colonia|perfume|hidratante|protector solar|after shave|(crema|leche)( de)? (manos|corporal|facial|solar|hidratante)|compresa|tampon|panuelo|toallita|panal)|\bafeitar/,
    "Higiene",
  ],
  // Lo de desayunar, no la tableta de chocolate.
  [/^(cacao|colacao|cola cao|nesquik)/, "Despensa"],
  [/^(leche|bebida)( de)? (avena|soja|almendra|arroz|coco)/, "Lácteos y huevos"],
  [/^(fruta|frutos? rojo|macedonia de fruta)/, "Fruta"],
  // El zumo sale con el dibujo de su fruta.
  [/^(zumo|nectar\b)/, "Bebidas"],
  [/^gulas?\b/, "Pescado"],
  [/^petit suisse/, "Lácteos y huevos"],
  // Las que se compran frescas. El orégano o el laurel van con las especias.
  [/^(perejil|cilantro|albahaca|hierbabuena|menta|cebollino|ajete)/, "Verdura"],
  [/^limpia/, "Limpieza"],
];

/** El pasillo de cada sección del selector de iconos. */
const BY_SECTION: Record<string, string> = {
  Fruta: "Fruta",
  Verdura: "Verdura",
  Carne: "Carne",
  "Pescado y marisco": "Pescado",
  "Lácteos y huevos": "Lácteos y huevos",
  Panadería: "Panadería",
  Despensa: "Despensa",
  Dulces: "Snacks y dulces",
  Bebidas: "Bebidas",
  "Platos preparados": "Congelados",
  "Limpieza e higiene": "Limpieza",
  "Salud y farmacia": "Higiene",
};

/** Y los que en el súper no están con los de su sección. */
const BY_ICON: Record<string, string> = Object.fromEntries(
  Object.entries({
    Verdura: ["ensalada", "tofu"],
    Carne: ["hamburguesa", "perrito"],
    Despensa: [
      "aceituna", "maiz", "sardinas", "cafe", "tetera", "mate", "sopa", "fideos",
      "tortilla",
    ],
    Congelados: ["helado", "helado-cucurucho", "hielo"],
    "Snacks y dulces": [
      "cacahuetes", "almendras", "nueces", "pistachos", "castana", "patatas-bolsa",
    ],
    Higiene: ["jabon", "diente", "cepillo-dientes", "maquinilla", "pintalabios"],
    Mascotas: ["huellas", "hueso", "perro", "gato"],
  }).flatMap(([aisle, icons]) => icons.map((icon) => [icon, aisle])),
);

const ICON_AISLE = new Map(
  ICON_SECTIONS.flatMap(({ title, slugs }) =>
    slugs.map((slug) => [slug, BY_ICON[slug] ?? BY_SECTION[title]] as const),
  ),
);

/** El nombre del pasillo, o null si el del producto no da para saberlo. */
export function guessAisle(name: string): string | null {
  const normalized = normalizeName(name);
  const byName = BY_NAME.find(([pattern]) => pattern.test(normalized));
  if (byName) return byName[1];
  const icon = guessProductIcon(name);
  return (icon && ICON_AISLE.get(icon)) || null;
}
