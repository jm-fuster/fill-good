/**
 * Similitud de cadenas por trigramas (aproxima a `pg_trgm.similarity`), en TS.
 *
 * Se usa para el matching difuso sin IA del proyecto (restricción: cero gasto en
 * IA): faltantes del menú (D3), guardarraíl antiduplicados al crear producto
 * desde un ticket (E2) y candidatos del escaneo (E6). El catálogo por hogar es
 * pequeño, así que recorrerlo en memoria es barato y evita un RPC/migración.
 */

/** Umbral de similitud de trigramas para considerar un match fuzzy válido. */
export const DEFAULT_FUZZY_THRESHOLD = 0.4;

/** Longitud mínima del nombre normalizado para intentar match fuzzy. */
export const MIN_FUZZY_LENGTH = 3;

/** Trigramas de una cadena, con un espacio de relleno a cada lado (como pg_trgm). */
function trigrams(value: string): Set<string> {
  const padded = ` ${value} `;
  const out = new Set<string>();
  for (let i = 0; i < padded.length - 2; i++) {
    out.add(padded.slice(i, i + 3));
  }
  return out;
}

/**
 * Similitud de trigramas entre dos cadenas normalizadas: índice de Jaccard sobre
 * sus conjuntos de trigramas (0 = nada en común, 1 = idénticas). Aproxima a
 * `pg_trgm.similarity` lo suficiente para el catálogo de un hogar.
 */
export function trigramSimilarity(a: string, b: string): number {
  if (a === b) return a.length > 0 ? 1 : 0;
  const ta = trigrams(a);
  const tb = trigrams(b);
  if (ta.size === 0 || tb.size === 0) return 0;
  let shared = 0;
  for (const t of ta) if (tb.has(t)) shared += 1;
  const union = ta.size + tb.size - shared;
  return union === 0 ? 0 : shared / union;
}

/**
 * Prepara una lista de nombres para buscar en ella el más parecido muchas veces.
 * Contesta lo mismo que recorrerla con `trigramSimilarity` y quedarse con el
 * primero de los mejores, pero solo mira los que comparten algún trigrama. La
 * diferencia importa donde se pregunta por todos los ingredientes de todas las
 * recetas en cada carga («Qué puedes cocinar»): en una casa de 400 productos y
 * 100 recetas, recorrerla costaba medio segundo.
 *
 * Da la posición en la lista, o null si ninguno llega al umbral, que tiene que
 * ser mayor que cero. Con `accepts`, el mejor de los que acepte: se pregunta solo
 * por los que iban a ganar, así que puede ser cara.
 */
export function trigramSearch(
  names: readonly string[],
): (
  name: string,
  threshold: number,
  accepts?: (position: number) => boolean,
) => number | null {
  const sizes: number[] = [];
  const holders = new Map<string, number[]>();
  names.forEach((name, position) => {
    const own = trigrams(name);
    sizes.push(own.size);
    for (const t of own) {
      const positions = holders.get(t);
      if (positions) positions.push(position);
      else holders.set(t, [position]);
    }
  });

  return (name, threshold, accepts) => {
    const wanted = trigrams(name);
    const shared = new Map<number, number>();
    for (const t of wanted) {
      for (const position of holders.get(t) ?? []) {
        shared.set(position, (shared.get(position) ?? 0) + 1);
      }
    }

    let best: { position: number; score: number } | null = null;
    for (const [position, common] of shared) {
      const score = common / (wanted.size + sizes[position] - common);
      if (score < threshold) continue;
      if (
        best === null ||
        score > best.score ||
        (score === best.score && position < best.position)
      ) {
        if (accepts && !accepts(position)) continue;
        best = { position, score };
      }
    }
    return best?.position ?? null;
  };
}
