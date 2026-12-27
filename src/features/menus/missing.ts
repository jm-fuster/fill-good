/**
 * Cálculo PURO (sin I/O) de los ingredientes que faltan para un menú.
 *
 * Es la mitad testeable de D3 y la ÚNICA cuenta de «lo que falta» de la app.
 * `classifyIngredients` reparte los ingredientes de una receta entre lo que hay
 * en casa, lo que ya está apuntado, lo que se da por hecho y lo que habría que
 * comprar; de ese reparto salen los faltantes que se apuntan en la lista
 * (`computeMissingIngredients`), lo que se le cuenta a la IA del menú
 * (`summarizeAvailability`) y qué platos se pueden hacer con la despensa
 * (`features/recipes/cookable.ts`). Quien necesite saber si algo falta parte de
 * aquí: dos cuentas acaban diciendo dos cosas del mismo plato.
 *
 * Matching en TRES niveles (de más fuerte a más débil), sin IA (restricción del
 * proyecto: cero gasto en IA):
 *   1. `recipe_ingredients.product_id`: el ingrediente ya está vinculado a un
 *      producto del catálogo (B1 lo enlaza por nombre al guardar la receta).
 *   2. Nombre normalizado exacto contra `products.normalized_name`.
 *   3. Fuzzy por similitud de trigramas (aproxima a `pg_trgm.similarity`) sobre
 *      el nombre normalizado, umbral orientativo 0,4, entre los que pueden ser lo
 *      mismo (`couldBe`). Así "tomate frito" (receta) casa con "Tomate frito
 *      Orlando" (catálogo) y no se duplica, y la mantequilla no casa con una
 *      galleta que la lleva.
 *
 * Y dos reglas encima: si el producto emparejado no está pero sí una variedad suya
 * (la receta pide «Leche» y en la nevera hay semidesnatada), vale la variedad; y lo
 * básico —sal, aceite— se da por hecho mientras la despensa no lleve su cuenta. Las
 * tres viven con su porqué en `ingredient-match.ts`.
 *
 * Decisión de diseño (D3): el matching vive en TS, sin migración ni RPC. El
 * catálogo por hogar es pequeño (se filtra en cliente en la lista, A2), así que
 * recorrerlo en memoria es barato y evita el round-trip de autorización de un
 * `db push`. Si algún día el trigram en TS se quedara corto, el siguiente paso
 * natural sería un RPC `match_product` con `pg_trgm` (la extensión ya está
 * habilitada) o, como último recurso y solo si el usuario lo pide, Gemini vía
 * `getModel` — NO implementado aquí a propósito.
 */
import { inUnit } from "@/features/inventory/restock";
import { isOnHand } from "@/features/inventory/status";
import { normalizeName } from "@/lib/normalize";
import {
  DEFAULT_FUZZY_THRESHOLD,
  MIN_FUZZY_LENGTH,
  trigramSearch,
} from "@/lib/similarity";
import type { UnitType } from "@/lib/supabase/types";
import { roundQuantity, type UnitContent } from "@/lib/units";
import { couldBe, isAssumedBasic, varietyOf } from "./ingredient-match";

export type MatchKind = "product_id" | "exact" | "fuzzy" | "variety";

/** Producto del catálogo, lo mínimo que el cálculo necesita. */
export type CatalogEntry = {
  id: string;
  name: string;
  normalizedName: string;
  defaultUnit: UnitType;
};

/** Ingrediente de una receta del menú. */
export type IngredientLine = {
  name: string;
  productId: string | null;
  unit: UnitType | null;
};

/** Lo que hay en la despensa, contado una sola vez para todas las recetas. */
export type PantryStock = {
  /** Ids de los productos con los que se puede contar (`isOnHand`). */
  stockProductIds: ReadonlySet<string>;
  /** Nombres normalizados de productos con stock (red de seguridad sin match). */
  stockNames: ReadonlySet<string>;
  /**
   * Ids de producto con fila en la despensa, tenga lo que tenga. Es lo que
   * distingue «aquí no se apunta el aceite» (se da por hecho) de «el aceite se
   * ha acabado» (falta).
   */
  trackedProductIds: ReadonlySet<string>;
  /**
   * Ids de los que siguen apuntados pero puede que ya no queden. No cuentan, y si un
   * plato los pide se dice por qué falta algo que el inventario enseña.
   */
  doubtfulProductIds?: ReadonlySet<string>;
};

/** Todo lo que hace falta para decir dónde está cada ingrediente. */
export type PantryContext = PantryStock & {
  /** Ids de producto ya presentes en la lista activa. */
  listProductIds: ReadonlySet<string>;
  /** Nombres normalizados ya presentes en la lista activa. */
  listNames: ReadonlySet<string>;
  /** Umbral fuzzy (por defecto {@link DEFAULT_FUZZY_THRESHOLD}). */
  fuzzyThreshold?: number;
};

export type MissingComputationInput = PantryContext & {
  ingredients: IngredientLine[];
  catalog: CatalogEntry[];
};

/** Un ingrediente faltante y el producto del catálogo al que ha casado (o no). */
export type MissingCandidate = {
  /** Clave estable para el checkbox y la deduplicación. */
  key: string;
  /** Nombre tal como aparece en la receta (para mostrar y para texto libre). */
  ingredientName: string;
  /** Unidad del ingrediente en la receta. */
  unit: UnitType | null;
  /** Producto del catálogo emparejado, o null si es texto libre sin match. */
  match: ResolvedMatch | null;
  /** Está en el inventario, pero puede que ya no quede. */
  doubtful: boolean;
};

export type ResolvedMatch = {
  productId: string;
  productName: string;
  defaultUnit: UnitType;
  kind: MatchKind;
};

/**
 * Catálogo preparado para resolver ingredientes. Se construye una vez por cálculo,
 * no una por ingrediente: hay pantallas que preguntan por todos los de todas las
 * recetas.
 */
export type CatalogIndex = {
  entries: readonly CatalogEntry[];
  byId: ReadonlyMap<string, CatalogEntry>;
  byNorm: ReadonlyMap<string, CatalogEntry>;
  /**
   * La entrada con el nombre más parecido de las que pueden ser lo mismo, o null si
   * ninguna llega al umbral. A igual parecido, la primera del catálogo. Cada
   * respuesta se guarda, por lo mismo que las variedades de abajo.
   */
  closest: (norm: string, threshold: number) => CatalogEntry | null;
  /**
   * Las variedades ya buscadas, por ingrediente. Se preguntan al catálogo entero y
   * los mismos nombres se repiten receta tras receta: la cebolla sale en media
   * docena de platos.
   */
  varieties: Map<string, readonly CatalogEntry[]>;
};

export function buildCatalogIndex(
  catalog: readonly CatalogEntry[],
): CatalogIndex {
  const byId = new Map<string, CatalogEntry>();
  const byNorm = new Map<string, CatalogEntry>();
  for (const c of catalog) {
    byId.set(c.id, c);
    // Primer nombre normalizado que llega gana: dos productos con el mismo
    // nombre son una fusión pendiente, no un empate que haya que resolver aquí.
    if (!byNorm.has(c.normalizedName)) byNorm.set(c.normalizedName, c);
  }
  const search = trigramSearch(catalog.map((c) => c.normalizedName));
  const answers = new Map<string, CatalogEntry | null>();
  return {
    entries: catalog,
    byId,
    byNorm,
    closest: (norm, threshold) => {
      const question = `${threshold} ${norm}`;
      let entry = answers.get(question);
      if (entry === undefined) {
        const position = search(norm, threshold, (p) =>
          couldBe(norm, catalog[p].normalizedName),
        );
        entry = position === null ? null : catalog[position];
        answers.set(question, entry);
      }
      return entry;
    },
    varieties: new Map(),
  };
}

/**
 * Empareja UN ingrediente con el catálogo por los tres niveles descritos arriba.
 *
 * Vive aquí y no en cada llamante a propósito: el generador de menús usa esta
 * misma resolución para contarle a la IA qué falta de cada receta, y si las dos
 * no coincidieran, el menú diría "tienes todo" y «añadir a la lista lo que
 * falte» acto seguido apuntaría tres cosas.
 */
export function resolveIngredient(
  norm: string,
  productId: string | null,
  index: CatalogIndex,
  threshold: number = DEFAULT_FUZZY_THRESHOLD,
): ResolvedMatch | null {
  const asMatch = (c: CatalogEntry, kind: MatchKind): ResolvedMatch => ({
    productId: c.id,
    productName: c.name,
    defaultUnit: c.defaultUnit,
    kind,
  });

  // Nivel 1: product_id explícito del ingrediente.
  if (productId) {
    const c = index.byId.get(productId);
    if (c) return asMatch(c, "product_id");
  }

  // Nivel 2: nombre normalizado exacto.
  const exact = index.byNorm.get(norm);
  if (exact) return asMatch(exact, "exact");

  // Nivel 3: fuzzy por trigramas (el mejor de los que pueden ser lo mismo).
  const closest =
    norm.length >= MIN_FUZZY_LENGTH ? index.closest(norm, threshold) : null;
  return closest && asMatch(closest, "fuzzy");
}

/** Los productos del catálogo que son una variedad del ingrediente. */
export function varietiesOf(
  norm: string,
  index: CatalogIndex,
): readonly CatalogEntry[] {
  let varieties = index.varieties.get(norm);
  if (varieties === undefined) {
    const isVariety = varietyOf(norm);
    varieties = index.entries.filter((c) => isVariety(c.normalizedName));
    index.varieties.set(norm, varieties);
  }
  return varieties;
}

/**
 * Igual que `resolveIngredient`, pero mirando qué hay: si el producto emparejado
 * no está entre los `available` y sí lo está una variedad suya, devuelve la
 * variedad. Sin ninguna, el emparejado de siempre, que es el que se apunta en la
 * lista si hay que comprarlo.
 *
 * `available` son los ids entre los que buscar: los que tienen existencias, los
 * de la lista, los que tienen fila en la despensa. También la usa el descuento al
 * cocinar (`cooked.ts`): si aquí la semidesnatada vale por la leche, es de la
 * semidesnatada de donde hay que restar.
 */
export function resolveAvailable(
  norm: string,
  productId: string | null,
  index: CatalogIndex,
  available: ReadonlySet<string>,
  threshold: number = DEFAULT_FUZZY_THRESHOLD,
): ResolvedMatch | null {
  const match = resolveIngredient(norm, productId, index, threshold);
  if (match && available.has(match.productId)) return match;

  // Con varias en casa, la primera del catálogo: llega ordenado por lo más
  // comprado, así que es la que el hogar gasta. Unos «Dientes de ajo» vinculados a
  // «Ajos» salen también del «Ajo morado», que por su nombre no se encontraría.
  const names =
    match?.kind === "product_id" ? [norm, normalizeName(match.productName)] : [norm];
  const variety = names
    .flatMap((name) => varietiesOf(name, index))
    .find((c) => available.has(c.id));
  return variety
    ? {
        productId: variety.id,
        productName: variety.name,
        defaultUnit: variety.defaultUnit,
        kind: "variety",
      }
    : match;
}

/** Una fila de la despensa, lo mínimo para saber si queda. */
export type PantryRow = {
  productId: string;
  productName: string;
  quantity: number;
  /** Cuánto lleva sin tocarse, si con eso ya no puede quedar; si no, null. */
  unseenFor: string | null;
};

/**
 * Las existencias de la despensa como las espera la cuenta. Un producto puede estar en
 * la nevera y en el congelador, y basta con que quede en un sitio. Una fila a cero es
 * algo agotado, y una que nadie toca desde hace demasiado, algo con lo que no se
 * cuenta: ninguna de las dos es tenerlo, pero la despensa lleva su cuenta.
 */
export function pantryStock(rows: readonly PantryRow[]): PantryStock {
  const onHand = rows.filter(isOnHand);
  const idsOf = (some: readonly PantryRow[]) =>
    new Set(some.map((row) => row.productId));
  return {
    stockProductIds: idsOf(onHand),
    stockNames: new Set(onHand.map((row) => normalizeName(row.productName))),
    trackedProductIds: idsOf(rows),
    doubtfulProductIds: idsOf(rows.filter((row) => row.unseenFor !== null)),
  };
}

/** Dónde está un ingrediente. */
export type IngredientStatus =
  /** En casa. */
  | "stock"
  /** No está en casa, pero ya está apuntado en la lista. */
  | "list"
  /** De los básicos que se dan por hechos: la despensa no lleva su cuenta. */
  | "assumed"
  /** Habría que comprarlo. */
  | "missing";

export type ClassifiedIngredient<T> = {
  /** Clave estable: el producto emparejado o, sin él, el nombre. */
  key: string;
  ingredient: T;
  /** Los demás que casan con el mismo producto, para sumar lo que piden. */
  repeats: T[];
  status: IngredientStatus;
  match: ResolvedMatch | null;
  /** No está, aunque el inventario lo enseñe: puede que ya no quede. */
  doubtful: boolean;
};

const NONE: ReadonlySet<string> = new Set();

/**
 * Reparte los ingredientes entre los cuatro montones, sin repetir (dos que casan
 * con el mismo producto cuentan una vez) y en el orden de la receta.
 *
 * La precedencia es casa, lista, básicos y falta: tener algo en casa Y apuntado
 * cuenta como tenerlo, y una sal apuntada en la lista está apuntada, no supuesta.
 */
export function classifyIngredients<
  T extends { name: string; productId: string | null },
>(
  ingredients: readonly T[],
  index: CatalogIndex,
  pantry: PantryContext,
): ClassifiedIngredient<T>[] {
  const threshold = pantry.fuzzyThreshold ?? DEFAULT_FUZZY_THRESHOLD;
  const result = new Map<string, ClassifiedIngredient<T>>();

  for (const ingredient of ingredients) {
    const norm = normalizeName(ingredient.name);
    if (!norm) continue;

    const among = (available: ReadonlySet<string>) => {
      const found = resolveAvailable(
        norm,
        ingredient.productId,
        index,
        available,
        threshold,
      );
      return { found, there: found !== null && available.has(found.productId) };
    };

    let status: IngredientStatus;
    let doubtful = false;
    const inStock = among(pantry.stockProductIds);
    let match = inStock.found;
    if (inStock.there || pantry.stockNames.has(norm)) {
      status = "stock";
    } else {
      doubtful = among(pantry.doubtfulProductIds ?? NONE).there;
      const onList = among(pantry.listProductIds);
      match = onList.found;
      if (onList.there || pantry.listNames.has(norm)) {
        status = "list";
      } else if (
        isAssumedBasic(norm) &&
        !among(pantry.trackedProductIds).there
      ) {
        status = "assumed";
      } else {
        status = "missing";
      }
    }

    const key = match ? `p:${match.productId}` : `n:${norm}`;
    const same = result.get(key);
    if (same) same.repeats.push(ingredient);
    else {
      result.set(key, { key, ingredient, repeats: [], status, match, doubtful });
    }
  }

  return [...result.values()];
}

/** Lo mismo en dos partes de la receta: la harina de la masa y la de la crema. */
export function together<
  T extends { name: string; quantity: number | null; unit: UnitType | null },
>(first: T, second: T, content: UnitContent = null): T {
  if (second.quantity === null) return first;
  if (first.quantity === null) return { ...second, name: first.name };
  if (first.unit === null && second.unit === null) {
    // Dos dientes de ajo y una cabeza no son tres de nada.
    const isSame = normalizeName(first.name) === normalizeName(second.name);
    return isSame ? { ...first, quantity: first.quantity + second.quantity } : first;
  }
  if (second.unit === null) return first;
  if (first.unit === null) return { ...second, name: first.name };
  const more = inUnit(
    { quantity: second.quantity, unit: second.unit },
    first.unit,
    content,
  );
  if (more === null) return first;
  return { ...first, quantity: roundQuantity(first.quantity + more.quantity) };
}

export function computeMissingIngredients(
  input: MissingComputationInput,
): MissingCandidate[] {
  return classifyIngredients(
    input.ingredients,
    buildCatalogIndex(input.catalog),
    input,
  )
    .filter((c) => c.status === "missing")
    .map((c) => ({
      key: c.key,
      ingredientName: c.ingredient.name,
      unit: c.ingredient.unit,
      match: c.match,
      doubtful: c.doubtful,
    }));
}
