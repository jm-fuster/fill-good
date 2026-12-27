/**
 * Leer un ticket y pedirle platos a la IA: `/api/tickets/[receiptId]` y
 * `/api/menus/generar/[requestId]`, y lo que guardan. Lo ejecuta
 * `npm run check:guardas`, que es quien sustituye Supabase y Clerk; la base con
 * memoria es la de `list-server.check.ts` y el Google, el de `write-steps.check.ts`.
 *
 * El modelo tarda hasta un minuto y en ese rato pasa de todo: se corta la conexión, la
 * misma petición llega dos veces, la otra persona cocina un plato o llena un hueco. Lo
 * que se vigila es que nada se haga dos veces, que no se pierda lo que hubiera antes y
 * que quien pregunta cómo va se entere bien. La otra mitad, lo que hace el móvil con
 * esas respuestas, está en `ask-ai.check.ts`.
 */
import { GET as miraMenu, POST as pideMenu } from "@/app/api/menus/generar/[requestId]/route";
import { GET as miraTicket, POST as mandaTicket } from "@/app/api/tickets/[receiptId]/route";
import type { MenuState } from "@/features/menus/actions";
import { confirmReceiptAction, type ScanState } from "@/features/receipts/actions";
import { getTicketBeingRead } from "@/features/receipts/queries";
import type { AiLook } from "@/lib/ask-ai";
import { getWeekDays, getWeekStart, shiftWeek } from "@/lib/dates";
import { enMemoria, uuid, type Fila } from "./list-server.check";
import { conClaveDeGoogle, google } from "./write-steps.check";

type Check = (nombre: string, condicion: boolean, extra?: unknown) => void;

const HOGAR = {
  user_id: "u1",
  role: "owner",
  joined_at: "2026-01-01T00:00:00Z",
  household: { id: "h1", name: "Casa", invite_code: "A", created_at: "2026-01-01T00:00:00Z" },
};
const hace = (segundos: number) => new Date(Date.now() - segundos * 1000).toISOString();

/** Una casa, con la cuenta de las peticiones de IA que se le apuntan. */
function casa(tablas: Record<string, Fila[]>) {
  let cuota = 0;
  const base = enMemoria(
    { household_members: [HOGAR], ...tablas },
    { record_ai_usage: () => void (cuota += 1) },
  );
  return {
    ...base,
    cuota: () => cuota,
    /** Lo que se ha escrito, en orden: «receipts insert, …». */
    orden: () => base.escrituras.map((e) => `${e.tabla} ${e.op}`).join(),
  };
}

/** Lee lo que diga una ruta, que puede venir en dos trozos. */
async function lee<T>(respuesta: Response) {
  return { status: respuesta.status, r: JSON.parse(await respuesta.text()) as T };
}

/** Un corte: se lee lo primero que dice la ruta y se deja de escuchar. */
async function corta(respuesta: Response) {
  const lector = respuesta.body!.getReader();
  const { value } = await lector.read();
  await lector.cancel();
  return new TextDecoder().decode(value);
}

/** Una pausa que se quita cuando se quiera, para mirar qué hay mientras la IA piensa. */
function pausa() {
  let sigue = () => {};
  const espera = new Promise<void>((ok) => {
    sigue = ok;
  });
  // Por si un caso falla antes de quitarla: que no se quede el proceso colgado.
  const tope = setTimeout(sigue, 3000);
  return { espera, sigue: () => (clearTimeout(tope), sigue()) };
}

async function hasta(cumple: () => boolean) {
  for (let i = 0; i < 200 && !cumple(); i += 1) {
    await new Promise((ok) => setTimeout(ok, 5));
  }
}

export const checkSlowAi = (check: Check) =>
  conClaveDeGoogle(async () => {
    const real = console.error;
    // Los fallos se provocan a propósito: su registro solo ensuciaría la salida.
    console.error = () => {};
    try {
      await tickets(check);
      await menus(check);
    } finally {
      console.error = real;
    }
  });

// ── Leer un ticket ──────────────────────────────────────────────────────────

const TICKET = uuid(51);
const linea = (description: string, total_price: number) => ({
  raw_text: description.toUpperCase(),
  description,
  quantity: 1,
  unit: "ud",
  is_weighted: false,
  total_price,
  unit_price: null,
  price_per_kg: null,
  is_discount: false,
  suggested_product_id: null,
  match_confidence: null,
});
const LEIDO = {
  store_name: "Mercadona",
  store_chain: "mercadona",
  purchase_date: null,
  total: 3.4,
  items: [linea("Leche", 1.2), linea("Pan", 2.2)],
  warnings: [],
};
const apuntado = (columnas: Fila = {}): Fila => ({
  id: TICKET,
  household_id: "h1",
  uploaded_by: "u1",
  status: "processing",
  store_name: null,
  created_at: hace(5),
  ...columnas,
});

async function tickets(check: Check): Promise<void> {
  const casaCon = (receipts: Fila[] = []) => casa({ receipts, receipt_items: [], products: [] });
  const params = (id: string) => ({ params: Promise.resolve({ receiptId: id }) });
  const manda = (id = TICKET, desde = "same-origin", bytes = [0xff, 0xd8, 0xff, 0xd9]) => {
    const body = new FormData();
    body.set("file", new File([new Uint8Array(bytes)], "ticket.jpg", { type: "image/jpeg" }));
    return mandaTicket(
      new Request(`http://app.prueba/api/tickets/${id}`, {
        method: "POST",
        headers: { "sec-fetch-site": desde },
        body,
      }),
      params(id),
    );
  };
  const lectura = async (...como: Parameters<typeof manda>) => lee<ScanState>(await manda(...como));
  const mira = async (id = TICKET) =>
    (await lee<AiLook<ScanState>>(await miraTicket(new Request("http://app.prueba"), params(id)))).r;

  console.log("\nLeer un ticket");
  {
    const base = casaCon();
    const { tablas, cuota, orden } = base;
    const antes = await mira();
    const pensando = pausa();
    google(LEIDO, () => pensando.espera);
    const respuesta = manda();
    await hasta(() => cuota() === 1);
    const durante = { fila: { ...tablas.receipts[0] }, mira: await mira(), mio: await getTicketBeingRead() };
    pensando.sigue();
    const { r } = await lee<ScanState>(await respuesta);
    check("de uno que no ha llegado se dice que nadie lo está leyendo", antes.working === false && !antes.done, antes);
    check("se apunta antes de leerlo, para que se pueda preguntar por él", durante.fila.id === TICKET && durante.fila.status === "processing" && durante.mira.working === true && !durante.mira.done, durante);
    check("y /escanear lo encuentra si se recarga a medias", durante.mio === TICKET, durante);
    check("al acabar queda pendiente de revisar, con sus líneas", r.receiptId === TICKET && r.store === "Mercadona" && tablas.receipts[0].status === "needs_review" && tablas.receipt_items.length === 2, { r, t: tablas.receipts });
    check("se da por leído lo último, cuando ya tiene las líneas", orden() === "receipts insert,receipt_items insert,receipts update", orden());
    const { done } = await mira();
    check("y a quien pregunte se le contesta lo mismo", JSON.stringify(done) === JSON.stringify(r), { done, r });
    check("ya no consta como leyéndose", (await getTicketBeingRead()) === null);
    check("con una sola petición de la cuota", cuota() === 1, cuota());
  }
  {
    const { tablas, cuota } = casaCon();
    const pensando = pausa();
    const llamadas = google(LEIDO, () => pensando.espera);
    const primera = lectura();
    await hasta(() => cuota() === 1);
    const segunda = await lectura();
    pensando.sigue();
    const { r } = await primera;
    check("si llega dos veces se lee una, y a la otra se le dice que espere", segunda.r.working === true && !segunda.r.error && r.receiptId === TICKET && tablas.receipts.length === 1 && tablas.receipt_items.length === 2, { r, segunda: segunda.r });
    const otra = await lectura();
    check("y si llega otra vez, ya leído, se contesta sin volver a leerlo", otra.r.receiptId === TICKET && tablas.receipt_items.length === 2, otra.r);
    check("todo con una sola petición a la IA", llamadas() === 1 && cuota() === 1, { llamadas: llamadas(), cuota: cuota() });
  }
  {
    // El móvil se bloquea, o cambia de wifi, con la IA todavía leyendo.
    const { tablas } = casaCon();
    const pensando = pausa();
    google(LEIDO, () => pensando.espera);
    const g = globalThis as { __checkDespues?: number };
    g.__checkDespues = 0;
    const primero = await corta(await manda());
    const encargado = g.__checkDespues;
    pensando.sigue();
    await hasta(() => tablas.receipts[0]?.status === "needs_review");
    check("dice que le ha llegado sin esperar a la IA", primero.trim() === "" && primero.length > 0, primero);
    check("y si la conexión se corta ahí, el ticket se guarda igual", tablas.receipts[0]?.status === "needs_review" && tablas.receipt_items.length === 2, tablas.receipts);
    check("porque acabarlo queda encargado aparte de contestar", encargado === 1, encargado);
  }
  {
    const { tablas } = casaCon();
    google(503);
    const { r } = await lectura();
    check("si la IA no puede, no queda un ticket a medias", (r.error ?? "").startsWith("No se pudo leer el ticket") && tablas.receipts.length === 0, { r, t: tablas.receipts });
    check("se ofrece repetirlo, porque la foto está bien", r.retry === true, r);
    check("y quien pregunte sabe que ya no se está leyendo", (await mira()).working === false);
    google(LEIDO);
    const bien = await lectura();
    check("repetirlo con el mismo id funciona", bien.r.receiptId === TICKET && tablas.receipts.length === 1, bien.r);
  }
  {
    const { tablas, averia } = casaCon();
    google(LEIDO);
    averia.tabla = "receipt_items";
    averia.op = "insert";
    const { r } = await lectura();
    check("si las líneas no se guardan, tampoco queda el ticket", r.retry === true && !!r.error && tablas.receipts.length === 0, { r, t: tablas.receipts });
  }
  {
    const { tablas, averia } = casaCon();
    google(LEIDO);
    averia.tabla = "receipts";
    averia.op = "update";
    const { r } = await lectura();
    check("ni quedan las líneas si lo que falla es el ticket", r.retry === true && !!r.error && tablas.receipts.length === 0 && tablas.receipt_items.length === 0, { r, t: tablas.receipts });
  }
  {
    // Quien lo leía murió a medias hace un rato y no pudo quitarlo.
    const { tablas } = casaCon([apuntado({ created_at: hace(200) })]);
    const viejo = { mira: await mira(), mio: await getTicketBeingRead() };
    google(LEIDO);
    const { r } = await lectura();
    check("uno que se quedó a medias no se espera para siempre", viejo.mira.working === false && viejo.mio === null, viejo);
    check("y se puede volver a mandar", r.receiptId === TICKET && tablas.receipts.length === 1 && tablas.receipts[0].status === "needs_review", { r, t: tablas.receipts });
  }
  {
    casaCon([apuntado({ uploaded_by: "u2" })]);
    check("el que está leyendo tu pareja no se abre en tu móvil", (await getTicketBeingRead()) === null);
  }
  {
    const suyo = apuntado({ household_id: "h2", status: "needs_review", store_name: "Suyo" });
    const { tablas, cuota } = casaCon([suyo]);
    const llamadas = google(LEIDO);
    const visto = await mira();
    const { r } = await lectura();
    check("del ticket de otra casa no se cuenta nada", visto.working === false && !visto.done && !JSON.stringify(r).includes("Suyo"), { visto, r });
    check("ni se toca, ni se gasta nada", !!r.error && tablas.receipts.length === 1 && tablas.receipts[0] === suyo && suyo.status === "needs_review" && llamadas() === 0 && cuota() === 0, { r, t: tablas.receipts });
  }
  {
    const { orden } = casaCon([apuntado()]);
    const r = await confirmReceiptAction({ receiptId: TICKET, storeName: null, purchaseDate: "2026-12-20", total: null, items: [] });
    check("uno a medio leer no se puede confirmar", (r.error ?? "").includes("todavía se está leyendo") && orden() === "", r);
  }
  {
    const { tablas, cuota } = casaCon();
    const llamadas = google(LEIDO);
    const g = globalThis as { __checkSinPermisoIA?: boolean };
    g.__checkSinPermisoIA = true;
    const sin = await lectura();
    g.__checkSinPermisoIA = undefined;
    check("sin permiso de IA no se manda nada: se pide el permiso", sin.r.needsAiConsent === true && tablas.receipts.length === 0, sin.r);
    const raro = await lectura(TICKET, "same-origin", [1, 2, 3, 4]);
    check("un archivo que no es una foto se rechaza, y repetirlo no se ofrece", !!raro.r.error && !raro.r.retry && tablas.receipts.length === 0, raro.r);
    const fuera = await manda(TICKET, "cross-site");
    check("desde otra web no se puede gastar la cuota de nadie", fuera.status === 403 && tablas.receipts.length === 0, fuera.status);
    check("ninguna de las tres llega a la IA", llamadas() === 0 && cuota() === 0, { llamadas: llamadas(), cuota: cuota() });
  }
}

// ── Pedir platos para el menú ───────────────────────────────────────────────

const PETICION = uuid(61);
const MENU = uuid(62);
const LENTEJAS = uuid(71);
const TORTILLA = uuid(72);
// La que viene: la de esta semana depende del día en que se pase esto.
const SEMANA = shiftWeek(getWeekStart(), 1);
const DIAS = getWeekDays(SEMANA);
const HUECOS = ["lunch", "dinner"];

const inventado = (recipe_name: string, columnas: Fila = {}) => ({
  recipe_name,
  saved_recipe_id: null,
  description: `Cómo es ${recipe_name}.`,
  ingredients: [{ name: "Arroz", quantity: 200, unit: "g" }],
  ...columnas,
});
/** Una semana entera, con un plato distinto en cada hueco: «Plato 0 lunch»… */
const SEMANA_IA = {
  days: DIAS.map((_, day_index) => ({
    day_index,
    meals: HUECOS.map((slot) => ({ slot, dishes: [inventado(`Plato ${day_index} ${slot}`)] })),
  })),
};

const guardada = (id: string, name: string, columnas: Fila = {}): Fila => ({
  id,
  household_id: "h1",
  name,
  is_saved: true,
  source: "manual",
  meal_types: [],
  seasons: ["all"],
  servings: 2,
  created_at: hace(9999),
  ...columnas,
});

const plato = (n: number, dia: number, slot: string, columnas: Fila = {}): Fila => ({
  id: uuid(n),
  menu_id: MENU,
  household_id: "h1",
  date: DIAS[dia],
  meal_slot: slot,
  position: 0,
  recipe_id: null,
  free_text: `Viejo ${n}`,
  cooked_at: null,
  skipped_at: null,
  skipped_reason: null,
  source: "ai",
  pinned: false,
  created_at: hace(9999),
  ...columnas,
});

async function menus(check: Check): Promise<void> {
  const casaCon = (platos: Fila[] = [], recetas: Fila[] = []) =>
    casa({
      weekly_menus: platos.length ? [{ id: MENU, household_id: "h1", week_start: SEMANA, generated_by: "ai" }] : [],
      menu_entries: platos,
      recipes: recetas,
      recipe_ingredients: [],
      household_menu_prefs: [
        { household_id: "h1", goal: "balanced", diet_style: "omnivore", avoid_text: null, servings: 2, plan_breakfast: false, checkin_enabled: true },
      ],
    });
  const params = (id: string) => ({ params: Promise.resolve({ requestId: id }) });
  const pide = (asked: unknown, { id = PETICION, desde = "same-origin" } = {}) =>
    pideMenu(
      new Request(`http://app.prueba/api/menus/generar/${id}`, {
        method: "POST",
        headers: { "sec-fetch-site": desde },
        body: JSON.stringify(asked),
      }),
      params(id),
    );
  const mira = async (id = PETICION) =>
    (await lee<AiLook<MenuState>>(await miraMenu(new Request("http://app.prueba"), params(id)))).r;
  const espera = async (asked: unknown) => (await lee<MenuState>(await pide(asked))).r;

  const semana = (mode: "fill" | "replace" = "fill") => ({ kind: "week", weekStart: SEMANA, mode });
  const hueco = { kind: "slot", weekStart: SEMANA, date: DIAS[3], slot: "dinner" };
  const nombres = (tablas: Record<string, Fila[]>) =>
    tablas.menu_entries.map(
      (e) => (tablas.recipes.find((r) => r.id === e.recipe_id)?.name ?? e.free_text) as string,
    );
  const efimeras = (tablas: Record<string, Fila[]>) => tablas.recipes.filter((r) => !r.is_saved);
  const foto = (tablas: Record<string, Fila[]>) => JSON.stringify([tablas.menu_entries, tablas.recipes]);

  console.log("\nPedirle a la IA la semana");
  {
    const { tablas, cuota, orden } = casaCon();
    const pensando = pausa();
    google(SEMANA_IA, () => pensando.espera);
    const respuesta = pide(semana());
    await hasta(() => cuota() === 1);
    const durante = { mira: await mira(), platos: tablas.menu_entries.length };
    pensando.sigue();
    const { r } = await lee<MenuState>(await respuesta);
    check("mientras la piensa no hay nada que dar", !durante.mira.done && durante.platos === 0, durante);
    check("se llenan los catorce huecos", r.ok === true && new Set(nombres(tablas)).size === 14, { r, n: nombres(tablas) });
    check("los inventados se guardan con sus ingredientes y fuera del recetario", efimeras(tablas).length === 14 && tablas.recipe_ingredients.length === 14, efimeras(tablas).length);
    check("los platos entran de una vez, y lo último es marcar la petición como hecha", orden() === "weekly_menus insert,recipes insert,recipe_ingredients insert,menu_entries insert,weekly_menus update,menu_entries update", orden());
    const { done } = await mira();
    check("y a quien pregunte por ella se le dice qué menú es", done?.ok === true && done.menuId === tablas.weekly_menus[0].id && done.menuId === r.menuId, { done, r });
    check("con una sola petición de la cuota", cuota() === 1, cuota());
  }
  {
    const { tablas } = casaCon();
    const pensando = pausa();
    google(SEMANA_IA, () => pensando.espera);
    await corta(await pide(semana()));
    pensando.sigue();
    await hasta(() => tablas.menu_entries.some((e) => e.id === PETICION));
    check("si la conexión se corta, la semana se guarda igual", tablas.menu_entries.length === 14 && !!(await mira()).done, tablas.menu_entries.length);
  }

  {
    // Una semana planeada con el pollo de hace un mes es una semana sin pollo.
    const { tablas } = casaCon();
    const enCasa = (n: number, name: string, dias: number): void => {
      (tablas.products ??= []).push({ id: uuid(n), household_id: "h1", name, normalized_name: name.toLowerCase(), default_unit: "ud", min_quantity: null, purchase_count: 1 });
      (tablas.inventory_items ??= []).push({ id: uuid(n), household_id: "h1", product_id: uuid(n), location: "fridge", quantity: 1, unit: "ud", expiry_date: null, use_soon: false, stocked_at: null, reviewed_at: null, updated_at: hace(dias * 86_400) });
    };
    enCasa(91, "Merluza", 0);
    enCasa(92, "Pechuga de pollo", 30);
    let pregunta = "";
    google(SEMANA_IA, (p) => (pregunta = p));
    const r = await espera(semana());
    check("la IA sabe lo que hay en casa, y no cuenta con lo que puede que ya no quede", r.ok === true && pregunta.includes("Merluza") && !pregunta.includes("Pechuga de pollo"), { r, merluza: pregunta.includes("Merluza") });
  }

  const DE_ANTES = () => [
    plato(81, 0, "lunch"),
    plato(82, 0, "dinner", { pinned: true }),
    plato(83, 1, "lunch", { source: "manual" }),
    plato(84, 1, "dinner", { cooked_at: DIAS[1] }),
  ];
  {
    const { tablas } = casaCon(DE_ANTES());
    google(SEMANA_IA);
    const r = await espera(semana());
    const n = nombres(tablas);
    check("completarla cambia lo que puso la IA y respeta lo fijado, lo puesto a mano y lo cocinado", r.ok === true && !n.includes("Viejo 81") && ["Viejo 82", "Viejo 83", "Viejo 84"].every((v) => n.includes(v)) && n.length === 14, n);
  }
  {
    const { tablas } = casaCon(DE_ANTES());
    google(SEMANA_IA);
    await espera(semana("replace"));
    const n = nombres(tablas);
    check("rehacerla entera solo respeta lo cocinado", ["Viejo 81", "Viejo 82", "Viejo 83"].every((v) => !n.includes(v)) && n.includes("Viejo 84") && n.length === 14, n);
  }
  for (const [tabla, op, que] of [
    ["recipes", "insert", "no entran los platos inventados"],
    ["recipe_ingredients", "insert", "no entran sus ingredientes"],
    ["menu_entries", "insert", "no entra la nueva"],
    ["menu_entries", "delete", "no sale la vieja"],
  ] as const) {
    const { tablas, averia } = casaCon(DE_ANTES());
    const antes = foto(tablas);
    google(SEMANA_IA);
    Object.assign(averia, { tabla, op, veces: 1 });
    const r = await espera(semana("replace"));
    check(`si ${que}, la semana se queda como estaba`, !!r.error && foto(tablas) === antes && !(await mira()).done, { r, n: nombres(tablas), e: efimeras(tablas).length });
  }
  {
    // Un minuto da para mucho: la otra persona llena un hueco y cocina un plato.
    const { tablas } = casaCon(DE_ANTES());
    google(SEMANA_IA, () => {
      tablas.menu_entries.push(plato(85, 4, "dinner", { source: "manual", free_text: "Pizza" }));
      Object.assign(tablas.menu_entries.find((e) => e.id === uuid(81))!, { cooked_at: DIAS[0] });
    });
    await espera(semana("replace"));
    const cena = tablas.menu_entries.filter((e) => e.date === DIAS[4] && e.meal_slot === "dinner");
    const n = nombres(tablas);
    check("lo que alguien ponga mientras tanto se queda, y sin nada al lado", cena.length === 1 && cena[0].free_text === "Pizza", cena);
    check("y lo que cocine, también", n.includes("Viejo 81") && !n.includes("Plato 0 lunch"), n);
  }
  {
    // Y el último momento posible: entre que entran los nuevos y salen los viejos.
    const { tablas, escrituras } = casaCon(DE_ANTES());
    const apunta = escrituras.push.bind(escrituras);
    escrituras.push = (e) => {
      if (e.tabla === "menu_entries" && e.op === "insert") {
        Object.assign(tablas.menu_entries.find((x) => x.id === uuid(81))!, { cooked_at: DIAS[0] });
      }
      return apunta(e);
    };
    google(SEMANA_IA);
    await espera(semana("replace"));
    check("aunque lo haga justo cuando se está guardando", nombres(tablas).includes("Viejo 81") && !nombres(tablas).includes("Viejo 82"), nombres(tablas));
  }
  {
    const llena = () => DIAS.flatMap((_, d) => HUECOS.map((s, i) => plato(100 + d * 2 + i, d, s, { source: "manual" })));
    const { tablas, cuota } = casaCon(llena());
    const llamadas = google(SEMANA_IA);
    const r = await espera(semana());
    check("sin huecos libres lo dice, sin llamar a la IA ni gastar cuota", r.already === true && !r.error && llamadas() === 0 && cuota() === 0, r);
    const otra = casaCon(llena().slice(1));
    google(SEMANA_IA, () => otra.tablas.menu_entries.push(llena()[0]));
    const s = await espera(semana());
    check("y si se llena mientras tanto, no se añade nada", s.already === true && otra.tablas.menu_entries.length === 14 && efimeras(otra.tablas).length === 0, s);
    check("el hueco libre que había era el único", tablas.menu_entries.length === 14, tablas.menu_entries.length);
  }
  {
    const largo = "Lentejas ".repeat(60);
    const { tablas } = casaCon();
    google({
      days: [
        {
          day_index: 0,
          meals: [
            { slot: "lunch", dishes: [inventado(largo, { ingredients: [{ name: largo.repeat(3), quantity: -3, unit: "g" }] })] },
            { slot: "dinner", dishes: [inventado("   "), inventado("Sopa")] },
          ],
        },
      ],
    });
    const r = await espera(semana());
    const [receta] = efimeras(tablas);
    const [ing] = tablas.recipe_ingredients;
    check("un nombre que no cabe en la base se recorta en vez de perder la semana", r.ok === true && String(receta.name).length <= 160 && String(ing.name).length <= 160, { r, n: String(receta?.name).length, i: String(ing?.name).length });
    check("una cantidad imposible se queda sin poner", ing.quantity === null, ing);
    check("y un plato sin nombre no se guarda", nombres(tablas).filter((n) => n.trim() === "").length === 0 && nombres(tablas).includes("Sopa"), nombres(tablas));
  }
  {
    // Las inventadas que ya no están en ningún menú se van; las de otra petición que
    // todavía no las ha colocado, no.
    const suelta = (id: string, segundos: number) => guardada(id, "Suelta", { is_saved: false, source: "ai", created_at: hace(segundos) });
    const { tablas } = casaCon([], [suelta(uuid(91), 3600), suelta(uuid(92), 20)]);
    google(SEMANA_IA);
    await espera(semana());
    const quedan = tablas.recipes.map((x) => x.id);
    check("al acabar se limpian las recetas que ya no usa nadie", !quedan.includes(uuid(91)), quedan.length);
    check("sin llevarse las que otra petición acaba de crear", quedan.includes(uuid(92)), quedan.length);
  }

  console.log("\nPedirle un plato, u otra idea");
  {
    const { tablas } = casaCon([plato(81, 3, "dinner")]);
    google(inventado("Sopa"));
    const antes = await mira();
    const r = await espera(hueco);
    const nuevo = tablas.menu_entries.find((e) => e.id === PETICION);
    check("el plato entra en su hueco, detrás del que hubiera", r.dish === "Sopa" && nuevo?.date === DIAS[3] && nuevo.meal_slot === "dinner" && nuevo.position === 1, { r, nuevo });
    const { done } = await mira();
    check("y con él ya puesto se puede preguntar cuál es", !antes.done && done?.dish === "Sopa" && done.menuId === MENU, { antes, done });
  }
  {
    const { tablas, averia } = casaCon([plato(81, 3, "dinner")]);
    google(inventado("Sopa"));
    Object.assign(averia, { tabla: "menu_entries", op: "insert" });
    const r = await espera(hueco);
    check("si no entra, no queda su receta suelta", (r.error ?? "").startsWith("No se pudo generar la cena del jueves") && tablas.recipes.length === 0, { r, x: tablas.recipes });
  }
  const recetario = () => [guardada(LENTEJAS, "Lentejas"), guardada(TORTILLA, "Tortilla")];
  const lentejas = () => plato(81, 3, "dinner", { recipe_id: LENTEJAS, free_text: null });
  const otraIdea = { kind: "dish", entryId: uuid(81) };
  {
    const { tablas } = casaCon([lentejas()], recetario());
    google(inventado("Sopa"));
    const r = await espera(otraIdea);
    const [e] = tablas.menu_entries;
    check("«Otra idea» cambia el plato en su sitio", r.dish === "Sopa" && tablas.menu_entries.length === 1 && e.date === DIAS[3] && e.position === 0 && nombres(tablas).join() === "Sopa", { r, e });
    check("y se sabe por el id de la petición", (await mira()).done?.dish === "Sopa" && (await mira(uuid(81))).done === undefined);
  }
  for (const [que, mientras] of [
    ["lo cocinan", (e: Fila) => Object.assign(e, { cooked_at: DIAS[3] })],
    ["lo cambian a mano por otro", (e: Fila) => Object.assign(e, { recipe_id: TORTILLA })],
    ["lo cambian por un texto", (e: Fila) => Object.assign(e, { recipe_id: null, free_text: "Pizza" })],
  ] as const) {
    const { tablas } = casaCon([lentejas()], recetario());
    google(inventado("Sopa"), () => mientras(tablas.menu_entries[0]));
    const r = await espera(otraIdea);
    const [e] = tablas.menu_entries;
    check(`si mientras tanto ${que}, no se toca, y hay que releer la semana`, (r.error ?? "").startsWith("No se ha tocado «Lentejas»") && r.outdated === true && e.id === uuid(81) && nombres(tablas).join() !== "Sopa" && efimeras(tablas).length === 0, { r, e });
  }
  {
    const { tablas } = casaCon([plato(81, 3, "dinner", { free_text: "Pizza" })]);
    google(inventado("Sopa"), () => Object.assign(tablas.menu_entries[0], { free_text: "Pasta" }));
    const r = await espera(otraIdea);
    check("ni si era un texto y escriben otro", (r.error ?? "").startsWith("No se ha tocado «Pizza»") && nombres(tablas).join() === "Pasta", { r, n: nombres(tablas) });
  }
  {
    const { tablas } = casaCon([lentejas()], recetario());
    google(inventado("Sopa"), () => tablas.menu_entries.splice(0));
    const r = await espera(otraIdea);
    check("si lo quitan, tampoco vuelve", (r.error ?? "").startsWith("No se ha tocado «Lentejas»") && r.outdated === true && tablas.menu_entries.length === 0 && efimeras(tablas).length === 0, r);
    const llamadas = google(inventado("Sopa"));
    const s = await espera(otraIdea);
    check("y si ya no estaba al pedirlo, no se llama a la IA", (s.error ?? "").includes("ya no está en el menú") && s.outdated === true && llamadas() === 0, s);
  }

  console.log("\nQuién puede pedirlo");
  {
    const { tablas, cuota, orden } = casaCon();
    const llamadas = google(SEMANA_IA);
    const g = globalThis as { __checkSinPermisoIA?: boolean };
    g.__checkSinPermisoIA = true;
    const sin = [await espera(semana()), await espera(hueco)];
    g.__checkSinPermisoIA = undefined;
    check("sin permiso de IA no se manda nada: se pide el permiso", sin.every((r) => r.needsAiConsent === true), sin);
    const fuera = await pide(semana(), { desde: "cross-site" });
    check("desde otra web, no", fuera.status === 403, fuera.status);
    const malas = await Promise.all([
      pide(semana(), { id: "x" }),
      pide({ kind: "week", weekStart: "ayer", mode: "fill" }),
      pide(null),
    ]);
    check("ni con un id o unos datos que no valen", malas.every((m) => m.status === 400), malas.map((m) => m.status));
    check("y en ningún caso se escribe ni se gasta nada", llamadas() === 0 && cuota() === 0 && orden() === "" && tablas.weekly_menus.length === 0, { orden: orden(), cuota: cuota() });
  }
  {
    const ajeno = { ...plato(81, 3, "dinner"), id: PETICION, household_id: "h2" };
    casaCon([ajeno]);
    check("del plato de otra casa no se cuenta nada", !(await mira()).done);
  }
}
