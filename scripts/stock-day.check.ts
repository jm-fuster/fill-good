/**
 * Quién anota el día en que entra algo en casa (`inventory_items.stocked_at`), qué
 * hace con la fecha y el «consumir pronto» de lo que ya se había acabado, y quién
 * recuerda dónde se guarda cada cosa (`products.default_location`), también la
 * primera vez. Lo ejecuta `npm run check:guardas`, que es quien sustituye Supabase y
 * Clerk; la base con memoria es la de `list-server.check.ts`. La voz va en
 * `check:alexa`.
 *
 * De ese día sale cuánto aguanta lo fresco (`inventory/shelf-life.ts`) y lo escriben
 * siete acciones. La que se lo salte no da ningún error: deja el pollo de hoy con el
 * día del pollo de hace un mes, y la app se calla o dice «Mira si sigue bien» de algo
 * recién comprado. Y si no se recuerda el sitio, el pollo que se congela cada semana
 * vuelve a entrar cada semana en la nevera, a dos días de estropearse.
 *
 * El valor por defecto de la columna, que es quien fecha las filas nuevas de la
 * lista y del alta a mano, lo pone Postgres y aquí no se ve. Tampoco qué sitio le
 * toca a cada nombre (`guess-location.ts`), que va en `check:adivina`.
 *
 * Va también lo que se elige en «¿Cuánto queda?», en la ficha de Nivel: se anota como
 * gastado, y un número escrito a mano en la misma ficha no.
 */
import {
  addInventoryAction,
  addStarterItemsAction,
  changeInventoryQuantityAction,
  mergeInventoryRowsAction,
  saveExpiryReviewAction,
  updateInventoryAction,
} from "@/features/inventory/actions";
import { confirmReceiptAction } from "@/features/receipts/actions";
import { checkoutAction } from "@/features/shopping-list/actions";
import { shiftDays, todayLocalISO } from "@/lib/dates";
import { normalizeName } from "@/lib/normalize";
import { enMemoria, uuid, type Fila } from "./list-server.check";

type Check = (nombre: string, condicion: boolean, extra?: unknown) => void;

const HOY = todayLocalISO();
const dia = (n: number) => shiftDays(HOY, n);
const haceMinutos = (n: number) => new Date(Date.now() - n * 60_000).toISOString();

const POLLO = uuid(21);
const ARROZ = uuid(22);
const A = uuid(41);
const B = uuid(42);

const producto = (id: string, name: string): Fila => ({
  id,
  household_id: "h1",
  name,
  normalized_name: normalizeName(name),
  default_unit: "ud",
  default_location: "fridge",
  pack_size: null,
  content_size: null,
  content_unit: null,
});

/** Una fila de pollo en la nevera que entró hace un mes, con su fecha y su marca. */
const pollo = (id: string, quantity: number, columnas: Fila = {}): Fila => ({
  id,
  household_id: "h1",
  product_id: POLLO,
  location: "fridge",
  quantity,
  unit: "ud",
  expiry_date: dia(-28),
  use_soon: true,
  stocked_at: dia(-30),
  updated_at: haceMinutos(24 * 60),
  ...columnas,
});

function casa(filas: Fila[], tablas: Record<string, Fila[]> = {}) {
  const lista = tablas.shopping_list_items ?? [];
  return enMemoria(
    {
      household_members: [
        {
          user_id: "u1",
          role: "owner",
          joined_at: "2026-01-01T00:00:00Z",
          household: { id: "h1", name: "Casa", invite_code: "A", created_at: "2026-01-01T00:00:00Z" },
        },
      ],
      products: [producto(POLLO, "Pollo"), producto(ARROZ, "Arroz")],
      inventory_items: filas,
      ...tablas,
    },
    { claim_checked_items: () => lista.filter((l) => l.is_checked) },
  ).tablas;
}

/** Una lista con el pollo ya marcado, a punto de finalizar la compra. */
const conLista = (): Record<string, Fila[]> => ({
  shopping_lists: [{ id: uuid(1), household_id: "h1", name: "Lista", status: "active" }],
  shopping_list_items: [{ id: uuid(51), list_id: uuid(1), household_id: "h1", product_id: POLLO, name: "Pollo", quantity: 1, unit: "ud", is_checked: true }],
});

/** Lo que queda en una fila de lo que aquí importa. */
const queda = (t: Record<string, Fila[]>, id = A) => {
  const f = t.inventory_items?.find((x) => x.id === id);
  return f ? [f.quantity, f.stocked_at, f.expiry_date, f.use_soon].join(" ") : "no está";
};
const NUEVO = (cantidad: number, desde = HOY) => `${cantidad} ${desde}  false`;

function formulario(campos: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(campos)) f.set(k, v);
  return f;
}
const alta = (campos: Record<string, string> = {}) =>
  addInventoryAction({}, formulario({ name: "Pollo", location: "fridge", unit: "ud", quantity: "2", ...campos }));
const ficha = (campos: Record<string, string> = {}) =>
  updateInventoryAction({}, formulario({ inventoryId: A, productId: POLLO, name: "Pollo", location: "fridge", unit: "ud", quantity: "1", ...campos }));

/** Una corrección de «Qué gastar primero»: sin tocar nada más, al congelador. */
const congela = (id = A) => ({ id, expiryDate: null, useSoon: false, location: "freezer" as const });
/** Pollo de hoy en la nevera, sin fecha ni marca. */
const deHoy = (id: string, quantity: number, columnas: Fila = {}) =>
  pollo(id, quantity, { stocked_at: HOY, expiry_date: null, use_soon: false, ...columnas });
/** Dónde entrará la próxima compra de pollo. */
const habitual = (t: Record<string, Fila[]>) =>
  t.products?.find((p) => p.id === POLLO)?.default_location;
const sitio = (t: Record<string, Fila[]>, id = A) =>
  t.inventory_items?.find((x) => x.id === id)?.location ?? "no está";

export async function checkStockDay(check: Check): Promise<void> {
  console.log("\nEl día en que entra cada cosa en casa");
  {
    const t = casa([pollo(A, 0)]);
    const r = await alta();
    check("alta a mano de algo acabado: entra hoy, sin la fecha ni la marca de lo de antes", queda(t) === NUEVO(2), { r, f: queda(t) });
    check("y se dice lo que suele aguantar", r.due === "Aguanta unos 2 días", r);
  }
  {
    const t = casa([pollo(A, 1, { expiry_date: dia(1), use_soon: false })]);
    const r = await alta();
    check("con algo aún en casa cuenta lo nuevo, y la fecha que había sigue mandando", queda(t) === `3 ${HOY} ${dia(1)} false` && r.due === undefined, { r, f: queda(t) });
  }
  {
    casa([]);
    const conFecha = await alta({ expiryDate: dia(5) });
    const arroz = await alta({ name: "Arroz" });
    const congelado = await alta({ location: "freezer" });
    check("con fecha del envase, sin ser fresco o al congelador no se dice nada", [conFecha, arroz, congelado].every((r) => r.ok && r.due === undefined), { conFecha, arroz, congelado });
  }

  {
    const t = casa([pollo(A, 0)]);
    const r = await changeInventoryQuantityAction(A, 1);
    check("el «+» sobre algo que se acabó ayer es una compra", !r.error && queda(t) === NUEVO(1), { r, f: queda(t) });
  }
  {
    const t = casa([pollo(A, 0, { updated_at: haceMinutos(2) })]);
    await changeInventoryQuantityAction(A, 1);
    check("recién puesto a cero es corregir un «−» de más: todo vuelve", queda(t) === `1 ${dia(-30)} ${dia(-28)} true`, queda(t));
  }
  {
    const t = casa([pollo(A, 2)]);
    await changeInventoryQuantityAction(A, -1);
    const menos = queda(t);
    await changeInventoryQuantityAction(A, 1);
    check("y con existencias el «+» y el «−» no tocan el día", menos === `1 ${dia(-30)} ${dia(-28)} true` && queda(t) === `2 ${dia(-30)} ${dia(-28)} true`, { menos, f: queda(t) });
  }

  {
    const t = casa([pollo(A, 1)]);
    const r = await ficha();
    check("guardar la ficha no cambia el día", !r.error && queda(t).startsWith(`1 ${dia(-30)}`), { r, f: queda(t) });
    await ficha({ location: "pantry" });
    check("cambiarlo de sitio, tampoco", queda(t).startsWith(`1 ${dia(-30)}`), queda(t));
  }
  {
    const t = casa([pollo(A, 1, { location: "freezer" })]);
    await ficha();
    check("sacarlo del congelador cuenta desde hoy", queda(t) === NUEVO(1), queda(t));
  }
  {
    const t = casa([pollo(A, 0)]);
    await ficha({ quantity: "3" });
    check("pasar de nada a tres en la ficha es haber comprado", queda(t) === NUEVO(3), queda(t));
  }
  {
    const t = casa([pollo(A, 1), pollo(B, 2, { location: "pantry", stocked_at: dia(-1), expiry_date: null, use_soon: false })]);
    await ficha({ location: "pantry" });
    check("al juntar dos filas manda la que lleva más tiempo", queda(t) === "no está" && queda(t, B).startsWith(`3 ${dia(-30)}`), { a: queda(t), b: queda(t, B) });
  }
  {
    const t = casa([pollo(A, 1, { stocked_at: dia(-1) }), pollo(B, 0, { location: "pantry" })]);
    await ficha({ location: "pantry" });
    check("salvo que la otra esté a cero, que ya no habla de nada", queda(t, B) === NUEVO(1, dia(-1)), queda(t, B));
  }
  {
    const t = casa([
      pollo(A, 1, { stocked_at: dia(-1), expiry_date: null, use_soon: false }),
      pollo(B, 1, { location: "pantry", stocked_at: dia(-3), expiry_date: null, use_soon: false }),
    ]);
    const r = await mergeInventoryRowsAction(A);
    check("unificar duplicados, igual", !r.error && queda(t) === NUEVO(2, dia(-3)), { r, f: queda(t) });
  }

  {
    const t = casa([]);
    await addStarterItemsAction([POLLO]);
    check("lo que ya había en casa al empezar cuenta desde ayer", t.inventory_items?.[0]?.stocked_at === dia(-1), t.inventory_items);
  }
  {
    const t = casa([pollo(A, 0)], conLista());
    const r = await checkoutAction();
    check("finalizar la compra repone con el día de hoy", !r.error && queda(t) === NUEVO(1), { r, f: queda(t) });
  }

  /** Confirma un ticket con una línea de pollo, o de otra cosa, comprado ese día. */
  const ticket = async (comprado: string, filas: Fila[], linea: Fila = {}, tablas: Record<string, Fila[]> = {}) => {
    const t = casa(filas, {
      ...tablas,
      receipts: [{ id: uuid(61), household_id: "h1", status: "needs_review", store_chain: null, purchased_at: comprado, raw_extraction: null, created_at: haceMinutos(5) }],
      receipt_items: [{ id: uuid(62), receipt_id: uuid(61), raw_text: "POLLO", added_to_inventory: false, total_price: 5 }],
    });
    const r = await confirmReceiptAction({
      receiptId: uuid(61),
      storeName: null,
      purchaseDate: null,
      total: 5,
      items: [{ itemId: uuid(62), description: "Pollo", quantity: 1, unit: "ud", productId: POLLO, skip: false, priceOnly: false, stockQuantity: null, stockUnit: null, replaceAliasId: null, keepAliasId: null, ...linea }],
    });
    return { r, t };
  };
  {
    const { r, t } = await ticket(dia(-2), []);
    check("el ticket cuenta desde que se compró, no desde que se escanea", !r.error && t.inventory_items?.[0]?.stocked_at === dia(-2), { r, f: t.inventory_items });
    const futuro = await ticket(dia(5), []);
    check("y una fecha mal leída no lo compra en el futuro", futuro.t.inventory_items?.[0]?.stocked_at === HOY, futuro.t.inventory_items);
  }
  {
    const acabado = await ticket(dia(-2), [pollo(A, 0)]);
    check("si se había acabado, entra sin lo de antes", queda(acabado.t) === NUEVO(1, dia(-2)), queda(acabado.t));
    const reciente = await ticket(dia(-2), [pollo(A, 1, { stocked_at: dia(-1), expiry_date: null, use_soon: false })]);
    check("y un ticket atrasado no envejece lo que se compró después", queda(reciente.t) === NUEVO(2, dia(-1)), queda(reciente.t));
  }

  console.log("\nDónde se guarda cada cosa");
  {
    const t = casa([deHoy(A, 1)], conLista());
    const r = await saveExpiryReviewAction([congela()]);
    check("decir que está en el congelador lo cambia de sitio y no toca lo demás", !r.error && sitio(t) === "freezer" && queda(t) === NUEVO(1), { r, f: t.inventory_items });
    await checkoutAction();
    check("y ahí entra la próxima compra", sitio(t) === "freezer" && queda(t) === NUEVO(2) && t.inventory_items?.length === 1, t.inventory_items);
    const aMano = await alta({ quantity: "1", location: "" });
    check("y lo que se añade a mano sin decir dónde", aMano.location === "freezer" && queda(t) === NUEVO(3) && habitual(t) === "freezer", { aMano, f: t.inventory_items });
    await alta({ quantity: "1", location: "fridge" });
    check("elegir otro sitio al añadirlo también se recuerda", habitual(t) === "fridge" && t.inventory_items?.length === 2, habitual(t));
  }
  {
    const t = casa([deHoy(A, 1), deHoy(B, 2, { location: "freezer", stocked_at: dia(-20) })]);
    const r = await saveExpiryReviewAction([congela()]);
    check("si en el congelador ya había, se suma allí", !r.error && sitio(t) === "no está" && queda(t, B) === NUEVO(3, dia(-20)), { r, f: t.inventory_items });
  }
  {
    const otra = { ...deHoy(uuid(43), 1), product_id: ARROZ };
    const t = casa([deHoy(A, 1), deHoy(B, 2, { location: "freezer", unit: "kg" }), otra]);
    const r = await saveExpiryReviewAction([congela(), { id: uuid(43), expiryDate: dia(5), useSoon: false, location: "fridge" }]);
    check("con otra unidad allí se dice y no se pierde nada", /Unifica las unidades/.test(r.error ?? "") && sitio(t) === "fridge" && queda(t) === NUEVO(1) && queda(t, B) === NUEVO(2) && habitual(t) === "fridge", { r, f: t.inventory_items });
    check("y el resto de lo corregido sí se guarda", queda(t, uuid(43)) === `1 ${HOY} ${dia(5)} false`, queda(t, uuid(43)));
  }
  {
    const t = casa([deHoy(A, 1, { location: "pantry" })]);
    const r = await saveExpiryReviewAction([{ id: A, expiryDate: dia(5), useSoon: true, location: "pantry" }]);
    check("poner solo la fecha no cambia el sitio", !r.error && sitio(t) === "pantry" && queda(t) === `1 ${HOY} ${dia(5)} true` && habitual(t) === "fridge", { r, f: t.inventory_items, h: habitual(t) });
  }
  {
    const t = casa([]);
    const r = await saveExpiryReviewAction([congela()]);
    check("si ya no está nada de eso, no se dice que se ha guardado", r.ok === undefined && r.error === "Esos productos ya no están en tu inventario." && habitual(t) === "fridge", { r, h: habitual(t) });
    const f = await ficha({ location: "pantry" });
    check("ni en la ficha, que dice qué se ha quedado a medias", f.ok === undefined && /ya no está en tu inventario/.test(f.error ?? ""), f);
  }
  {
    const t = casa([pollo(A, 1)]);
    await ficha({ location: "pantry" });
    check("cambiar de sitio en la ficha también se recuerda", habitual(t) === "pantry", habitual(t));
    await ficha({ location: "pantry", quantity: "4" });
    check("y guardar sin moverlo no lo toca", habitual(t) === "pantry" && sitio(t) === "pantry", habitual(t));
  }
  {
    const t = casa([pollo(A, 1, { location: "freezer" })]);
    t.products![0]!.default_location = "freezer";
    await ficha();
    check("descongelar algo no cambia dónde se guarda", sitio(t) === "fridge" && habitual(t) === "freezer", habitual(t));
  }
  {
    const t = casa([deHoy(A, 1, { location: "freezer" })]);
    t.products![0]!.default_location = "freezer";
    await ficha();
    check("salvo que entrara hoy: entonces es que no se congeló", habitual(t) === "fridge", habitual(t));
  }
  {
    const t = casa([deHoy(A, 1, { location: "pantry" }), deHoy(B, 1)]);
    await mergeInventoryRowsAction(A);
    check("y juntar duplicados, igual: se guarda donde se juntan", habitual(t) === "pantry", habitual(t));
  }

  console.log("\nLo que la casa no ha tenido nunca entra en su sitio");
  /** El sitio con el que nace un producto y el de lo que ha entrado de él. */
  const nace = (t: Record<string, Fila[]>, name: string) => {
    const p = t.products?.find((x) => x.name === name);
    return `${p?.default_location} ${t.inventory_items?.find((x) => x.product_id === p?.id)?.location}`;
  };
  {
    const { r, t } = await ticket(HOY, [], { description: "Salmón", productId: null });
    check("lo del ticket", !r.error && nace(t, "Salmón") === "fridge fridge", { r, n: nace(t, "Salmón") });
  }
  {
    const lista = conLista();
    lista.shopping_list_items = ["Yogur griego", "Lejía"].map((name, i) => ({ ...lista.shopping_list_items![0]!, id: uuid(52 + i), product_id: null, name }));
    const t = casa([], lista);
    const r = await checkoutAction();
    check("lo escrito en la lista", !r.error && nace(t, "Yogur griego") === "fridge fridge" && nace(t, "Lejía") === "other other", { r, p: t.products });
  }
  {
    const t = casa([]);
    const r = await alta({ name: "Croquetas", location: "" });
    check("y lo añadido a mano, que además lo dice", r.location === "freezer" && nace(t, "Croquetas") === "freezer freezer", { r, n: nace(t, "Croquetas") });
    const elegido = await alta({ name: "Merluza", location: "freezer" });
    check("si se elige otro, manda", elegido.location === "freezer" && nace(t, "Merluza") === "freezer freezer", { elegido, n: nace(t, "Merluza") });
  }
  {
    /** Tres frutas en la nevera de esa casa. */
    const fruta = (household_id: string) => {
      const products = ["Kiwis", "Peras", "Manzanas"].map((name, i): Fila => ({ ...producto(uuid(71 + i), name), household_id }));
      const filas = products.map((p, i) => pollo(uuid(81 + i), 1, { household_id, product_id: p.id }));
      return [filas, { products }] as const;
    };
    const nueva = { description: "Melocotones", productId: null };
    const [filas, tablas] = fruta("h1");
    const suya = await ticket(HOY, [...filas], nueva, tablas);
    check("si guarda la fruta en la nevera, la nueva también", nace(suya.t, "Melocotones") === "fridge fridge", nace(suya.t, "Melocotones"));
    const [ajenas, catalogo] = fruta("h2");
    const otra = await ticket(HOY, [...ajenas], nueva, catalogo);
    check("y lo que hace otra casa no cuenta", nace(otra.t, "Melocotones") === "pantry pantry", nace(otra.t, "Melocotones"));
  }

  console.log("\n«¿Cuánto queda?», en la ficha de Nivel");
  const cantidad = (t: Record<string, Fila[]>) => t.inventory_items?.[0]?.quantity;
  const movimientos = (t: Record<string, Fila[]>) =>
    (t.inventory_events ?? []).map((e) => `${e.kind} ${e.quantity}`).join(", ");
  {
    const t = casa([pollo(A, 6)]);
    const r = await ficha({ quantity: "3", levelPicked: "true" });
    check("el nivel elegido en la ficha es lo que se ha gastado, y se anota", !r.error && cantidad(t) === 3 && movimientos(t) === "consumed 3", { r, e: movimientos(t) });
    await ficha({ quantity: "2" });
    check("un número escrito a mano es una corrección, y no", cantidad(t) === 2 && movimientos(t) === "consumed 3", { q: cantidad(t), e: movimientos(t) });
  }
}
