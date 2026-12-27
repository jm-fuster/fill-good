/**
 * Cálculo PURO (sin I/O) de qué ingredientes de una receta se pueden descontar
 * del inventario al marcarla como cocinada (M2).
 *
 * Es la operación inversa a `computeMissingIngredients` (`missing.ts`): allí se
 * buscaba lo que FALTA (sin stock); aquí lo que SÍ está para restarlo. Empareja
 * con la misma función (`resolveAvailable`), sin IA: si «Qué puedes cocinar» dio
 * por buena la leche semidesnatada para una receta que pide «Leche», se resta de
 * la semidesnatada y no se contesta que no queda leche.
 *
 * ## Unidades
 *
 * Se resta de la unidad que YA tiene la fila de inventario. Entre unidades y peso
 * hace de puente lo que contiene cada una: lo que diga la ficha del producto y, si no
 * dice nada, lo que suele pesar o traer algo así (`inventory/typical-content.ts`), que
 * se enseña con «≈». Es la misma cuenta que al reponer (`inventory/restock.ts`).
 *
 * Hasta dic-2026 solo valía lo escrito en la ficha, y no lo escribe nadie: uno de cada
 * tres ingredientes que había en casa se quedaba sin descontar, con «Lo tienes en kg».
 * Una aproximación que se ve y se puede cambiar antes de guardar deja la despensa mucho
 * más cerca de la verdad que no tocarla.
 *
 * La cantidad se edita y se muestra en la unidad de la RECETA (que es como piensa
 * quien cocina: «he echado 160 g»); la conversión a la unidad de la despensa la
 * hace el servidor al escribir, con estas mismas reglas.
 */
import { normalizeName } from "@/lib/normalize";
import { roundQuantity, unitFamily, UNIT_LABELS } from "@/lib/units";
import { inUnit } from "@/features/inventory/restock";
import type { KitchenContent } from "@/features/inventory/typical-content";
import type { UnitType } from "@/lib/supabase/types";
import {
  buildCatalogIndex,
  resolveAvailable,
  together,
  type CatalogEntry,
  type MatchKind,
} from "./missing";

export type CookedIngredientLine = {
  name: string;
  productId: string | null;
  unit: UnitType | null;
  quantity: number | null;
};

/**
 * Por qué NO se puede descontar un ingrediente. Va aparte del texto porque el
 * resumen ("¿por qué no has descontado nada?") tiene que contar motivos, y
 * hacerlo comparando frases se rompe en cuanto alguien retoca una palabra.
 */
export type CookedReasonKind =
  | "no_match"
  | "no_stock"
  | "no_quantity"
  | "unit_mismatch";

/** De qué fila de inventario se resta, cuando no es la unidad de la receta. */
export type CookedConversion = {
  /** Unidad de las filas de inventario de las que se restará. */
  stockUnit: UnitType;
  /** Existencias en esa unidad (lo que se ve en el inventario). */
  stockQty: number;
  /**
   * El puente usó un contenido ESTIMADO (el peso medio de algo fresco), no el
   * dato exacto de un envase. La UI lo dice con «≈»: una estimación no se
   * presenta como un hecho.
   */
  approx: boolean;
  /** Cómo se llaman las que cuenta la receta si no son las de casa: «dientes». */
  pieces?: string;
};

export type CookedDeduction = {
  /** Clave estable para React y para deduplicar. */
  key: string;
  ingredientName: string;
  /** Producto del catálogo emparejado (null si no hay match). */
  productId: string | null;
  productName: string | null;
  matchKind: MatchKind | null;
  /** Unidad del ingrediente en la receta: la que se edita y se muestra. */
  unit: UnitType | null;
  /** Cantidad propuesta a descontar, en `unit`, acotada al stock. */
  suggestedQty: number;
  /** Stock total del producto, convertido a `unit`. */
  availableQty: number;
  /** null = la despensa ya está en la unidad de la receta, sin conversión. */
  conversion: CookedConversion | null;
  /** true = se puede descontar; false = solo informativo. */
  deductible: boolean;
  /** Motivo cuando NO es descontable (para mostrar en la fila). */
  reason: string | null;
  /** El mismo motivo, en clave, para poder contarlos. */
  reasonKind: CookedReasonKind | null;
};

export type CookedComputationInput = {
  ingredients: CookedIngredientLine[];
  catalog: CatalogEntry[];
  /** Stock (cantidad > 0) por producto y unidad. */
  stockByProductUnit: Map<string, Map<UnitType, number>>;
  /** Lo que contiene cada unidad de un producto (`kitchenContent`). */
  contentByProduct: Map<string, KitchenContent | null>;
  fuzzyThreshold?: number;
};

/** De dónde y cuánto se puede sacar un ingrediente. */
export type StockTarget = CookedConversion & {
  /** Existencias de esa unidad expresadas en la unidad de la receta. */
  availableQty: number;
  /** Cuánto es, en la unidad de la fila, cada unidad de la receta. */
  perUnit: number;
  /** De eso se gastan piezas enteras. */
  whole: boolean;
};

/** Cuánto es una unidad de la receta en la de la despensa, o null si no se sabe. */
function stockPerUnit(
  ingredientUnit: UnitType,
  stockUnit: UnitType,
  content: KitchenContent | null,
): Pick<StockTarget, "perUnit" | "approx" | "pieces" | "whole"> | null {
  if (ingredientUnit === "ud" && content?.pieces) {
    const { count, name } = content.pieces;
    const one = inUnit({ quantity: 1 / count, unit: "ud" }, stockUnit, content);
    if (one) {
      return { perUnit: one.quantity, approx: true, pieces: name, whole: false };
    }
  }
  const one = inUnit({ quantity: 1, unit: ingredientUnit }, stockUnit, content);
  if (one === null) return null;
  const isWeighed = unitFamily(ingredientUnit) !== "count";
  return {
    perUnit: one.quantity,
    approx: one.approx,
    whole: isWeighed && stockUnit === "ud" && (content?.whole ?? false),
  };
}

/**
 * Elige de qué unidad del inventario se resta un ingrediente y cuánto hay
 * disponible visto desde la receta.
 *
 * Prefiere lo EXACTO (misma familia física) antes que el puente por lo que contiene
 * cada unidad, y a igualdad la unidad que más cubre — así una receta de 160 g tira
 * de los 5 kg antes que de un bote de 400 g y no se queda corta sin necesidad.
 * `null` cuando no hay ninguna unidad de la que sacarlo.
 *
 * Lo usan las DOS caras de la operación: la propuesta que se muestra y la
 * escritura que descuenta. Compartirlo no es un lujo: si la escritura resolviera
 * la unidad por su cuenta, restaría de una fila distinta de la que se prometió.
 */
export function resolveStockTarget(
  ingredientUnit: UnitType,
  stockByUnit: ReadonlyMap<UnitType, number> | undefined,
  content: KitchenContent | null,
): StockTarget | null {
  if (!stockByUnit) return null;
  const wanted = unitFamily(ingredientUnit);
  let best: StockTarget | null = null;

  for (const [stockUnit, stockQty] of stockByUnit) {
    if (stockQty <= 0) continue;
    const factor = stockPerUnit(ingredientUnit, stockUnit, content);
    if (!factor || !(factor.perUnit > 0)) continue;
    const exact = unitFamily(stockUnit) === wanted;
    const candidate: StockTarget = {
      stockUnit,
      stockQty,
      availableQty: roundQuantity(stockQty / factor.perUnit),
      ...factor,
    };
    if (best === null) {
      best = candidate;
      continue;
    }
    const bestExact = unitFamily(best.stockUnit) === wanted;
    if (exact !== bestExact) {
      if (exact) best = candidate;
      continue;
    }
    if (candidate.availableQty > best.availableQty) best = candidate;
  }

  return best;
}

/**
 * Cuánto se resta de la despensa, en su unidad, al gastar `quantity` de la receta. De lo
 * que se gasta por piezas, enteras y una por lo menos: 100 g de cebolla son una.
 */
export function amountToTake(quantity: number, target: StockTarget): number {
  const amount = quantity * target.perUnit;
  return target.whole ? Math.max(1, Math.round(amount)) : amount;
}

export function computeCookedDeductions(
  input: CookedComputationInput,
): CookedDeduction[] {
  const index = buildCatalogIndex(input.catalog);
  /** Existencias de un producto sumando todas sus unidades. */
  const totalOf = (productId: string) =>
    [...(input.stockByProductUnit.get(productId)?.values() ?? [])].reduce(
      (a, b) => a + b,
      0,
    );
  const inStock = new Set(
    [...input.stockByProductUnit.keys()].filter((id) => totalOf(id) > 0),
  );

  // Una fila por producto emparejado o, si es texto libre, por nombre.
  const lines = new Map<
    string,
    { ing: CookedIngredientLine; match: ReturnType<typeof resolveAvailable> }
  >();
  for (const ing of input.ingredients) {
    const norm = normalizeName(ing.name);
    if (!norm) continue;

    const match = resolveAvailable(
      norm,
      ing.productId,
      index,
      inStock,
      input.fuzzyThreshold,
    );
    const key = match ? `p:${match.productId}` : `n:${norm}`;
    const same = lines.get(key);
    const content = (match && input.contentByProduct.get(match.productId)) ?? null;
    // Con dientes y cabezas de por medio, una unidad no pesa lo que dice el contenido.
    const bridge = content?.pieces ? null : content;
    lines.set(key, { ing: same ? together(same.ing, ing, bridge) : ing, match });
  }

  const result: CookedDeduction[] = [];
  for (const [key, { ing, match }] of lines) {
    const base = {
      key,
      ingredientName: ing.name,
      unit: ing.unit,
      productId: match?.productId ?? null,
      productName: match?.productName ?? null,
      matchKind: match?.kind ?? null,
    };
    /** Atajo para las cuatro salidas informativas. */
    const informative = (
      reason: string,
      reasonKind: CookedReasonKind,
    ): CookedDeduction => ({
      ...base,
      suggestedQty: 0,
      availableQty: 0,
      conversion: null,
      deductible: false,
      reason,
      reasonKind,
    });

    // Sin match en el catálogo → informativo.
    if (!match) {
      result.push(informative("No está en tu catálogo", "no_match"));
      continue;
    }

    const unitsInStock = input.stockByProductUnit.get(match.productId);

    // Sin stock → informativo.
    if (!unitsInStock || !inStock.has(match.productId)) {
      result.push(informative("No te queda en el inventario", "no_stock"));
      continue;
    }

    // Sin unidad o sin cantidad en la receta → no se adivina.
    if (ing.unit == null || ing.quantity == null) {
      const reason =
        ing.quantity == null
          ? "La receta no indica cantidad"
          : "En la receta no tiene unidad";
      result.push(informative(reason, "no_quantity"));
      continue;
    }

    const target = resolveStockTarget(
      ing.unit,
      unitsInStock,
      input.contentByProduct.get(match.productId) ?? null,
    );

    // Ninguna unidad convertible: se tiene en otra magnitud y ni la ficha ni el
    // nombre dicen cuánto contiene cada una.
    if (!target) {
      const otherUnit = [...unitsInStock.keys()][0];
      result.push(
        informative(
          `Lo tienes en ${UNIT_LABELS[otherUnit]}`,
          "unit_mismatch",
        ),
      );
      continue;
    }

    // Descontable: la cantidad de la receta, acotada a lo que de verdad hay.
    result.push({
      ...base,
      suggestedQty: roundQuantity(Math.min(ing.quantity, target.availableQty)),
      availableQty: target.availableQty,
      // Misma unidad = sin conversión que explicar.
      conversion:
        target.stockUnit === ing.unit && !target.pieces
          ? null
          : {
              stockUnit: target.stockUnit,
              stockQty: target.stockQty,
              approx: target.approx,
              pieces: target.pieces,
            },
      deductible: true,
      reason: null,
      reasonKind: null,
    });
  }

  return result;
}

/**
 * Por qué no se ha descontado NADA, en una frase, o null si sí había algo que
 * descontar (entonces no hay nada que explicar).
 *
 * Existe porque el silencio se leía como un fallo: la app calculaba el motivo de
 * cada ingrediente que no podía tocar y luego los tiraba, así que marcar un plato
 * como cocinado y no ver ningún cambio en la despensa era indistinguible de que
 * la app no hubiera intentado nada.
 *
 * Manda el motivo más repetido; a igualdad, el más accionable primero (el que el
 * usuario puede arreglar hoy en la ficha del producto).
 */
export function noDeductionsReason(items: CookedDeduction[]): string | null {
  if (items.length === 0) return null;
  if (items.some((it) => it.deductible)) return null;

  const counts = new Map<CookedReasonKind, number>();
  for (const it of items) {
    if (!it.reasonKind) continue;
    counts.set(it.reasonKind, (counts.get(it.reasonKind) ?? 0) + 1);
  }
  if (counts.size === 0) return null;

  const priority: CookedReasonKind[] = [
    "unit_mismatch",
    "no_stock",
    "no_match",
    "no_quantity",
  ];
  let dominant = priority[0];
  let bestCount = -1;
  for (const kind of priority) {
    const n = counts.get(kind) ?? 0;
    if (n > bestCount) {
      dominant = kind;
      bestCount = n;
    }
  }

  switch (dominant) {
    case "unit_mismatch":
      return "No he descontado nada: lo tienes en otra unidad. Di cuánto contiene cada envase en la ficha del producto y podré convertirlo.";
    case "no_stock":
      return "No he descontado nada: ya no te quedaba nada de sus ingredientes.";
    case "no_match":
      return "No he descontado nada: sus ingredientes no están en tu inventario.";
    case "no_quantity":
      return "No he descontado nada: la receta no dice qué cantidades lleva.";
  }
}
