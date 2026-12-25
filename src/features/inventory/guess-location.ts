/**
 * Dónde se guarda en casa algo que la casa no ha tenido nunca (puro, sin I/O).
 *
 * Todo lo que llegaba por un ticket, desde la lista o a mano entraba en la
 * despensa, también el pescado. Medido el 25-dic-2026 en las dos casas que más la
 * usan: de 107 productos que alguien había puesto en su sitio, 22 eran de la
 * despensa. Y como lo que se movía volvía a entrar allí en la compra siguiente, 22
 * acabaron repartidos en dos sitios.
 *
 * Es solo la primera vez. Se escribe en `products.default_location` al dar de alta
 * el producto y, en cuanto alguien lo mueve, el sitio es ese (`rememberLocation`).
 * Lo fijan `npm run check:adivina` (los nombres) y `check:guardas` (las altas).
 */
import { guessAisle } from "@/features/categories/guess-aisle";
import { normalizeName } from "@/lib/normalize";
import { guessProductIcon } from "@/lib/product-icons/guess";
import type { LocationType } from "@/lib/supabase/types";

/** Dónde va lo de cada pasillo; lo que no está aquí, a la despensa. */
const BY_AISLE: Record<string, LocationType> = {
  Verdura: "fridge",
  Carne: "fridge",
  Pescado: "fridge",
  "Lácteos y huevos": "fridge",
  Congelados: "freezer",
  Limpieza: "other",
  Higiene: "other",
  Mascotas: "other",
};

// Los que en casa no van con los de su pasillo, por su dibujo.
/** El brik y lo que en la nevera se estropea antes. */
const DRY = new Set([
  "leche", "brik", "tomate", "patata", "boniato", "calabaza", "cebolla",
  "cebolla-morada", "ajo", "jengibre", "guisantes", "guindilla",
]);
/** La fruta que fuera no aguanta y lo preparado que se vende frío. */
const COLD = new Set([
  "fresa", "frambuesa", "arandanos", "cerezas", "uvas", "uvas-verdes", "higo",
  "pizza", "tortilla", "sushi", "sandwich", "burrito", "cerveza",
]);

const FROZEN = /\b(ultra)?cong(el|\b)|\bhelad[oa]/;

/** Se vende frío aunque los de su pasillo no. */
const CHILLED =
  /\b(fresc[oa]s?\b|pasteurizad|exprimid)|^(gazpacho|salmorejo|hummus|guacamole|falafel|cebollet|cebollas? tierna|ajos? tierno|frutos? rojo|masa|hojaldre|oblea|empanadas?\b|(filetes? (de )?)?anchoa|nata montada|natilla|flan|tartas?\b|mousse|tiramisu|profiterol|crema catalana|sobras?\b|tupper|taper)/;
const POWDERED = /\b(polvo|sobre)\b/;

const PRESERVED_PLANT =
  /\b(lata|tarro|bote|conserva|almibar|jugo|encurtid|vinagre|aceite|al natural|cocid|asad|piquillo|choricer|pepinillo|deshidratad|liofilizad|pasas?\b|sec[oa]s?\b)|^corazon(es)? de alcachofa|^esparragos?\b(?!.*(verde|triguer))/;
/** En lata, en tarro o seco: con una de estas ya no es de la nevera. */
const PRESERVED: Record<string, RegExp> = {
  Fruta: PRESERVED_PLANT,
  Verdura: PRESERVED_PLANT,
  Carne: /\b(lata|tarro|conserva)/,
  Pescado: /\b(lata|tarro|conserva|escabeche|al natural|tinta)/,
  // Sin esto, el de uva iba con las uvas.
  Bebidas: /^zumo/,
};

/** Una fruta empezada ya no espera en el frutero. */
const CUT = /\b(medi[oa] (?!kilo|docena)|mitad|cortad|partid|trocead|rodaja)/;

/** El sitio que dice el nombre. Si no dice nada, la despensa. */
export function guessLocation(name: string): LocationType {
  const n = normalizeName(name);
  const aisle = guessAisle(name) ?? "";
  const place = BY_AISLE[aisle] ?? "pantry";
  if (place === "other") return place;
  if (FROZEN.test(n)) return "freezer";
  if (CHILLED.test(n)) return POWDERED.test(n) ? "pantry" : "fridge";
  if (PRESERVED[aisle]?.test(n)) return "pantry";
  if ((aisle === "Fruta" || n.startsWith("calabaza")) && CUT.test(n)) return "fridge";
  const icon = guessProductIcon(name) ?? "";
  if (DRY.has(icon)) return "pantry";
  return COLD.has(icon) ? "fridge" : place;
}

/** Con menos de estos no es una costumbre, es una casualidad. */
const HABIT_MIN = 3;

/**
 * Lo mismo, sabiendo dónde tiene la casa lo demás: si la mayoría de su fruta está
 * en la nevera, la que no ha tenido nunca también va ahí.
 *
 * Se mira lo que es del mismo pasillo y en principio iría al mismo sitio, para que
 * las lechugas no se lleven las patatas a la nevera. Y solo manda a la nevera o a
 * «Otros». A la despensa no, porque hasta dic-2026 caía ahí todo y no dice nada
 * de la casa. Al congelador tampoco: lo que está ahí no avisa, y dar por congelado
 * un pollo que está en la nevera es callarse justo lo que más prisa corre.
 */
export function placeFinder(
  stored: readonly { name: string; location: LocationType }[],
): (name: string) => LocationType {
  const kindOf = (name: string) => `${guessAisle(name)} ${guessLocation(name)}`;
  const kept = stored.map((s) => ({ kind: kindOf(s.name), location: s.location }));
  return (name) => {
    const kind = guessAisle(name) && kindOf(name);
    const alike = kept.filter((k) => k.kind === kind);
    const habit = (["fridge", "other"] as const).find((place) => {
      const here = alike.filter((k) => k.location === place).length;
      return here >= HABIT_MIN && here > alike.length / 2;
    });
    return habit ?? guessLocation(name);
  };
}
