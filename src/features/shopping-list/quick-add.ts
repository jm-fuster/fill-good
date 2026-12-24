import { normalizeName, numberVariants } from "@/lib/normalize";
import { parseQuantityFromText, type ParsedItem } from "@/lib/parse-quantity";
import {
  defaultListQuantity,
  effectivePackSize,
  formatPurchaseQuantity,
  listTotalLabel,
} from "@/lib/units";
import type { UnitType } from "@/lib/supabase/types";
import type { AddInput } from "./components/add-item";
import type { CatalogProduct, ListItem } from "./queries";

/**
 * Lo que decide el alta de `/lista` ANTES de que conteste el servidor: qué se ha
 * escrito, con qué se va a apuntar y si va a ser una fila nueva.
 *
 * Está suelto y sin React porque es una apuesta: la fila se pinta al instante y
 * el servidor la confirma medio segundo después. Si aquí se decide algo distinto
 * de lo que decide `addListItemAction`, no falla nada: la fila aparece en «Otros»
 * y salta a su pasillo, o sale repetida y desaparece. `check:guardas` compara las
 * dos; cómo se lee lo escrito lo fija `check:lista`.
 */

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
  if (chosen) {
    const isName = chosen.normalizedName.includes(typed);
    const parsed = isName ? null : parseQuantityFromText(text);
    return {
      name: chosen.name,
      quantity: parsed?.quantity ?? null,
      unit: parsed?.unit ?? null,
    };
  }
  return catalog.some((p) => p.normalizedName === typed)
    ? { name: text.trim(), quantity: null, unit: null }
    : parseQuantityFromText(text);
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
 * Con qué se va a apuntar un alta: el producto, la unidad y la cantidad que
 * aplicará el servidor, adelantados con el catálogo que ya está aquí. Sin las
 * mismas cantidades por defecto, la fila parpadeaba de «+» a «− 1 +» al
 * confirmarse.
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
 * Lo que una fila hereda de su producto: el pasillo en el que se pinta, el
 * dibujo y el envase (que es el dato que justifica la línea: «= 10 ud»). Verlos
 * llegar medio segundo después se lee como que la app ha cambiado de opinión.
 */
export function catalogFields(product: CatalogProduct | undefined) {
  return {
    packSize: product?.packSize ?? null,
    productIcon: product?.icon ?? null,
    categoryName: product?.categoryName ?? undefined,
    categoryIcon: product?.categoryIcon ?? null,
    categorySort: product?.categorySort,
  } satisfies Partial<ListItem>;
}

/**
 * La fila con la que se pinta un alta mientras el servidor contesta. El
 * contenido y el aviso de ahorro no están en el catálogo ligero: los trae la
 * cura.
 */
export function optimisticItem(
  input: AddInput,
  catalog: CatalogProduct[],
  place: { id: string; position: number; createdAt: string },
): ListItem {
  const { product, ...line } = resolveAdd(input, catalog);
  return {
    ...place,
    ...line,
    isChecked: false,
    productId: product?.id ?? (input.kind === "product" ? input.productId : null),
    addedByMe: true,
    ...catalogFields(product),
  };
}

/** ¿Son el mismo artículo? Por producto si los dos lo tienen; si no, por nombre. */
export function sameArticle(a: ListItem, b: ListItem): boolean {
  if (a.productId && b.productId) return a.productId === b.productId;
  return normalizeName(a.name) === normalizeName(b.name);
}

/**
 * ¿Se va a SUMAR a una fila que ya está, en vez de ser una nueva? La regla de
 * verdad es la del servidor (`planMerge` en `items.ts`): sin marcar y con
 * unidades que se puedan sumar. Aquí solo evita pintar una segunda fila de lo
 * mismo que desaparecería al llegar la respuesta.
 */
export function joinsExistingRow(rows: ListItem[], item: ListItem): boolean {
  const twin = rows.find((row) => !row.isChecked && sameArticle(row, item));
  if (!twin) return false;
  return twin.unit === item.unit || twin.unit === null || item.unit === null;
}

/**
 * Cómo se nombra lo que se acaba de apuntar: «Yogures» y «2 ud». La cantidad
 * solo se dice si se escribió (un «1 ud» en cada alta es ruido) o si el producto
 * viene en pack, que es la sorpresa que hay que ver a tiempo: teclear «10
 * huevos» en un pack de 10 son 100 en casa. Va aparte del nombre para que, si no
 * caben los dos, se corte el nombre y no el número.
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
