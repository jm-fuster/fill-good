/**
 * Leer por dónde empieza el nombre de un producto (puro, sin I/O). En español lo que es
 * va delante: «Croquetas de pollo» no es pollo. Lo comparten las dos tablas que hablan
 * de comida por el nombre: cuánto aguanta (`shelf-life.ts`) y cuánto suele traer
 * (`typical-content.ts`).
 */
import { normalizeName } from "@/lib/normalize";

/** Lo que va delante de un nombre sin decir qué es: «Bandeja de», «Pierna de». */
const BEFORE =
  /^(\d.*|kg|kilo|gr?|ml|uds?|unidad|bandeja|bolsa|malla|manojo|paquete|pack|caja|docena|pieza|racimo|tarrina|hoja|rodaja|taco|tira|dado|trozo|porcion|medi[oa]|cabeza|pierna|paletilla|aguja|magro|falda|contra|tapa|babilla|mini|baby|primero|fresc[oa]|ecologic[oa]|mezcla)(e?s)?$/;

const LINKING = /^(de|del|la|las|el|los|en|y|con|para|al|a)$/;

/** Está conservado, cocinado o no es comida. */
const PRESERVED =
  /^(ultracongelad|congelad|cong$|lata|bote$|tarro|conserva|almibar|escab|vinagre|aceite|encurtid|frit|rallad|triturad|concentrad|polvo|deshidratad|liofilizad|sec[oa]s?$|ahumad|marinad|curad|embuchad|sajonia|confitad|caramelizad|empanad|rebozad|rellen|precocinad|cocid|asad|brasead|ajillo|salsa|barbacoa|crujient|exprimid|loncha|tostad|chips|snack|vegetal|vegan|tofu|helad|untar|salad[oa]|salazon)/;

/** Las palabras de un nombre, sin las que solo enlazan. */
export function nameWords(productName: string): string[] {
  return normalizeName(productName)
    // Media docena de huevos no es algo cortado por la mitad.
    .replace(/\bmedi[oa] (docena|kilo)\b/, "$1")
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 0 && !LINKING.test(w));
}

/** Dónde empieza lo que es, o -1 si el nombre no lo dice. */
export function headAt(words: readonly string[]): number {
  return words.findIndex((w) => !BEFORE.test(w));
}

export function isPreserved(words: readonly string[]): boolean {
  return words.some((w) => PRESERVED.test(w));
}
