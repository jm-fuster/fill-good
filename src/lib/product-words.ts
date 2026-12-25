/**
 * Comparar nombres de producto palabra a palabra (puro, sobre nombres que ya han pasado
 * por `normalizeName`). Es lo que los trigramas de `similarity.ts` no ven: que «Plátano»
 * y «Plátanos» son lo mismo, y que una galleta con mantequilla no es mantequilla. Lo usan
 * el emparejado de los tickets (`matching.ts`) y «lo que falta» de los menús
 * (`menus/ingredient-match.ts`).
 */
import { numberVariants } from "./normalize";
import { trigramSimilarity } from "./similarity";

/** Las palabras de un nombre sin el «de», que los tickets se comen. */
export function productWords(name: string): string[] {
  return name
    .split(" ")
    .filter((w) => w.length > 0 && w !== "de" && w !== "del");
}

/** ¿Es la misma palabra, en singular o en plural? */
export function sameWord(a: string, b: string): boolean {
  return (
    a === b || numberVariants(a).includes(b) || numberVariants(b).includes(a)
  );
}

/** ¿Es el mismo nombre, en singular o en plural? «Tomate cherry» y «Tomates cherry». */
export function sameName(a: string, b: string): boolean {
  // El número solo cambia el final: con otra inicial no hay nada más que mirar, y aquí
  // se queda casi todo el catálogo.
  if (a[0] !== b[0]) return false;
  const left = productWords(a);
  const right = productWords(b);
  return (
    left.length > 0 &&
    left.length === right.length &&
    left.every((word, i) => sameWord(word, right[i]))
  );
}

/** Parecido a partir del cual dos primeras palabras son la misma mal escrita. */
const TYPO_THRESHOLD = 0.5;

/** La palabra que dice qué es. Hay cajas que imprimen antes la cantidad («2 LECHE»). */
function headOf(name: string): string {
  const words = name.split(" ");
  return words.find((word) => /\p{L}/u.test(word)) ?? words[0];
}

/**
 * ¿Empiezan por lo mismo? En español lo que es va delante y el apellido detrás: «Helado
 * de chocolate» lleva «chocolate» y no lo es. Vale en singular, en plural o mal escrito
 * («Berengena»). Dos palabras parecidas no son una errata, y a los trigramas se les
 * escapan: «Cereza» y «Cerveza», «Melón» y «Melocotón», «Pechuga» y «Lechuga».
 */
export function sameStart(a: string, b: string): boolean {
  const first = headOf(a);
  const second = headOf(b);
  if (first === "" || first[0] !== second[0]) return false;
  return (
    sameWord(first, second) || trigramSimilarity(first, second) >= TYPO_THRESHOLD
  );
}
