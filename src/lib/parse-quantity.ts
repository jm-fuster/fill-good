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
  ml: "ml",
  l: "l",
  lt: "l",
  litro: "l",
  litros: "l",
};

/** Principios de nombre que se comen el número de delante: «7 up», «3 en uno». */
const NUMBER_IN_NAME = /^(?:up|en)(?:\s|$)/i;

/**
 * Tope de una cantidad SIN unidad. Por encima, el número es parte del nombre
 * («1906 reserva especial», «500 servilletas»): nadie apunta cien de algo de uno
 * en uno. Con unidad no hay tope, que 500 g sí es una cantidad.
 */
const MAX_COUNT = 99;

/** El «de» que une cantidad y producto: «1 kg de tomates», «500 g d'arròs». */
const LINKING_DE = /^(?:de(?:\s+|$)|d['’]\s*)/i;

function toNumber(raw: string): number | null {
  const n = Number(raw.replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** La unidad que nombra una palabra (con o sin punto: «kg.»), si es alguna. */
function unitOf(word: string): UnitType | undefined {
  return UNIT_ALIASES[word.toLowerCase().replace(/\.$/, "")];
}

/** Junta las piezas, o null si lo que queda no se lee como cantidad + nombre. */
function buildItem(
  rawName: string,
  rawNumber: string,
  unit: UnitType | null,
): ParsedItem | null {
  const name = rawName.trim().replace(LINKING_DE, "");
  const quantity = toNumber(rawNumber);
  if (name.length === 0 || quantity === null) return null;
  if (NUMBER_IN_NAME.test(name)) return null;
  if (unit === null && quantity > MAX_COUNT) return null;
  return { name, quantity, unit };
}

/** Número al inicio: "2 yogures griegos", "300g arroz", "1 kg de tomates". */
function parseLeading(text: string): ParsedItem | null {
  const match = /^(\d+(?:[.,]\d+)?)(\s*)(\S+)(?:\s(.+))?$/.exec(text);
  if (!match) return null;
  const [, number, gap, word, rest = ""] = match;
  const unit = unitOf(word);
  if (unit) return buildItem(rest, number, unit);
  if (/^[x×]$/i.test(word)) return buildItem(rest, number, null);
  // Pegado al número y sin ser unidad («7up», «2x250g»), es parte del nombre.
  return gap ? buildItem(`${word} ${rest}`, number, null) : null;
}

/** Número al final: "aceite 1,5 l", "arroz 300 g", "leche 2", "pan x2". */
function parseTrailing(text: string): ParsedItem | null {
  const match =
    /^(.+?)\s(?:[x×]\s?)?(\d+(?:[.,]\d+)?)\s?([a-z]+\.?)?$/i.exec(text);
  if (!match) return null;
  const [, name, number, word] = match;
  if (!word) return buildItem(name, number, null);
  const unit = unitOf(word);
  // Letras que no son unidad: «papel 12 rollos», «vino 75cl».
  return unit ? buildItem(name, number, unit) : null;
}

/**
 * L8 — Extrae cantidad y unidad de un texto libre de forma determinista (sin
 * IA). Reconoce el número al inicio o al final, con unidad opcional pegada o
 * separada, y quita el «de» que los une: "2 leche", "300g arroz", "1 kg de
 * tomates", "aceite 1,5 l", "pan x2". Coma decimal soportada. Si no hay un
 * patrón claro (o el número es del nombre, como en "7 up"), devuelve todo el
 * texto como nombre sin cantidad.
 *
 * Lo que devuelve en `name` no es un rótulo: es con lo que se busca el producto
 * en el catálogo. Hasta dic-2026 «1 kg de tomates» daba el nombre «de tomates» y
 * «2 yogures griegos» no se partía, así que ninguno de los dos se enlazaba con el
 * producto que ya tenías. Lo fija `check:lista`.
 */
export function parseQuantityFromText(input: string): ParsedItem {
  const text = input.trim().replace(/\s+/g, " ");
  return (
    parseLeading(text) ??
    parseTrailing(text) ?? { name: text, quantity: null, unit: null }
  );
}
