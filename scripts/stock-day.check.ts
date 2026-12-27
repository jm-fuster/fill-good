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
 * Van también las tres puertas por las que entra una compra —el ticket, finalizar la
 * lista y el alta a mano— cuando lo que había ya no podía quedar o se cuenta en otra
 * unidad, y el descuento al cocinar, que es por donde sale: las reglas son de
 * `check:repaso` y `check:cocinado`, y aquí se mira que las cuatro las cumplan. Y lo que
 * se elige en «¿Cuánto queda?», en la ficha de Nivel: se anota como gastado, y un número
 * escrito a mano en la misma ficha no.
 */
import {
  addInventoryAction,
  addStarterItemsAction,
  changeInventoryQuantityAction,
  mergeInventoryRowsAction,
  saveExpiryReviewAction,
  updateInventoryAction,
} from "@/features/inventory/actions";
import {
  computeCookedDeductionsAction,
  confirmCookedDeductionsAction,
} from "@/features/menus/actions";
import { confirmReceiptAction } from "@/features/receipts/actions";
import { checkoutAction } from "@/features/shopping-list/actions";
import { shiftDays, startOfDayInSpain, todayLocalISO } from "@/lib/dates";
import { normalizeName } from "@/lib/normalize";
import { enMemoria, uuid, type Fila } from "./list-server.check";

type Check = (nombre: string, condicion: boolean, extra?: unknown) => void;

const HOY = todayLocalISO();
const dia = (n: number) => shiftDays(HOY, n);
const haceMinutos = (n: number) => new Date(Date.now() - n * 60_000).toISOString();

/** A media mañana de hace `n` días. */
const visto = (n: number) => `${dia(-n)}T10:00:00.000Z`;

const POLLO = uuid(21);
const ARROZ = uuid(22);
const TOMATES = uuid(23);
const RAPE = uuid(24);
const HUEVOS = uuid(25);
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
      products: [
        producto(POLLO, "Pollo"),
        producto(ARROZ, "Arroz"),
        producto(TOMATES, "Tomates"),
        producto(RAPE, "Rape"),
        producto(HUEVOS, "Huevos"),
      ],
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
  const ticket = async (comprado: string, filas: Fila[], linea: Fila = {}, tablas: Record<string, Fila[]> = {}, rotulo = "POLLO") => {
    const t = casa(filas, {
      ...tablas,
      receipts: [{ id: uuid(61), household_id: "h1", status: "needs_review", store_chain: null, purchased_at: comprado, raw_extraction: null, created_at: haceMinutos(5) }],
      receipt_items: [{ id: uuid(62), receipt_id: uuid(61), raw_text: rotulo, added_to_inventory: false, total_price: 5 }],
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

  const movimientos = (t: Record<string, Fila[]>) =>
    (t.inventory_events ?? []).map((e) => `${e.kind} ${e.quantity}`).join(", ");

  console.log("\nAl comprar más, lo que ya no podía quedar no se suma");
  {
    // Pollo de hace cinco días en la nevera, que aguanta dos.
    const viejo = (columnas: Fila = {}) => pollo(A, 3, { updated_at: visto(5), ...columnas });
    /** El movimiento de lo que se da por gastado es de antes de la compra. */
    const antesDe = (t: Record<string, Fila[]>, comprado: string) =>
      (t.inventory_events ?? [])
        .filter((e) => e.kind === "consumed")
        .every((e) => String(e.created_at) < startOfDayInSpain(comprado));
    const anotado = (t: Record<string, Fila[]>, comprado = HOY) =>
      movimientos(t).split(", ").sort().join() === "consumed 3,restocked 1" && antesDe(t, comprado);

    const { r, t } = await ticket(HOY, [viejo()]);
    check("con el ticket entra solo lo nuevo, sin la fecha de lo de antes", !r.error && queda(t) === NUEVO(1), { r, f: queda(t) });
    check("se dice, y queda anotado como gastado antes de comprar", r.usedUp?.join() === "Pollo" && anotado(t), { u: r.usedUp, e: t.inventory_events });

    const lista = casa([viejo()], conLista());
    const c = await checkoutAction();
    check("al finalizar la lista, igual", !c.error && queda(lista) === NUEVO(1) && c.usedUp?.join() === "Pollo" && anotado(lista), { c, f: queda(lista), e: lista.inventory_events });

    const mano = casa([viejo()]);
    const a = await alta();
    check("y a mano", queda(mano) === NUEVO(2) && a.usedUp === true && a.due === "Aguanta unos 2 días", { a, f: queda(mano) });

    const atrasado = await ticket(dia(-4), [viejo()]);
    check("un ticket de cuando aún quedaba sí se suma", atrasado.t.inventory_items?.[0]?.quantity === 4 && atrasado.r.usedUp?.length === 0, { r: atrasado.r, f: queda(atrasado.t) });
    const conFecha = await ticket(HOY, [viejo({ expiry_date: dia(3) })]);
    check("y con la fecha del envase por delante, también", conFecha.t.inventory_items?.[0]?.quantity === 4, queda(conFecha.t));
    const mirado = await ticket(HOY, [viejo({ reviewed_at: visto(1) })]);
    check("y si alguien dijo ayer que seguía ahí", mirado.t.inventory_items?.[0]?.quantity === 4, queda(mirado.t));
    const dosVeces = conLista();
    dosVeces.shopping_list_items!.push({ ...dosVeces.shopping_list_items![0]!, id: uuid(52) });
    const doble = casa([viejo()], dosVeces);
    const d = await checkoutAction();
    check(
      "apuntado dos veces, la segunda no da por gastada la primera",
      doble.inventory_items?.[0]?.quantity === 2 && d.usedUp?.join() === "Pollo",
      { d, f: queda(doble), e: movimientos(doble) },
    );
    const vacio = await ticket(HOY, [viejo({ quantity: 0 })]);
    check("y de lo que ya estaba a cero no hay nada que decir", vacio.r.usedUp?.length === 0 && movimientos(vacio.t) === "restocked 1", { r: vacio.r, e: movimientos(vacio.t) });
  }

  console.log("\nLo comprado se suma en la unidad de casa");
  {
    const tomates = (quantity: number, unit = "ud") => pollo(A, quantity, { product_id: TOMATES, unit, expiry_date: null, use_soon: false, updated_at: visto(0) });
    const kilo = { description: "Tomate rama", productId: TOMATES, quantity: 1.2, unit: "kg" };
    const fila = (t: Record<string, Fila[]>) => `${t.inventory_items?.[0]?.quantity} ${t.inventory_items?.[0]?.unit}`;
    const { r, t } = await ticket(HOY, [tomates(3)], kilo);
    check("1,2 kg de tomates a los tres que había", !r.error && fila(t) === "11 ud" && movimientos(t) === "restocked 8", { r, f: fila(t), e: movimientos(t) });
    const alPeso = casa([tomates(1, "kg")]);
    const a = await alta({ name: "Tomates", quantity: "2" });
    check("dos a mano, si están en kilos", !a.error && fila(alPeso) === "1.3 kg", { a, f: fila(alPeso) });
    /** Un litro de algo en casa y una botella más, con lo que ponga el ticket. */
    const botella = (name: string, rotulo: string) =>
      ticket(HOY, [{ ...tomates(1, "l"), product_id: ARROZ }], { productId: ARROZ, description: name }, { products: [producto(ARROZ, name)] }, rotulo);
    const bebida = await botella("Bebida de arroz", "BEB ARROZ");
    check("y lo que trae el envase, por lo que suele traer", fila(bebida.t) === "2 l", { r: bebida.r, f: fila(bebida.t) });
    const garrafa = await botella("Aceite de oliva", "ACEITE OLIVA 3L");
    check("salvo que el ticket diga cuánto", fila(garrafa.t) === "4 l", { r: garrafa.r, f: fila(garrafa.t) });

    const rape = (quantity: number) => pollo(A, quantity, { product_id: RAPE, updated_at: visto(0) });
    const unKilo = { description: "Rape", productId: RAPE, quantity: 1, unit: "kg" };
    const noCabe = await ticket(HOY, [rape(2)], unKilo);
    check("sin saber cuánto pesa no se toca, y se dice", fila(noCabe.t) === "2 ud" && /no lo hemos sumado/.test(noCabe.r.warnings?.[0] ?? "") && movimientos(noCabe.t) === "", { r: noCabe.r, f: fila(noCabe.t) });
    const vacio = await ticket(HOY, [rape(0)], unKilo);
    check("si no quedaba nada, se queda en la unidad de lo comprado", fila(vacio.t) === "1 kg" && movimientos(vacio.t) === "restocked 1", { r: vacio.r, f: fila(vacio.t) });

    // Las otras dos puertas. En la lista, un producto puede estar enlazado o solo escrito.
    const apuntado = (product_id: string | null, name: string, quantity: number) => {
      const lista = conLista();
      Object.assign(lista.shopping_list_items![0]!, { product_id, name, quantity, unit: "kg" });
      return lista;
    };
    const mano = casa([rape(0)]);
    await alta({ name: "Rape", quantity: "1", unit: "kg" });
    const lista = casa([rape(0)], apuntado(RAPE, "Rape", 1));
    await checkoutAction();
    check("también a mano y al finalizar la lista", fila(mano) === "1 kg" && fila(lista) === "1 kg", [fila(mano), fila(lista)]);
    for (const [id, como] of [[TOMATES, "enlazados"], [null, "solo escritos"]] as const) {
      const t = casa([tomates(3)], apuntado(id, "Tomates", 1.2));
      const c = await checkoutAction();
      check(`1,2 kg de tomates en la lista, ${como}, son otros ocho`, !c.error && fila(t) === "11 ud", { c, f: fila(t) });
    }

    // Y al cocinar salen con la misma cuenta, en lo que se propone y en lo que se resta.
    const RECETA = uuid(91);
    const cocina = casa([tomates(1, "kg")], {
      recipe_ingredients: [{ id: uuid(92), household_id: "h1", recipe_id: RECETA, name: "Tomates", quantity: 2, unit: "ud", product_id: TOMATES }],
    });
    const { deductions: [propuesto] = [] } = await computeCookedDeductionsAction(RECETA);
    check("dos tomates de un kilo: se proponen", propuesto?.deductible === true && propuesto.suggestedQty === 2 && propuesto.conversion?.stockUnit === "kg", propuesto);
    const gastado = await confirmCookedDeductionsAction([{ productId: TOMATES, unit: "ud", quantity: 2 }]);
    check("y salen 300 g", gastado.deducted === 1 && fila(cocina) === "0.7 kg" && movimientos(cocina) === "consumed 0.3", { gastado, f: fila(cocina), e: movimientos(cocina) });
  }
  {
    const t = casa([]);
    await addStarterItemsAction([HUEVOS, POLLO]);
    const entra = t.inventory_items?.map((f) => f.quantity).join();
    check("lo que ya había en casa entra con lo habitual: seis huevos, un pollo", entra === "1,6" || entra === "6,1", entra);
  }

  console.log("\n«¿Cuánto queda?», en la ficha de Nivel");
  const cantidad = (t: Record<string, Fila[]>) => t.inventory_items?.[0]?.quantity;
  {
    const t = casa([pollo(A, 6)]);
    const r = await ficha({ quantity: "3", levelPicked: "true" });
    check("el nivel elegido en la ficha es lo que se ha gastado, y se anota", !r.error && cantidad(t) === 3 && movimientos(t) === "consumed 3", { r, e: movimientos(t) });
    await ficha({ quantity: "2" });
    check("un número escrito a mano es una corrección, y no", cantidad(t) === 2 && movimientos(t) === "consumed 3", { q: cantidad(t), e: movimientos(t) });
  }
}
