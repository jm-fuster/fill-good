const listFormat = new Intl.ListFormat("es");

/**
 * «Leche, Huevos, Pan y 4 más»: los nombres que caben y cuántos quedan. Si solo
 * sobra uno se dice también, que «y 1 más» ocupa lo mismo y no dice nada.
 */
export function nameList(names: readonly string[], max = 3): string {
  const shown =
    names.length <= max + 1
      ? names
      : [...names.slice(0, max), `${names.length - max} más`];
  return listFormat.format(shown);
}
