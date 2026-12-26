import { UNIT_OPTIONS } from "@/lib/units";
import type { ReceiptHeader, ReceiptItem } from "./queries";
import { toReviewLines, type ReviewLine } from "./review";

/**
 * Lo que se ha corregido de un ticket y aún no se ha confirmado (`useUnsaved`). Se guardan
 * solo las correcciones, y no el ticket: así lo que no se ha tocado sigue siendo lo que diga
 * el servidor. Lo fija `check:borradores`.
 */

export const unsavedReviewKey = (receiptId: string) => `ticket:${receiptId}`;

/** El ticket tal como está en la pantalla. */
export type Review = {
  storeName: string;
  storeChain: string;
  purchaseDate: string;
  total: string;
  lines: ReviewLine[];
};

export function reviewOf(
  receipt: Pick<
    ReceiptHeader,
    "storeName" | "storeChain" | "purchasedAt" | "total"
  >,
  items: readonly ReceiptItem[],
): Review {
  return {
    storeName: receipt.storeName ?? "",
    storeChain: receipt.storeChain ?? "",
    purchaseDate: receipt.purchasedAt ?? "",
    total: receipt.total === null ? "" : String(receipt.total),
    lines: toReviewLines(items),
  };
}

const isText = (value: unknown) => typeof value === "string";
const isFlag = (value: unknown) => typeof value === "boolean";
const orNull = (is: (value: unknown) => boolean) => (value: unknown) =>
  value === null || is(value);

const HEADER = ["storeName", "storeChain", "purchaseDate", "total"] as const;

/** De una línea, lo que se puede corregir, y qué puede poner en cada cosa. */
const LINE: Partial<Record<keyof ReviewLine, (value: unknown) => boolean>> = {
  description: isText,
  quantity: isText,
  include: isFlag,
  productId: orNull(isText),
  stockUnitOverride: orNull((value) =>
    UNIT_OPTIONS.some((unit) => unit.value === value),
  ),
  priceOnlyOverride: orNull(isFlag),
  replaceAliasId: orNull(isText),
  keepAliasId: orNull(isText),
};
const LINE_FIELDS = Object.keys(LINE) as (keyof ReviewLine)[];

type Loose = Record<string, unknown>;

/** En qué se diferencia de lo que se leyó, o `null` si no se ha tocado nada. */
export function correctionsIn(review: Review, read: Review): Loose | null {
  const header = Object.fromEntries(
    HEADER.filter((field) => review[field] !== read[field]).map((field) => [
      field,
      review[field],
    ]),
  );
  const lines = Object.fromEntries(
    review.lines.flatMap((line, i) => {
      const changed = LINE_FIELDS.filter(
        (field) => line[field] !== read.lines[i]?.[field],
      ).map((field) => [field, line[field]]);
      return changed.length > 0 ? [[line.itemId, Object.fromEntries(changed)]] : [];
    }),
  );
  const isTouched = [header, lines].some((part) => Object.keys(part).length > 0);
  return isTouched ? { ...header, lines } : null;
}

const isObject = (value: unknown): value is Loose =>
  typeof value === "object" && value !== null;

/**
 * El ticket leído, con las correcciones que se dejaron. Una que ya no valga —el producto se
 * ha borrado, la línea no está— se queda en lo que se leyó.
 *
 * @returns `null` si no queda ninguna.
 */
export function withCorrections(
  read: Review,
  corrections: unknown,
  products: readonly { id: string }[],
): Review | null {
  if (!isObject(corrections)) return null;
  const review = { ...read };
  for (const field of HEADER) {
    const value = corrections[field];
    if (typeof value === "string") review[field] = value;
  }
  const lines = isObject(corrections.lines) ? corrections.lines : {};
  review.lines = read.lines.map((line) => {
    const patch = lines[line.itemId];
    if (!isObject(patch)) return line;
    const valid = LINE_FIELDS.filter(
      (field) =>
        LINE[field]?.(patch[field]) &&
        (field !== "productId" ||
          patch.productId === null ||
          products.some(({ id }) => id === patch.productId)),
    );
    return {
      ...line,
      ...Object.fromEntries(valid.map((field) => [field, patch[field]])),
    };
  });
  return correctionsIn(review, read) === null ? null : review;
}
