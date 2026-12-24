/**
 * Normaliza el nombre de un producto para comparaciones e unicidad
 * insensibles a mayúsculas y acentos. Debe coincidir con lo que espera la
 * restricción unique(household_id, normalized_name) de la BBDD.
 */
export function normalizeName(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/\s+/g, " ");
}

/**
 * Variantes de número de un nombre ya normalizado, empezando por él mismo. Uno
 * dice «yogures» o escribe «tomate», pero el catálogo guarda el nombre con el que
 * se dio de alta («Yogur natural», «Tomates»), así que hay que probar singular y
 * plural. Reglas mínimas del castellano, sin stemmer: quitar «es»/«s» y
 * añadirlos. La comparten la voz (`alexa/resolve.ts`) y el campo de la lista.
 */
export function numberVariants(normalized: string): string[] {
  const variants = new Set<string>([normalized]);
  if (normalized.endsWith("es")) variants.add(normalized.slice(0, -2));
  if (normalized.endsWith("s")) variants.add(normalized.slice(0, -1));
  if (!normalized.endsWith("s")) {
    variants.add(`${normalized}s`);
    // El plural en «es» es el de las palabras que acaban en consonante
    // («limón» → «limones»); en vocal basta la «s», y añadirlo daría engendros
    // como «lechees» que solo ensucian la comparación.
    if (!/[aeiou]$/.test(normalized)) variants.add(`${normalized}es`);
  }
  return [...variants].filter((v) => v.length > 0);
}
