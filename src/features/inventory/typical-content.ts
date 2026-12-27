/**
 * Cuánto pesa una cebolla o cuánto trae una botella de aceite cuando nadie lo ha
 * escrito en la ficha (puro, sin I/O).
 *
 * Existe porque las recetas y la despensa no hablan igual: la receta pide 2 cebollas o
 * 150 g de tomate frito, y en casa hay 1 kg y un brick. Sin saber cuánto es cada cosa
 * no se podía descontar, y la app mandaba a escribirlo en la ficha. Medido el
 * 26-dic-2026: de los ingredientes que SÍ estaban en casa, uno de cada tres se quedaba
 * sin descontar solo por la unidad, y de 266 productos lo habían escrito en dos.
 *
 * Por orden: lo que diga la ficha, el tamaño que lleve el nombre («Mayonesa 450ml») y,
 * si no, la tabla. Lo de la tabla es una APROXIMACIÓN: viaja con `estimate`, así que se
 * enseña con «≈», y solo sirve para mover existencias. Nunca para un precio.
 *
 * Como en `shelf-life.ts`, un nombre cuenta si EMPIEZA por algo de la tabla («Croquetas
 * de pollo» no es pollo), y ante la duda se calla.
 *
 * Las piezas y las lonchas salen de las tablas de medidas caseras de la Universidad
 * Complutense y de la FDA; lo que no está en ninguna y los envases, del formato más
 * corriente en los súper de aquí. Entre dos formatos, el grande: quedarse corto al
 * descontar deja algo de más, y pasarse da por acabado lo que hay.
 *
 * Lo fija `npm run check:cocinado`.
 */
import { normalizeName, numberVariants } from "@/lib/normalize";
import type { UnitType } from "@/lib/supabase/types";
import { effectivePackSize, unitFamily, type UnitContent } from "@/lib/units";
import { headAt, isPreserved, nameWords } from "./product-name-words";

/** Lo que contiene cada unidad de algo, y cómo se gasta. */
export type KitchenContent = NonNullable<UnitContent> & {
  /**
   * Se gasta entero: nadie guarda un tercio de cebolla ni media lata de atún. Lo que
   * viene en botella, en bolsa o en bandeja se queda empezado.
   */
  whole?: boolean;
  /**
   * Las que cuenta una receta de cada una de las de casa. «2 ajos» son dos dientes, y en
   * la despensa lo que se cuenta es la cabeza.
   */
  pieces?: { count: number; name: string };
};

type Limits = {
  /** No puede llevar ninguna de estas palabras. */
  never?: RegExp;
  /** Vale también en conserva, congelado, rallado, en lonchas… */
  preserved?: boolean;
  /** Ya cocido viene en bote, y trae menos. */
  cooked?: number;
  pieces?: KitchenContent["pieces"];
};

type Entry = { size: number; unit: UnitType; whole: boolean } & Limits;
type Row = readonly [size: number, names: string, limits?: Limits];

/** Piezas: los gramos de una. */
const PIECES: readonly Row[] = [
  [50, "ajo", { never: /^(negro|tierno)/, pieces: { count: 10, name: "dientes" } }],
  [150, "cebolla, tomate, boniato, batata", {
    never: /^(orlando|solis|hida|apis|heinz)/,
  }],
  [170, "patata"],
  [200, "calabacin, pepino, aguacate, manzana, melocoton, nectarina, caqui"],
  [200, "chirimoya"],
  [80, "zanahoria"],
  [75, "puerro"],
  [180, "pimiento", { never: /^(piquillo|morron|choricer|padron)/ }],
  [100, "pimiento italiano, cogollo, alcachofa, kiwi"],
  [125, "nabo"],
  [270, "berenjena", { never: /^almagro/ }],
  [500, "lechuga, escarola, brocoli"],
  [600, "coliflor, romanesco"],
  [1000, "repollo, lombarda, col, calabaza"],
  [190, "pera"],
  [160, "platano, banana"],
  [225, "naranja"],
  [110, "limon"],
  [85, "mandarina, clementina"],
  [50, "albaricoque, ciruela", { never: /^(pasa|deshuesad)/ }],
  [275, "granada"],
  [375, "pomelo"],
  [125, "yogur, yogurt, mozzarella", { never: /^(bebib|liquid)/ }],
  // En lata y escurrido, que es como lo pide una receta.
  [60, "atun, bonito, caballa, melva", { preserved: true, never: /^fresc/ }],
  [85, "sardina", { preserved: true, never: /^fresc/ }],
  [70, "mejillon, berberecho", { preserved: true, never: /^fresc/ }],
];

const SLICES = { count: 8, name: "rebanadas" };
const NOT_MEAT = /^(membrillo|mechad|soja|perro|gato|gallo)/;

/** Bandejas, bolsas, botes y paquetes, con gramos dentro. */
const PACKS: readonly Row[] = [
  [250, "tomate cherry", { pieces: { count: 16, name: "piezas" } }],
  [250, "champinon, seta, portobello, shiitake", {
    pieces: { count: 14, name: "piezas" },
  }],
  [500, "fresa, freson", { pieces: { count: 30, name: "piezas" } }],
  [250, "esparrago, triguero, espinaca", { never: /^blanc/ }],
  [125, "canonigo, rucula, brote, mezclum"],
  [400, "judia verde, col bruselas"],

  [500, "pollo, pechuga, muslo, contramuslo, filete, pavo, conejo"],
  [500, "ternera, cerdo, cordero, lomo, solomillo, costilla"],
  [500, "carne", { never: NOT_MEAT }],
  [250, "salmon, merluza, bacalao, lubina, dorada", {
    preserved: true,
    never: /^(ahumad|escab|lata|aceite)/,
  }],
  [100, "salmon ahumado", { preserved: true }],
  [400, "gamba, langostino, gambon", { preserved: true, never: /^ajillo/ }],

  [100, "jamon", { preserved: true }],
  [150, "jamon cocido, jamon york, pavo cocido", { preserved: true }],
  [150, "bacon, beicon, panceta", { preserved: true }],
  [250, "chorizo", { preserved: true }],
  [200, "queso", { preserved: true }],
  [250, "queso fresco, queso batido, requeson, ricotta", { preserved: true }],
  [250, "mantequilla", { preserved: true, never: /^(cacahuete|soja)/ }],
  [500, "margarina", { preserved: true }],

  [1000, "arroz, harina, azucar, sal", {
    never: /^(leche|bano|lavavajilla|frit|tostad)/,
  }],
  [500, "macarron, espagueti, espiral, helice, fideo, tallarin, penne"],
  [500, "pasta", { never: /^(diente|dental|aji|curry|tomate|untar|modelar)/ }],
  [500, "cuscus, quinoa, avena, copo avena, pan rallado", { preserved: true }],
  [1000, "lenteja, garbanzo, alubia, judia blanca, judia pinta", {
    preserved: true,
    cooked: 400,
    never: /^(tostad|frit|chorizo|verdura|riojana|estofad)/,
  }],
  [400, "tomate frito, tomate triturado, tomate natural", { preserved: true }],
  [400, "tomate troceado, tomate pelado, tomate entero, pisto", {
    preserved: true,
  }],
  [140, "maiz", { preserved: true, never: /^(tortita|palomita|frit|tostad)/ }],
  [400, "guisante", { preserved: true }],
  [450, "menestra, verdura congelada", { preserved: true }],
  [450, "pan molde", { preserved: true, pieces: { ...SLICES, count: 18 } }],
  [250, "pan, baguette, chapata", {
    never: /^(hamburguesa|perrito|pita|sandwich)/,
    pieces: SLICES,
  }],
  [500, "cereal, miel", { preserved: true }],
  [350, "mermelada, crema cacahuete", { preserved: true }],
  [300, "mostaza", { preserved: true }],
  [200, "fruto seco, nuez, nueces, almendra, avellana, anacardo, pistacho", {
    preserved: true,
    never: /^moscada/,
  }],
  [200, "aceituna", { preserved: true }],
  [250, "cafe", { preserved: true, never: /^capsula/ }],
  [250, "tofu", { preserved: true }],
  [400, "cacao", { preserved: true }],
  [150, "chocolate", { preserved: true }],
  [190, "pesto", { preserved: true }],
];

/** Botellas y bricks, con mililitros. */
const BOTTLES: readonly Row[] = [
  [1000, "aceite", { preserved: true, never: /^(corporal|bebe|motor|spray)/ }],
  [1000, "leche", {
    preserved: true,
    never: /^(condensad|evaporad|polvo|coco|corporal|limpiad)/,
  }],
  [1000, "bebida avena, bebida soja, bebida almendra, bebida arroz", {
    preserved: true,
  }],
  [1000, "caldo", { preserved: true, never: /^(pastilla|cubit|sobre|polvo)/ }],
  [1000, "gazpacho, salmorejo, zumo", { preserved: true }],
  [1500, "agua", { never: /^(oxigenad|micelar|destilad|colonia|coco|mar)/ }],
  [750, "vinagre, vino, cava", { preserved: true }],
  [330, "cerveza"],
  [200, "nata", { preserved: true, never: /^(montad|spray)/ }],
  [450, "mayonesa, ketchup", { preserved: true }],
  [250, "salsa soja", { preserved: true }],
];

const entriesOf = (table: readonly Row[], unit: UnitType, whole = false) =>
  table.flatMap(([size, names, limits]) =>
    names
      .split(", ")
      .map((name): [string, Entry] => [name, { ...limits, size, unit, whole }]),
  );

const ENTRIES: ReadonlyMap<string, Entry> = new Map([
  ...entriesOf(PIECES, "g", true),
  ...entriesOf(PACKS, "g"),
  ...entriesOf(BOTTLES, "ml"),
]);

/** En qué viene, dicho delante: «Lata de atún», «Botella de aceite». */
const CONTAINER = /^(lata|bote|tarro|brick?|tetra|botella|garrafa|sobre)s?$/;

/** Una bolsa de puerro cortado no pesa lo que un puerro. */
const NOT_ONE = /^(bolsa|malla|red$|bandeja|cortad|trocead|laminad|picad|juliana)/;

const COOKED = /^(cocid|bote$|tarro)/;

/** La entrada por la que empieza un nombre: «tomate frito» antes que «tomate». */
function findEntry(productName: string): Entry | null {
  const all = nameWords(productName);
  const words = all.filter((w) => !CONTAINER.test(w));
  const head = headAt(words);
  if (head === -1) return null;
  const [first, second, ...rest] = words.slice(head);
  const others = second === undefined ? [] : [second, ...rest];
  const allowed = (entry: Entry | undefined, left: readonly string[]) =>
    entry !== undefined &&
    (entry.preserved || !isPreserved(all)) &&
    !(entry.whole && all.some((w) => NOT_ONE.test(w))) &&
    !left.some((w) => entry.never?.test(w));

  for (const a of numberVariants(first)) {
    for (const b of second === undefined ? [] : numberVariants(second)) {
      const entry = ENTRIES.get(`${a} ${b}`);
      if (allowed(entry, rest)) return entry!;
    }
  }
  for (const a of numberVariants(first)) {
    const entry = ENTRIES.get(a);
    if (!allowed(entry, others)) continue;
    return entry!.cooked && all.some((w) => COOKED.test(w))
      ? { ...entry!, size: entry!.cooked }
      : entry!;
  }
  return null;
}

/** «450ml», «1,5 kg», «2x250g», «6 x 1L»: cuántos y cuánto trae cada uno. */
const SIZE =
  /(?<![\p{L}\d.,])(?:(\d{1,2})\s?x\s?)?(\d+(?:[.,]\d+)?)\s?(kg|kilos?|gr?|gramos?|ml|cl|l|litros?)(?![\p{L}\d])/u;

/** «Pack 3», «pack de 6», «3 unidades». */
const COUNT =
  /(?<![\p{L}\d])(?:pack\s(?:de\s)?(\d{1,2})|(\d{1,2})\s?(?:unidades|uds?|latas|bri[ck]+s?))(?![\p{L}\d])/u;

/** Cuánto pesa o cabe, en gramos o mililitros, según cómo lo diga el nombre. */
const SIZE_UNITS: Record<string, [factor: number, unit: UnitType]> = {
  k: [1000, "g"],
  g: [1, "g"],
  m: [1, "ml"],
  c: [10, "ml"],
  l: [1000, "ml"],
};

/**
 * Lo que suele contener una unidad de un producto por su nombre, o null si no se sabe.
 *
 * `packSize` es el que tenga escrito el producto: con él cada unidad de casa ya es una
 * lata suelta, y el «pack 3» del nombre no cuenta.
 */
export function typicalContent(
  productName: string,
  packSize: number | null = null,
): KitchenContent | null {
  const name = normalizeName(productName);
  const isLoose = effectivePackSize("ud", packSize) !== null;

  // Con el tamaño escrito es un envase, y eso no es una aproximación.
  const size = SIZE.exec(name);
  if (size) {
    const [factor, unit] = SIZE_UNITS[size[3][0]];
    const each = Number(size[2].replace(",", ".")) * factor;
    const times = isLoose ? 1 : Number(size[1] ?? 1);
    return each > 0 ? { size: each * times, unit, estimate: false } : null;
  }

  const entry = findEntry(productName);
  if (!entry) return null;
  const count = isLoose ? null : COUNT.exec(name);
  const together = Number(count?.[1] ?? count?.[2] ?? 1);
  return {
    size: entry.size * together,
    unit: entry.unit,
    estimate: true,
    // Un «pack 3» se queda empezado, y lo que pide la receta ya son packs.
    ...(together === 1 &&
      (entry.pieces ? { pieces: entry.pieces } : { whole: entry.whole })),
  };
}

/** Las columnas de `products` de las que sale cuánto contiene cada unidad. */
export type ContentColumns = {
  name: string;
  pack_size: number | null;
  content_size: number | null;
  content_unit: UnitType | null;
  content_is_estimate: boolean;
};

/**
 * Cuánto contiene cada unidad de un producto: lo que diga su ficha y, si no dice nada,
 * lo habitual. Lo usa todo lo que mueve existencias, al comprar y al cocinar: con dos
 * factores distintos la despensa no cuadraría nunca.
 */
export function kitchenContent(product: ContentColumns): KitchenContent | null {
  if (product.content_size !== null && product.content_unit !== null) {
    return {
      size: Number(product.content_size),
      unit: product.content_unit,
      estimate: product.content_is_estimate,
    };
  }
  return typicalContent(product.name, product.pack_size);
}

/**
 * Lo mismo para una línea del ticket: si el rótulo lleva el tamaño («ACEITE 3L»), manda
 * sobre lo habitual, que diría un litro.
 */
export function boughtContent(
  product: ContentColumns,
  label: string,
): KitchenContent | null {
  const isDeclared = product.content_size !== null;
  const printed = isDeclared ? null : typicalContent(label, product.pack_size);
  return printed && !printed.estimate ? printed : kitchenContent(product);
}

/** De lo que se cuenta suelto y nadie tiene uno solo: los del envase pequeño. */
const COUNTED: Readonly<Record<string, number>> = {
  huevo: 6,
  yogur: 4,
  cerveza: 6,
};

/**
 * Con cuánto entra algo que está en casa y nadie ha dicho cuánto es: una unidad, un
 * kilo o un litro y, de lo que va por gramos o mililitros, un envase. Entraba «1 g» de
 * mantequilla, que se acababa con la primera tostada.
 */
export function starterQuantity(productName: string, unit: UnitType): number {
  if (unit === "ud") {
    const [first = ""] = nameWords(productName);
    const known = numberVariants(first).find((w) => w in COUNTED);
    return known ? COUNTED[known] : 1;
  }
  if (unit === "kg" || unit === "l") return 1;
  const content = typicalContent(productName);
  return content && unitFamily(content.unit) === unitFamily(unit)
    ? content.size
    : 250;
}
