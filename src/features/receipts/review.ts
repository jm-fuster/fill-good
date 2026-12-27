/**
 * La revisión de un ticket sin lo que se pinta: qué líneas traen una pregunta, qué se
 * dice de cada una y qué se guarda si nadie la toca. Lo fija `npm run check:ticket`.
 *
 * **Que un producto sea nuevo no es una decisión pendiente.** La pantalla ponía bajo
 * «Necesitan decisión» todo lo que no reconocía, y en el primer ticket de una casa eso
 * es el ticket entero. Medido el 24-dic-2026 con los diez tickets confirmados: 139 de
 * 192 líneas la pedían y solo 14 tenían algo que decidir, porque se parecían a un
 * producto que ya estaba. Esas se perdían entre las demás, y así hay una casa con
 * «Nectarina» y «Nectarina 750g», cada una con medio historial de precios.
 *
 * Ahora solo se pregunta por las que se parecen, van delante y no contestar también
 * vale: se guardan como nuevas. Un parecido nunca junta dos productos por su cuenta.
 */
import { entering } from "@/features/inventory/restock";
import type { KitchenContent } from "@/features/inventory/typical-content";
import { findRenameCandidate, type AliasSighting } from "@/lib/alias-rename";
import { normalizeName } from "@/lib/normalize";
import { sameStart } from "@/lib/product-words";
import { MIN_FUZZY_LENGTH, trigramSimilarity } from "@/lib/similarity";
import type { UnitType } from "@/lib/supabase/types";
import {
  APPROX,
  effectivePackSize,
  formatPurchaseQuantity,
  formatQuantity,
  roundQuantity,
} from "@/lib/units";
import type { ReceiptItem } from "./queries";
import type { ConfirmItemDecision } from "./schemas";

/** Lo que hace falta saber de un producto para compararlo con una línea. */
export type ReviewProduct = {
  id: string;
  name: string;
  normalizedName: string;
};

/** Una línea del ticket con lo que se ha corregido hasta ahora. */
export type ReviewLine = {
  itemId: string;
  /** El nombre que se ha leído. Con él se guarda, si es un producto nuevo. */
  description: string;
  /** Como está en el campo, que puede quedarse a medio escribir. */
  quantity: string;
  unit: UnitType;
  totalPrice: number | null;
  rawText: string | null;
  include: boolean;
  /** Producto al que va; `null` = se guarda como nuevo. */
  productId: string | null;
  /** El que traía del escaneo: si lo traía, no hay nada que preguntar. */
  scannedProductId: string | null;
  /** Unidad elegida a mano para el inventario; `null` = la que toque (`stockUnitOf`). */
  stockUnitOverride: UnitType | null;
  /** Elegido a mano si suma existencias; `null` = según el producto (`isPriceOnly`). */
  priceOnlyOverride: boolean | null;
  /** Nombre viejo que el usuario ha confirmado como renombrado (L17): se borrará. */
  replaceAliasId: string | null;
  /** Nombre viejo que el usuario ha confirmado como legítimo (L17): no avisar más. */
  keepAliasId: string | null;
};

/** Lo que se sabe de la casa y del ticket para decidir qué se hace con una línea. */
export type ReviewContext = {
  products: readonly ReviewProduct[];
  /** Producto que propone el servidor para una línea sin reconocer, por línea. */
  suggestions: ReadonlyMap<string, string>;
  /** Unidad con la que se cuenta cada producto en casa. */
  unitByProduct: Readonly<Record<string, UnitType>>;
  /** Unidades por pack (F4), solo de los productos que lo tienen. */
  packByProduct: Readonly<Record<string, number>>;
  /**
   * Cuánto pesa una pieza de cada producto y, de lo que aún no es ninguno, de cada línea.
   * Solo lo que se sabe (`getReviewContents`).
   */
  contentOf: Readonly<Record<string, KitchenContent>>;
  /** Los que ya entraron en el inventario al finalizar la compra desde la lista. */
  alreadyStocked: ReadonlySet<string>;
  aliasSightings: AliasSighting[];
  /** La cadena del ticket, que se corrige en esta misma pantalla. */
  storeChain: string | null;
};

export function toReviewLines(items: readonly ReceiptItem[]): ReviewLine[] {
  return items.map((item) => ({
    itemId: item.id,
    description: item.description,
    quantity: String(item.quantity),
    unit: item.unit,
    totalPrice: item.totalPrice,
    rawText: item.rawText,
    include: true,
    productId: item.productId,
    scannedProductId: item.productId,
    stockUnitOverride: null,
    priceOnlyOverride: null,
    replaceAliasId: null,
    keepAliasId: null,
  }));
}

/**
 * Umbral de trigramas para PREGUNTAR si dos nombres son el mismo producto. Más alto
 * que el fuzzy de faltantes (D3, 0,4): es preferible no preguntar a preguntar mal.
 */
const ASK_TRIGRAM_THRESHOLD = 0.5;

function tokenize(norm: string): string[] {
  return norm.split(" ").filter(Boolean);
}

/**
 * El producto que probablemente sea el MISMO que una línea «nueva», para no fragmentar
 * el historial de precios («Leche» y «Leche Entera Hacendado»). Señales, sin IA: que
 * empiecen por lo mismo (`sameStart`) y además
 *  - contención de palabras en cualquier dirección (uno es subconjunto del otro):
 *    «leche» ⊆ «leche entera hacendado» ✓, «leche» y «lechuga» ✗. Aquí el plural
 *    distingue: si no, «Pera conferencia» preguntaría por «Peras», y así las preguntas
 *    de un primer ticket se doblan.
 *  - o similitud de trigramas ≥ {@link ASK_TRIGRAM_THRESHOLD} (variantes y erratas).
 */
function closestProduct(
  description: string,
  products: readonly ReviewProduct[],
): ReviewProduct | null {
  const norm = normalizeName(description);
  if (norm.length < MIN_FUZZY_LENGTH) return null;
  const lineTokens = tokenize(norm);
  const lineSet = new Set(lineTokens);

  let best: { product: ReviewProduct; score: number } | null = null;
  for (const p of products) {
    const pnorm = p.normalizedName;
    if (!pnorm || pnorm === norm || pnorm.length < MIN_FUZZY_LENGTH) continue;
    if (!sameStart(norm, pnorm)) continue;
    const pTokens = tokenize(pnorm);
    const pSet = new Set(pTokens);
    const containment =
      (pTokens.length > 0 && pTokens.every((t) => lineSet.has(t))) ||
      (lineTokens.length > 0 && lineTokens.every((t) => pSet.has(t)));
    const sim = trigramSimilarity(norm, pnorm);
    if (!containment && sim < ASK_TRIGRAM_THRESHOLD) continue;
    const score = (containment ? 100 : 0) + pTokens.length + sim;
    if (!best || score > best.score) best = { product: p, score };
  }
  return best?.product ?? null;
}

/**
 * El producto por el que se pregunta en una línea, o `null` si no hay nada que
 * preguntar. Manda la sugerencia del servidor (la IA, o el parecido con nombres de
 * otros tickets) y, si no la hay, el nombre más cercano.
 *
 * Contestar que sí no quita la pregunta, para poder echarse atrás; elegir otro
 * producto a mano, sí.
 */
export function questionOf(
  line: ReviewLine,
  context: ReviewContext,
): ReviewProduct | null {
  if (!line.include) return null;
  if (line.productId !== null && line.productId === line.scannedProductId) {
    return null;
  }
  const suggested = context.suggestions.get(line.itemId);
  const similar =
    context.products.find((p) => p.id === suggested) ??
    closestProduct(line.description, context.products);
  if (similar === null) return null;
  return line.productId === null || line.productId === similar.id
    ? similar
    : null;
}

/**
 * ¿Esta línea guarda solo el precio, sin sumar existencias? Por defecto sí cuando su
 * producto ya entró en el inventario al finalizar la compra desde la lista:
 * `checkoutAction` y `confirmReceiptAction` son dos vías independientes de entrada y
 * encadenarlas lo metería dos veces. Lo que elija el usuario siempre gana.
 */
export function isPriceOnly(line: ReviewLine, context: ReviewContext): boolean {
  return (
    line.priceOnlyOverride ??
    (line.productId !== null && context.alreadyStocked.has(line.productId))
  );
}

/**
 * Unidad con la que la línea entra al INVENTARIO, que no siempre es la del ticket: los
 * plátanos se venden a 0,99 kg y en casa son 6 plátanos. El precio se sigue guardando en
 * €/kg pase lo que pase (ver `stockUnit` en `schemas.ts`).
 *
 * Por defecto se respeta el ticket, salvo que el producto ya se lleve por unidades.
 */
export function stockUnitOf(
  line: ReviewLine,
  { unitByProduct }: ReviewContext,
): UnitType {
  if (line.stockUnitOverride) return line.stockUnitOverride;
  if (line.unit === "ud") return "ud";
  const productUnit = line.productId ? unitByProduct[line.productId] : undefined;
  return productUnit === "ud" ? "ud" : line.unit;
}

/** La cantidad comprada. Un campo vacío o a medias cuenta como uno. */
export function quantityOf(line: ReviewLine): number {
  return Number(line.quantity.replace(",", ".")) || 1;
}

/** Unidades por pack que se aplican a algo contado en `unit`, o `null`. */
function packOf(
  line: ReviewLine,
  unit: UnitType,
  { packByProduct }: ReviewContext,
): number | null {
  const pack = line.productId ? packByProduct[line.productId] : null;
  return effectivePackSize(unit, pack);
}

/**
 * Cuánto entra al inventario contado en `unit`, sin multiplicar por el pack. Lo que va al
 * peso pasa a piezas con lo que suele pesar una; si no se sabe, o se compra por packs,
 * entra una y se ajusta luego. Medido el 26-dic-2026: 24 de las 29 líneas al peso de los
 * tickets guardados entraban como «1 ud», también 0,99 kg de plátanos.
 */
function entryIn(
  line: ReviewLine,
  unit: UnitType,
  context: ReviewContext,
): { quantity: number; approx: boolean } {
  const bought = { quantity: quantityOf(line), unit: line.unit };
  if (unit === line.unit) return { quantity: bought.quantity, approx: false };
  const content = context.contentOf[line.productId ?? line.itemId] ?? null;
  const isPack = packOf(line, unit, context) !== null;
  const pieces = isPack ? null : entering(bought, unit, content);
  return pieces ?? { quantity: 1, approx: false };
}

/** Lo que entra, para leerlo: la misma cuenta que hace la acción al confirmar. */
export function stockEntry(
  line: ReviewLine,
  unit: UnitType,
  context: ReviewContext,
): { label: string; approx: boolean } {
  const { quantity, approx } = entryIn(line, unit, context);
  const pack = packOf(line, unit, context) ?? 1;
  return { label: formatQuantity(roundQuantity(quantity * pack), unit), approx };
}

/** La cantidad cuenta packs, y no unidades sueltas. */
export function countsPacks(line: ReviewLine, context: ReviewContext): boolean {
  return packOf(line, line.unit, context) !== null;
}

/**
 * Cuánto se ha comprado y, si no es lo mismo, cuánto entra en casa: «2 packs = 24 ud»,
 * «0,99 kg ≈ 6 ud».
 */
export function quantityLabel(line: ReviewLine, context: ReviewContext): string {
  const pack = packOf(line, line.unit, context);
  const bought = formatPurchaseQuantity(quantityOf(line), line.unit, pack);
  const stockUnit = stockUnitOf(line, context);
  const isSame = pack === null && stockUnit === line.unit;
  if (isSame || isPriceOnly(line, context)) return bought;
  const { label, approx } = stockEntry(line, stockUnit, context);
  return `${bought} ${approx ? APPROX : "="} ${label}`;
}

/**
 * Rótulo VIEJO del mismo producto en la MISMA cadena (L17): «Mercadona ha cambiado la
 * etiqueta y ahora tendrías dos nombres del mismo artículo». Se calcula aquí y no en el
 * servidor porque depende de dos cosas que se corrigen en esta pantalla, la cadena y el
 * producto. Un producto nuevo no tiene nombres previos que limpiar.
 */
export function renameOf(
  line: ReviewLine,
  { aliasSightings, storeChain }: ReviewContext,
): AliasSighting | null {
  if (!line.include || !line.productId) return null;
  return findRenameCandidate(aliasSightings, {
    productId: line.productId,
    storeChain,
    // El nombre que se aprenderá al confirmar: el mismo criterio que usa
    // `confirmReceiptAction` (texto crudo del ticket, o la descripción).
    rawName: line.rawText || line.description,
  });
}

/** Lo que se manda a guardar de una línea. */
export function toDecision(
  line: ReviewLine,
  context: ReviewContext,
): ConfirmItemDecision {
  // El destino del stock solo se manda cuando difiere del ticket.
  const stockUnit = stockUnitOf(line, context);
  const redirected = stockUnit !== line.unit;
  // Lo decidido sobre un nombre viejo (L17) solo se manda si sigue siendo el candidato:
  // cambiar de producto o de cadena después lo invalida, y borrar el nombre de otro
  // producto por un id obsoleto sería el peor fallo posible de esta función.
  const rename = renameOf(line, context);
  const stillValid = (id: string | null) =>
    id !== null && rename?.id === id ? id : null;
  return {
    itemId: line.itemId,
    description: line.description.trim() || "Producto",
    quantity: quantityOf(line),
    unit: line.unit,
    productId: line.productId,
    skip: !line.include,
    priceOnly: isPriceOnly(line, context),
    stockQuantity: redirected ? entryIn(line, stockUnit, context).quantity : null,
    stockUnit: redirected ? stockUnit : null,
    replaceAliasId: stillValid(line.replaceAliasId),
    keepAliasId: stillValid(line.keepAliasId),
  };
}
