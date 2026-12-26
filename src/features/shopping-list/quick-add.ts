import { guessAisle } from "@/features/categories/guess-aisle";
import { normalizeName, numberVariants } from "@/lib/normalize";
import { parseQuantityFromText, type ParsedItem } from "@/lib/parse-quantity";
import {
  defaultListQuantity,
  effectivePackSize,
  formatPurchaseQuantity,
  listTotalLabel,
} from "@/lib/units";
import type { UnitType } from "@/lib/supabase/types";
import { NO_CATEGORY_SORT } from "./grouping";
import type { ListItemRealtimeRow } from "./list-sync";
import { planMerge, type MergePlan, type MergeRow } from "./merge";
import { MAX_NAME } from "./outbox";
import type { CatalogProduct } from "./queries";

/**
 * Lo que decide un alta en la lista: qué se ha escrito, con qué se apunta y si es
 * una fila nueva o se suma a la que ya estaba.
 *
 * Se decide en el móvil y no en el servidor porque dentro del súper el servidor
 * puede tardar un rato en enterarse, y para entonces la fila ya lleva tiempo en
 * pantalla. El inventario, los menús y Alexa siguen decidiendo en el servidor
 * (`addListItemsAction`), con la misma regla (`merge.ts`): `check:guardas`
 * compara las dos. Cómo se lee lo escrito lo fija `check:lista`.
 */

/** Un alta: lo escrito a mano o un producto elegido del catálogo. */
export type AddInput =
  | {
      kind: "free";
      name: string;
      quantity: number | null;
      unit: UnitType | null;
    }
  | {
      kind: "product";
      productId: string;
      name: string;
      quantity: number | null;
      unit: UnitType | null;
    };

/** Lo que se cuenta va en plural, «tomates»; lo que se pesa no, «arroz». */
const isPlural = (name: string) => normalizeName(name).split(" ")[0].endsWith("s");

/** Envases con una sola cosa dentro: «3 briks de leche» son tres. */
const SINGLE =
  /^(?:barra|bote|botella|bri(?:c|k|ck)|cart[oó]n|lata|paquete|tableta|tarro|tubo)(?:e?s)? de /i;

/**
 * Lo que también se vende suelto, envasado es otra cosa: «2 botes de tomate» no son dos
 * tomates, ni «un bote de lentejas» es un kilo de las secas. En paquete o en cartón solo
 * lo es la fruta y la verdura: «un paquete de patatas» son fritas.
 */
function isOtherThing(container: string, { name, categoryName }: CatalogProduct) {
  const aisle = categoryName ?? guessAisle(name);
  return (
    aisle === "Fruta" ||
    aisle === "Verdura" ||
    (isPlural(name) && !/^(?:cart|paquete)/i.test(container))
  );
}

/** De esto en gramos o mililitros no se compra: «2 mantequillas» son dos. */
const MIN_MEASURE = 10;

/** Desde aquí nadie cuenta en packs: «6 huevos» son seis, y «2 yogures», dos packs. */
const MIN_PIECES = 5;

/**
 * Lo que vale el número escrito, según cómo se compra ese producto. Se lee como lo
 * diría cualquiera: «3 tomates» no son tres kilos aunque los tomates vayan al peso, y
 * «10 huevos» o «una docena» son un pack y no diez, si vienen en pack.
 */
function countOf(
  { name, quantity, unit }: ParsedItem,
  product: CatalogProduct,
): Pick<ParsedItem, "quantity" | "unit"> {
  if (quantity === null) return { quantity, unit };
  const { defaultUnit } = product;
  const pack = effectivePackSize(defaultUnit, product.packSize);
  if (
    pack &&
    (unit === "ud" || (unit === null && quantity >= Math.min(pack, MIN_PIECES)))
  ) {
    return { quantity: Math.max(1, Math.round(quantity / pack)), unit };
  }
  const isPieces =
    Number.isInteger(quantity) &&
    (defaultUnit === "kg"
      ? isPlural(name) || isPlural(product.name)
      : quantity < MIN_MEASURE && (defaultUnit === "g" || defaultUnit === "ml"));
  return { quantity, unit: unit ?? (isPieces ? "ud" : null) };
}

/**
 * Lo escrito, separado en nombre y cantidad con el catálogo delante, que es lo
 * que distingue una cifra del nombre de una cantidad: «Fresón 500g» y «Pilas 4
 * unidades» son productos, y partirlos crearía otro («Fresón», 500 g) al lado
 * del que ya tienes.
 *
 * @param chosen Producto elegido en el desplegable. El nombre es el suyo, y la
 *   cantidad, la que se hubiera escrito además («2 lec» + Leche → 2). Si lo
 *   escrito está entero dentro de su nombre, no había cantidad ninguna.
 */
export function readListEntry(
  text: string,
  catalog: CatalogProduct[],
  chosen?: CatalogProduct,
): ParsedItem {
  const typed = normalizeName(text);
  const isName = chosen
    ? chosen.normalizedName.includes(typed)
    : catalog.some((p) => p.normalizedName === typed);
  if (isName) {
    return { name: chosen?.name ?? text.trim(), quantity: null, unit: null };
  }

  const parsed = parseQuantityFromText(text);
  const product = chosen ?? findInCatalog(parsed.name, catalog);
  if (product) {
    return { name: chosen?.name ?? parsed.name, ...countOf(parsed, product) };
  }
  // «Una barra de pan» es el pan de siempre, si en casa ya lo hay.
  const inside = findInCatalog(parsed.name.replace(SINGLE, ""), catalog);
  if (!inside || isOtherThing(parsed.name, inside)) return parsed;
  const { quantity, unit } = parsed;
  const containers = { ...parsed, quantity: quantity ?? 1, unit: unit ?? "ud" };
  return { name: inside.name, ...countOf(containers, inside) };
}

/**
 * El producto del catálogo que se ha escrito, aunque esté en el otro número. El
 * servidor solo enlaza por nombre exacto, uno de cada cinco productos se llama
 * en plural y la gente escribe «tomate»: sin esto nacía un segundo producto al
 * lado de «Tomates», y sin pasillo. Lo comparten el campo y el selector del «+».
 */
export function findInCatalog(
  name: string,
  catalog: CatalogProduct[],
): CatalogProduct | undefined {
  for (const variant of numberVariants(normalizeName(name))) {
    const product = catalog.find((p) => p.normalizedName === variant);
    if (product) return product;
  }
  return undefined;
}

/**
 * Lo leído, listo para apuntarlo: con el nombre del producto si ya es uno y, si no, con
 * mayúscula, como los demás. Escribiendo varias cosas seguidas el teclado del móvil solo
 * se la pone a la primera.
 */
export function toAddInput(
  { name, quantity, unit }: ParsedItem,
  catalog: CatalogProduct[],
): AddInput {
  return {
    kind: "free",
    name:
      findInCatalog(name, catalog)?.name ??
      name.charAt(0).toUpperCase() + name.slice(1, MAX_NAME),
    quantity,
    unit,
  };
}

/**
 * Con qué se apunta un alta: el producto del catálogo, si lo hay, y la unidad y la
 * cantidad que le tocan cuando no se dice ninguna.
 */
function resolveAdd(
  input: AddInput,
  catalog: CatalogProduct[],
): {
  product: CatalogProduct | undefined;
  name: string;
  quantity: number | null;
  unit: UnitType | null;
} {
  const normalized = normalizeName(input.name);
  const product = catalog.find((p) =>
    input.kind === "product"
      ? p.id === input.productId
      : p.normalizedName === normalized,
  );
  const unit = input.unit ?? product?.defaultUnit ?? null;
  return {
    product,
    name: product?.name ?? input.name,
    quantity: input.quantity ?? defaultListQuantity(unit),
    unit,
  };
}

/**
 * Pinta una fila de la que solo se conocen sus columnas: un alta de aquí, una que
 * llega de otro móvil o una de la copia guardada. Lo que hereda de su producto
 * —el nombre, el pasillo en el que va, el dibujo y el envase (el dato que
 * justifica la línea: «= 10 ud»)— sale del catálogo, que ya está en la pantalla:
 * verlo llegar medio segundo después se lee como que la app ha cambiado de
 * opinión, y sin cobertura no llegaría.
 *
 * El precio y el contenido no están en el catálogo ligero: los trae la relectura.
 */
export function itemFromRow(
  row: ListItemRealtimeRow,
  catalog: CatalogProduct[],
  categories: { id: string; name: string }[],
) {
  const product = row.product_id
    ? catalog.find((p) => p.id === row.product_id)
    : undefined;
  const category = product?.categoryName ?? null;
  return {
    id: row.id,
    name: product?.name ?? row.name,
    productId: row.product_id,
    quantity: row.quantity === null ? null : Number(row.quantity),
    unit: row.unit,
    isChecked: row.is_checked,
    position: row.position,
    createdAt: row.created_at,
    packSize: product?.packSize ?? null,
    productIcon: product?.icon ?? null,
    categoryName: category ?? "Otros",
    categoryIcon: product?.categoryIcon ?? null,
    categorySort: product?.categorySort ?? NO_CATEGORY_SORT,
    // Por él se resuelve el orden de pasillos propio de cada tienda.
    categoryId: categories.find((c) => c.name === category)?.id ?? null,
  };
}

/** Lo que se apunta de una fila nueva; el sitio y el id los pone la lista. */
export type NewLine = {
  name: string;
  productId: string | null;
  quantity: number | null;
  unit: UnitType | null;
};

/**
 * En qué queda un alta con lo que hay en la lista: una fila nueva, o la que ya
 * estaba con su cantidad sumada (ver `planMerge`).
 */
export function planAdd<R extends MergeRow & { isChecked: boolean }>(
  input: AddInput,
  catalog: CatalogProduct[],
  rows: R[],
): { kind: "new"; line: NewLine } | MergePlan<R> {
  const { product, name, quantity, unit } = resolveAdd(input, catalog);
  const productId =
    product?.id ?? (input.kind === "product" ? input.productId : null);
  return (
    planMerge(
      rows.filter((row) => !row.isChecked),
      { productId, normalized: normalizeName(name) },
      { quantity, unit },
    ) ?? { kind: "new", line: { name, productId, quantity, unit } }
  );
}

/**
 * Cómo se nombra lo que se acaba de apuntar: «Yogures» y «2 ud». La cantidad
 * solo se dice si se escribió (un «1 ud» en cada alta es ruido) o si el producto
 * viene en pack, que es la sorpresa que hay que ver a tiempo: «2 huevos», en
 * packs de 10, son 20 en casa. Va aparte del nombre para que, si no caben los
 * dos, se corte el nombre y no el número.
 */
export function addedLabel(
  input: AddInput,
  catalog: CatalogProduct[],
): { name: string; amount: string | null } {
  const { product, name, quantity, unit } = resolveAdd(input, catalog);
  const pack = effectivePackSize(unit, product?.packSize);
  if (quantity === null || (input.quantity === null && pack === null)) {
    return { name, amount: null };
  }
  const amount = formatPurchaseQuantity(quantity, unit, pack);
  const total = listTotalLabel(quantity, unit, null, pack);
  return { name, amount: total ? `${amount} ${total}` : amount };
}
