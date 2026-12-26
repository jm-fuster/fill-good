import type { UnitType } from "@/lib/supabase/types";

export type ParsedItem = {
  /** Nombre del producto, sin el fragmento de cantidad. */
  name: string;
  /** Cantidad detectada, o null si no había un patrón claro. */
  quantity: number | null;
  /** Unidad detectada (del enum), o null. */
  unit: UnitType | null;
};

/** Alias de unidad → unidad canónica del enum (ud, g, kg, ml, l). */
const UNIT_ALIASES: Record<string, UnitType> = {
  ud: "ud",
  uds: "ud",
  u: "ud",
  unidad: "ud",
  unidades: "ud",
  g: "g",
  gr: "g",
  grs: "g",
  gramo: "g",
  gramos: "g",
  kg: "kg",
  kgs: "kg",
  kilo: "kg",
  kilos: "kg",
  kilogramo: "kg",
  kilogramos: "kg",
  ml: "ml",
  mililitro: "ml",
  mililitros: "ml",
  l: "l",
  lt: "l",
  litro: "l",
  litros: "l",
  // Unidades, de doce en doce (`DOZEN`).
  docena: "ud",
  docenas: "ud",
};

const DOZEN = /^docenas?$/i;

/** El número es del nombre: «7 up», «3 en uno», «bolsas de 30 y 50 litros». */
const NUMBER_IN_NAME = /^(?:up|en)(?:\s|$)|\sy$/i;

/**
 * Tope de una cantidad SIN unidad. Por encima, el número es parte del nombre
 * («1906 reserva especial», «500 servilletas»): nadie apunta cien de algo de uno
 * en uno. Con unidad no hay tope, que 500 g sí es una cantidad.
 */
const MAX_COUNT = 99;

/** Desde aquí, «200 de jamón york» son gramos. */
const MIN_GRAMS = 50;

/** Los números con letra, que es como se dictan y como los escribe quien te manda la lista. */
const NUMBER_WORDS: Record<string, string> = {
  "un par de": "2",
  "un par": "2",
  un: "1",
  una: "1",
  dos: "2",
  tres: "3",
  cuatro: "4",
  cinco: "5",
  seis: "6",
  siete: "7",
  ocho: "8",
  nueve: "9",
  diez: "10",
  doce: "12",
  // Sin número delante, es uno: «docena de huevos», «kilo y medio de carne».
  docena: "1 docena",
  kilo: "1 kilo",
  litro: "1 litro",
};

/** «Un cuarto de jamón york» se deja como está: son 250 g, pero el de pollo no. */
const NUMBER_WORD = new RegExp(
  `^(?:${Object.keys(NUMBER_WORDS).join("|")})(?=\\s(?!cuarto)|$)`,
  "i",
);

/** Solo delante de una medida: «medio kilo» son 0,5 kg, y «media sandía», media sandía. */
const FRACTIONS: Record<string, string> = {
  medio: "0,5",
  media: "0,5",
  "1/2": "0,5",
  "½": "0,5",
  "1/4": "0,25",
  "¼": "0,25",
  "3/4": "0,75",
  "¾": "0,75",
};

/** El «de» que une cantidad y producto: «1 kg de tomates», «500 g d'arròs». */
const LINKING_DE = /^(?:de(?:\s+|$)|d['’]\s*)/i;

/** En lo que viene, que también se dice detrás: «leche, 2 botellas», «atún 3 latas». */
const CONTAINERS =
  "(?:bandeja|barra|bolsa|bote|botella|bri(?:c|k|ck)|caja|cart[oó]n|garrafa|lata|malla|manojo|pack|paquete|sobre|tableta|tarrina|tarro|tubo)(?:e?s)?";
export const CONTAINER = new RegExp(`^${CONTAINERS} de `, "i");
/** Cuántos envases. Sin una cantidad delante, el envase es del nombre: «atún en lata». */
const HOW_MANY = `(?:\\d\\S*|${Object.keys(NUMBER_WORDS).join("|")}|medi[oa]|un[oa]s|vari[oa]s|algun[oa]s?)`;
const CONTAINER_LAST = new RegExp(
  `^(.+?)[,:]?\\s(${HOW_MANY} ${CONTAINERS})$`,
  "i",
);

/** «Atún: 3 latas» → «3 latas de atún». Las marcas conservan sus mayúsculas. */
const containerFirst = (text: string) =>
  text.replace(CONTAINER_LAST, (_, name: string, amount: string) =>
    /^.\P{Lu}*$/u.test(name)
      ? `${amount} de ${name.toLowerCase()}`
      : `${amount} de ${name}`,
  );

/** «1.500 g» son mil quinientos; «1.500 kg», uno y medio. */
export const THOUSANDS =
  /(\d)\.(\d{3})(?=\s?(?:gr?s?|gramos?|ml|mililitros?|cc)(?!\p{L}))/giu;

function toNumber(raw: string): number | null {
  const n = Number(raw.replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** La unidad que nombra una palabra (con o sin punto: «kg.»), si es alguna. */
function unitOf(word: string): UnitType | undefined {
  return UNIT_ALIASES[word.toLowerCase().replace(/\.$/, "")];
}

/** «dos leches» → «2 leches», «medio kilo de carne» → «0,5 kilo de carne». */
function withDigits(text: string): string {
  const digits = text.replace(
    NUMBER_WORD,
    (word) => NUMBER_WORDS[word.toLowerCase()],
  );
  const [first, next, ...rest] = digits.split(" ");
  if (!next || !unitOf(next)) return digits;
  if (/^\d+$/.test(first) && /^y medi[oa](?:\s|$)/i.test(rest.join(" "))) {
    return [`${first},5`, next, ...rest.slice(2)].join(" ");
  }
  return [FRACTIONS[first.toLowerCase()] ?? first, next, ...rest].join(" ");
}

/** Junta las piezas, o null si lo que queda no se lee como cantidad + nombre. */
function buildItem(
  rawName: string,
  rawNumber: string,
  unitWord = "",
): ParsedItem | null {
  const name = rawName.trim().replace(LINKING_DE, "");
  const count = toNumber(rawNumber);
  const unit = unitOf(unitWord) ?? null;
  if (name.length === 0 || count === null) return null;
  if (NUMBER_IN_NAME.test(name)) return null;
  if (unit === null && count > MAX_COUNT) return null;
  return { name, quantity: DOZEN.test(unitWord) ? count * 12 : count, unit };
}

/** Número al inicio: "2 yogures griegos", "300g arroz", "1 kg de tomates". */
function parseLeading(text: string): ParsedItem | null {
  const match = /^(\d+(?:[.,]\d+)?)(\s*)(\S+)(?:\s(.+))?$/.exec(text);
  if (!match) return null;
  const [, number, gap, word, rest = ""] = match;
  if (unitOf(word)) return buildItem(rest, number, word);
  if (/^[x×]$/i.test(word)) return buildItem(rest, number);
  if (/^de$/i.test(word) && Number(number) >= MIN_GRAMS) {
    return buildItem(rest, number, "g");
  }
  // Pegado al número y sin ser unidad («7up», «2x250g»), es parte del nombre.
  return gap ? buildItem(`${word} ${rest}`, number) : null;
}

/** Número al final: "aceite 1,5 l", "arroz 300 g", "leche 2", "pan x2". */
function parseTrailing(text: string): ParsedItem | null {
  const match =
    /^(.+?)\s(?:[x×]\s?)?(\d+(?:[.,]\d+)?)\s?([a-z]+\.?)?$/i.exec(text);
  if (!match) return null;
  const [, name, number, word] = match;
  // Letras que no son unidad: «papel 12 rollos», «vino 75cl».
  return !word || unitOf(word) ? buildItem(name, number, word) : null;
}

/** Una cantidad sin decir de qué: «6 ud», «1,5 kg», «x2» o «3» a secas. */
export function parseAmount(
  text: string,
): Pick<ParsedItem, "quantity" | "unit"> | null {
  // Se lee como si fuera detrás de un nombre, con uno de mentira.
  const plain = withDigits(text.trim().replace(THOUSANDS, "$1$2"));
  const item = parseTrailing(`_ ${plain}`);
  return item?.name === "_"
    ? { quantity: item.quantity, unit: item.unit }
    : null;
}

/** La cantidad aparte, detrás del nombre: «Leche, 6 l», «Leche (2)», «Leche: 2». */
function parseSeparated(text: string): ParsedItem | null {
  const match =
    /^(.+?)(?:[,:]\s|\s[-–]\s|\s?\()((?:\d,\d|[^,:()])+)\)?$/.exec(text);
  const amount = match && parseAmount(match[2]);
  return amount ? { name: match[1], ...amount } : null;
}

/**
 * L8 — Extrae cantidad y unidad de un texto libre de forma determinista (sin
 * IA). Reconoce el número al inicio o al final, con unidad opcional pegada o
 * separada, y quita el «de» que los une: "2 leche", "300g arroz", "1 kg de
 * tomates", "aceite 1,5 l", "pan x2", "Leche, 6 l". Coma decimal soportada, y
 * números con letra delante: "medio kilo de carne", "una docena de huevos". Si no
 * hay un patrón claro (o el número es del nombre, como en "7 up"), devuelve todo
 * el texto como nombre sin cantidad.
 *
 * Lo que devuelve en `name` no es un rótulo: es con lo que se busca el producto
 * en el catálogo. Hasta dic-2026 «1 kg de tomates» daba el nombre «de tomates» y
 * «2 yogures griegos» no se partía, así que ninguno de los dos se enlazaba con el
 * producto que ya tenías. Lo fija `check:lista`.
 */
export function parseQuantityFromText(input: string): ParsedItem {
  const text = input.trim().replace(/\s+/g, " ").replace(THOUSANDS, "$1$2");
  const separated = parseSeparated(text);
  // «12 huevos camperos, 2 ud»: si las unidades van detrás, el número de delante es
  // del nombre. Con una medida no: «2 botes de tomate, 400 g» son dos botes.
  if (separated?.unit === "ud") return separated;
  return (
    parseLeading(withDigits(containerFirst(text))) ??
    separated ??
    parseTrailing(text) ?? { name: text, quantity: null, unit: null }
  );
}

/** ¿Dice cuánto y nada más? «6 ud», «x2», «2 botellas». */
export function isAmount(text: string): boolean {
  return (
    parseAmount(text) !== null ||
    parseQuantityFromText(`_ ${text}`).name.endsWith(" de _")
  );
}
