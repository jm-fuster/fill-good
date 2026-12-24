/**
 * Cuánto aguanta lo fresco cuando nadie ha apuntado la fecha (puro, sin I/O).
 *
 * Existe porque pedirla a mano no funciona: medido el 24-dic-2026, de 274
 * productos con existencias 6 tenían caducidad, y 4 ya se habían pasado. Y lo
 * que más se tira —fruta, verdura, pan, carne del mostrador— ni siquiera la trae
 * impresa.
 *
 * Lo que sale de aquí es una APROXIMACIÓN y no se guarda en ningún sitio: se
 * calcula al leer, con el nombre, dónde está y el día que entró en casa
 * (`inventory_items.stocked_at`). Así cambia sola al renombrar el producto o al
 * pasarlo al congelador, y una pantalla que no sepa de esto no puede decir
 * «Caducado» de algo que nadie ha fechado. Con fecha de verdad, manda ella.
 *
 * **Ante la duda, callar.** Los avisos falsos enseñan a no mirar los buenos, así
 * que un nombre solo cuenta si EMPIEZA por algo de la tabla («Croquetas de
 * pollo» no es pollo) y nada en él dice que está conservado. Se queda fuera lo
 * que aguanta más de un mes y lo que se compra con meses por delante (el
 * embutido, la leche de brik).
 *
 * Los días salen de la OCU, de Consumer y de las tablas de las universidades de
 * Nebraska, Ohio y Maine, consultadas ese mismo día. En carne y pescado, el tope
 * del intervalo que dan y nunca más. En fruta y verdura no coinciden entre sí y
 * pasarse cuesta calidad, no salud: lo que dura en una casa sin salirse mucho de
 * ellas. Huevos, yogures y pan de molde sí traen fecha, y van con lo que suele
 * quedarles al comprarlos.
 */
import { shiftDays, todayLocalISO } from "@/lib/dates";
import { normalizeName, numberVariants } from "@/lib/normalize";
import type { LocationType } from "@/lib/supabase/types";
import type { FreshnessEstimate } from "./status";

/** Con qué otras palabras vale una entrada de la tabla. */
type Limits = {
  /** Tiene que llevar alguna de estas: el atún a secas es la lata. */
  only?: RegExp;
  /** No puede llevar ninguna de estas. */
  never?: RegExp;
  /** Todo lo demás del nombre tiene que ser de esto: el pan de marca es otro. */
  plain?: RegExp;
};

type Entry = Limits & { days: number };

const BREAD =
  /^(barra|pan|pueblo|rustic|galleg|payes|candeal|integral|centeno|artesan|caser|masa|madre|semilla|cereal|cristal|horno|blanc|\d)/;
const CUT_OF_MEAT =
  /^(fin|grues|baj|alt|extra|adobad|iberic|primera|plancha|guisar|empanar|hueso|sin|taco|tira|trozo|dado|trocead|pieza|bandeja|kg|gr?$|ud|\d)/;

const TABLE: readonly (readonly [days: number, names: string, Limits?])[] = [
  // Aves, picada, casquería, pescado y marisco: uno o dos días en todas partes.
  [2, "pollo, pechuga, muslo, contramuslo, ala, alita, jamoncito, codorniz"],
  [2, "conejo, hamburguesa, burger, albondiga, brocheta, higado"],
  // La pechuga de pavo a secas es casi siempre el fiambre.
  [2, "pavo, pechuga pavo", { only: /^(filete|muslo|contramuslo|fresc)/ }],
  [2, "salchicha, butifarra, longaniza, chorizo", { only: /^(fresc|criollo)/ }],
  [2, "pescado, merluza, pescadilla, lubina, dorada, salmon, bacalao, trucha"],
  [2, "rape, rodaballo, lenguado, emperador, boqueron, jurel, corvina, perca"],
  [2, "marisco, gamba, gambon, langostino, cigala, chipiron, sepia"],
  [2, "calamar", { never: /^roman/ }],
  [2, "almeja, vieira", { never: /^natural/ }],
  // A secas suele ser la lata.
  [2, "atun, bonito, sardina, caballa, mejillon, berberecho, navaja", {
    only: /^fresc/,
  }],
  // El resto de la carne, en piezas o en filetes.
  [4, "ternera, cerdo, cordero, anojo, vaca, duroc, angus, entrecot"],
  [4, "buey", { never: /^mar$/ }],
  [4, "bistec, chuleton, chuletilla, carrillera, carrillada, morcillo, redondo"],
  [4, "presa, secreto, pluma, churrasco, cinta lomo"],
  [4, "carne", { never: /^(membrillo|mechad|soja|perro|gato)/ }],
  [4, "filete, solomillo, chuleta, costilla, escalope", { plain: CUT_OF_MEAT }],
  // «Lomo ibérico» es el embuchado; el fresco dice «de cerdo».
  [4, "lomo", { plain: CUT_OF_MEAT, never: /^iberic/ }],

  [2, "baguette, barra", { plain: BREAD }],
  [3, "pan, hogaza, chapata, mollete", { plain: BREAD }],
  [10, "pan molde, pan hamburguesa, pan perrito, pan sandwich, pan bimbo"],

  [3, "fresa, freson, frambuesa, mora, higo, breva"],
  [5, "platano, banana, aguacate, cereza, picota, albaricoque, nispero"],
  [5, "nectarina, paraguayo, paraguaya, chirimoya"],
  [5, "melocoton", { never: /^mitad/ }],
  [5, "ciruela", { never: /^(pasa|deshuesad)/ }],
  [7, "pera, mango, papaya, melon, sandia, caqui, persimon, arandano"],
  [7, "pina", { never: /^(natural|jugo|rodaja)/ }],
  [7, "uva", { never: /^(pasa|pelad)/ }],
  [14, "mandarina, clementina, kiwi"],
  [21, "manzana, naranja, limon, pomelo"],
  [21, "lima", { never: /^una/ }],

  [4, "acelga, triguero"],
  [4, "esparrago", { only: /^(verde|triguer|manojo|fresc)/ }],
  [5, "espinaca, canonigo, rucula, brote, berro, mezclum, kale, pak choi"],
  [5, "ensalada", { never: /^(rusa|alemana|pasta|arroz|patata|cangrejo)/ }],
  [5, "champinon, seta, portobello, shiitake, brocoli, coliflor, romanesco"],
  [5, "col bruselas, alcachofa, ajete"],
  [5, "judia", { only: /^verde/ }],
  // Sin «fresco» o «manojo» es el bote de las especias.
  [5, "perejil, cilantro, albahaca, hierbabuena, menta, eneldo, cebollino", {
    only: /^(fresc|manojo)/,
  }],
  [7, "lechuga, cogollo, endivia, escarola, pepino, calabacin"],
  [7, "berenjena", { never: /^almagro/ }],
  [7, "cebolleta, hinojo, pimiento padron"],
  [7, "tomate", {
    never: /^(natural|trocead|pelad|enter|orlando|solis|hida|apis|heinz)/,
  }],
  [10, "puerro"],
  [14, "pimiento", { never: /^(piquillo|morron|choricer)/ }],
  [14, "apio, col, repollo, lombarda, nabo, rabano"],
  [21, "zanahoria"],

  [7, "leche", { only: /^(fresc|pasteurizad)/ }],
  [14, "queso fresco, queso blanco, queso burgos, mozzarella, burrata"],
  [14, "requeson, ricotta"],
  [21, "yogur, yogurt, kefir, cuajada, actimel, danacol, bifidus"],
  [21, "huevo", { never: /^(chocolate|kinder|pascua|hilad|liquid|dur)/ }],

  [3, "sobra, resto, tupper, taper"],
];

const ENTRIES: ReadonlyMap<string, Entry> = new Map(
  TABLE.flatMap(([days, names, limits]) =>
    names.split(", ").map((name) => [name, { ...limits, days }] as const),
  ),
);

/** Lo que va delante de un nombre sin decir qué es: «Bandeja de», «Pierna de». */
const BEFORE =
  /^(\d.*|kg|kilo|gr?|ml|uds?|unidad|bandeja|bolsa|malla|manojo|paquete|pack|caja|docena|pieza|racimo|tarrina|hoja|rodaja|taco|tira|dado|trozo|porcion|medi[oa]|cabeza|pierna|paletilla|aguja|magro|falda|contra|tapa|babilla|mini|baby|primero|fresc[oa]|ecologic[oa]|mezcla)(e?s)?$/;

const LINKING = /^(de|del|la|las|el|los|en|y|con|para|al|a)$/;

/** Está conservado, cocinado o no es comida: con una de estas no hay cálculo. */
const PRESERVED =
  /^(ultracongelad|congelad|cong$|lata|bote$|tarro|conserva|almibar|escab|vinagre|aceite|encurtid|frit|rallad|triturad|concentrad|polvo|deshidratad|liofilizad|sec[oa]s?$|ahumad|marinad|curad|embuchad|sajonia|confitad|caramelizad|empanad|rebozad|rellen|precocinad|cocid|asad|brasead|ajillo|salsa|barbacoa|crujient|exprimid|loncha|tostad|chips|snack|vegetal|vegan|tofu|helad|untar|salad[oa]|salazon)/;

/** Una vez cortado aguanta mucho menos: media sandía, el puerro en bolsa. */
const CUT = /^(medi[oa]|mitad|cortad|partid|trocead|laminad|rodaja|trozo)/;
const CUT_DAYS = 4;
const MINCED = /^picad/;
const MINCED_DAYS = 2;

/** Cortes que valen para la carne y para el pescado: manda de qué son. */
const CUTS_OF_ANYTHING = /^(filete|lomo|solomillo|chuleta|costilla|escalope)$/;

/** La entrada de la tabla que empieza en esa palabra, y cuántas ocupa. */
function entryAt(words: readonly string[], at: number) {
  for (const length of [2, 1]) {
    const [first, second] = words.slice(at, at + length);
    if (first === undefined || (length === 2 && second === undefined)) continue;
    for (const a of numberVariants(first)) {
      for (const b of length === 2 ? numberVariants(second) : [""]) {
        const name = length === 2 ? `${a} ${b}` : a;
        const entry = ENTRIES.get(name);
        if (entry) return { name, entry, end: at + length };
      }
    }
  }
  return null;
}

/** Días que aguanta un producto por su nombre, o null si no se sabe. */
export function shelfLifeDays(productName: string): number | null {
  const words = normalizeName(productName)
    // Media docena de huevos no es algo cortado por la mitad.
    .replace(/\bmedi[oa] (docena|kilo)\b/, "$1")
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 0 && !LINKING.test(w));
  if (words.some((w) => PRESERVED.test(w))) return null;

  let at = words.findIndex((w) => !BEFORE.test(w));
  if (at === -1) return null;
  let found = entryAt(words, at);
  if (found && CUTS_OF_ANYTHING.test(found.name)) {
    // «Filete de contra de pollo»: es pollo, y dura lo que el pollo.
    for (let i = found.end; i < words.length; i += 1) {
      const animal = entryAt(words, i);
      if (!animal || CUTS_OF_ANYTHING.test(animal.name)) continue;
      at = i;
      found = animal;
      break;
    }
  }
  if (!found) return null;

  const { entry, end } = found;
  const others = words.filter((_, i) => i < at || i >= end);
  if (entry.only && !others.some((w) => entry.only!.test(w))) return null;
  if (entry.never && others.some((w) => entry.never!.test(w))) return null;
  if (entry.plain && !others.every((w) => entry.plain!.test(w))) return null;

  if (words.some((w) => MINCED.test(w))) return Math.min(entry.days, MINCED_DAYS);
  if (words.some((w) => CUT.test(w))) return Math.min(entry.days, CUT_DAYS);
  return entry.days;
}

/**
 * Lo que se escribe en una fila, además de la cantidad, cuando entra algo recién
 * comprado: el día y, si estaba a cero, sin la fecha ni el «consumir pronto», que
 * eran de lo que se acabó. Heredarlos hacía nacer «Caducado» lo recién comprado.
 *
 * El día es siempre el de lo último que entró, aunque quedara algo de antes: con
 * el más antiguo, seis tomates nuevos avisarían por el que quedaba.
 */
export function restocked(wasEmpty: boolean, stockedAt = todayLocalISO()) {
  return wasEmpty
    ? { stocked_at: stockedAt, expiry_date: null, use_soon: false }
    : { stocked_at: stockedAt };
}

/**
 * Hasta cuándo conviene gastar lo que hay en una fila del inventario, o null si
 * no hay nada que calcular: tiene fecha de verdad, no quedan existencias, está en
 * el congelador, no se sabe cuándo entró o no es de lo que se estropea pronto.
 */
export function estimateFreshness(
  productName: string,
  row: {
    location: LocationType;
    quantity: number;
    expiry_date: string | null;
    stocked_at: string | null;
  },
): FreshnessEstimate | null {
  if (row.expiry_date !== null || row.stocked_at === null) return null;
  if (!(Number(row.quantity) > 0) || row.location === "freezer") return null;
  const days = shelfLifeDays(productName);
  return days === null ? null : { until: shiftDays(row.stocked_at, days), days };
}
