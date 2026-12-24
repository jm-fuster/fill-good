/**
 * Comprobaciones de las guardas de las Server Actions que escriben los datos más
 * frágiles: las del menú y el descarte de tickets. Lo ejecuta
 * `npm run check:guardas` (ver `scripts/check-guards.mjs`, que lo empaqueta con
 * esbuild y sustituye Supabase, Clerk y las dos puertas de Next).
 *
 * Ejecuta las Server Actions REALES contra un cliente de Supabase falso, así que
 * no toca ninguna base ni necesita credenciales. Existe porque los cuatro fallos
 * de agosto de 2026 en `/menus` tenían todos la misma víctima y ningún check la
 * defendía: el par `menu_entries.recipe_id + cooked_at`, que es el ÚNICO sitio
 * donde vive la prueba de qué cocinó el hogar. De ahí salen `timesCooked` y
 * `lastCookedAt` (`getRecipeSignals`, lo que evita que el generador repita lo de
 * la semana pasada), el coste de la semana, los ingredientes de «añadir a la
 * lista lo que falte» y el descuento de la despensa al cocinar. Los cuatro
 * fallos fueron el mismo patrón: una regla razonada en una action y ausente en
 * su hermana.
 *
 * Lo que se fija aquí, y por qué no lo ve el compilador: las guardas son ramas
 * que devuelven un error, así que quitarlas no cambia ningún tipo. Lo que cambia
 * es lo que se ESCRIBE, y de eso solo se entera quien mire las escrituras. Por
 * eso cada caso comprueba dos cosas: el error que se devuelve y qué se ha tocado.
 *
 * El descarte de tickets vive aquí por ser de la misma familia con otra cara: ahí
 * la guarda existía —el borrado se filtra por `status`— y lo que faltaba era
 * CONTARLO, porque un borrado que no encuentra fila no es un error para Supabase
 * y la action devolvía «ok» sobre un ticket que seguía existiendo.
 *
 * El campo de `/lista` está aquí por lo mismo visto desde el otro lado: pinta la
 * fila antes de que conteste el servidor, así que la decisión vive en dos sitios.
 * Se comparan las dos, y no cada una con su número esperado.
 *
 * Lo que NO cubre: el cliente falso entiende `.eq()`/`.is()`/`.gte()` sobre
 * listas y da una fila única por tabla para `maybeSingle()` (que puede
 * depender de los filtros: así se prueba copiar la semana, que lee dos menús
 * distintos de la misma tabla), pero no es un motor de SQL. No se prueba el
 * reparto FIFO, ni la carrera de «Otra idea» (su escritura va detrás de la
 * IA), ni nada que dependa de lo que devolvería Postgres de verdad. Se prueban
 * las DECISIONES de las actions.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import {
  computeMissingForMenuAction,
  copyPreviousWeekAction,
  duplicateMenuEntryAction,
  generateMenuAction,
  generateSlotEntryAction,
  moveMenuEntryAction,
  removeMenuEntryAction,
  rerollMenuEntryAction,
  toggleEntryCookedAction,
  toggleEntryPinnedAction,
  toggleEntrySkippedAction,
  updateMenuEntryAction,
} from "@/features/menus/actions";
import { PLACEHOLDER_DISH_TEXT } from "@/features/menus/rules";
import { deleteReceiptAction, scanReceiptAction } from "@/features/receipts/actions";
import { generateRecipeDetailsAction } from "@/features/recipes/actions";
import { addListItemsAction } from "@/features/shopping-list/actions";
import {
  runAddAction,
  type AddInput,
} from "@/features/shopping-list/components/add-item";
import type { CatalogProduct, ListItem } from "@/features/shopping-list/queries";
import {
  findInCatalog,
  joinsExistingRow,
  optimisticItem,
  readListEntry,
} from "@/features/shopping-list/quick-add";
import {
  getWeekDays,
  getWeekStart,
  shiftWeek,
  todayLocalISO,
} from "@/lib/dates";
import { normalizeName } from "@/lib/normalize";
import type { Database } from "@/lib/supabase/types";

let fallos = 0;
function check(nombre: string, condicion: boolean, extra?: unknown) {
  if (condicion) {
    console.log(`  ok    ${nombre}`);
  } else {
    fallos += 1;
    console.log(
      `  FALLO ${nombre}`,
      extra === undefined ? "" : JSON.stringify(extra),
    );
  }
}

// ---------------------------------------------------------------------------
// Cliente falso
// ---------------------------------------------------------------------------

/**
 * `single` puede ser una FUNCIÓN de los filtros `.eq()`/`.is()` de la cadena
 * (`{ columna: valor }`), para las actions que leen la misma tabla dos veces
 * esperando filas distintas: copiar la semana busca el menú de la semana
 * anterior y el de la de destino en `weekly_menus`, y con una fila fija las
 * dos lecturas devolvían el mismo menú y el camino bueno no se podía probar.
 */
type TableData = {
  single?: unknown | ((filtros: Record<string, unknown>) => unknown);
  list?: unknown[];
};
type Escritura = { tabla: string; op: string; datos: Record<string, unknown> };

/**
 * Cada tabla declara qué devuelve como fila única y como lista; toda escritura
 * se apunta y dice que ha ido bien. De los filtros solo entiende `.eq()` y
 * `.is()`, y solo cuando la columna existe en la fila de prueba: lo mismo que
 * hace el cliente falso de `check:alexa`, y por la misma razón —lo que se prueba
 * son las decisiones del código, no SQL—.
 *
 * `rpc` está aparte porque no es una tabla y porque es la palanca del caso más
 * fino de este check: `enforceAiRateLimit` llama a `record_ai_usage`, así que
 * decir «rate_limited» aquí permite comprobar el ORDEN entre la guarda y el
 * límite sin llamar nunca a la IA.
 */
function fake(
  tables: Record<string, TableData>,
  opciones: { rateLimited?: boolean } = {},
): SupabaseClient<Database> {
  const escrituras: Escritura[] = [];
  const from = (table: string): unknown => {
    const filtros: [string, unknown][] = [];
    const negados: [string, unknown][] = [];
    /** `.gte()`: «de hoy en adelante», que es como se acotan los días vividos. */
    const desde: [string, unknown][] = [];
    /** ¿Esta cadena escribe? Cambia qué significa lo que devuelve el `then`. */
    let escribe = false;
    const alcanza = (row: unknown) => {
      const fila = row as Record<string, unknown>;
      const pasa = ([columna, valor]: [string, unknown]) =>
        !(columna in fila) || fila[columna] === valor;
      const llega = ([columna, valor]: [string, unknown]) =>
        !(columna in fila) || String(fila[columna]) >= String(valor);
      return filtros.every(pasa) && !negados.some(pasa) && desde.every(llega);
    };
    /** La fila única del caso, resuelta con los filtros si es una función. */
    const unica = () => {
      const s = tables[table]?.single;
      return typeof s === "function"
        ? (s(Object.fromEntries(filtros)) ?? null)
        : (s ?? null);
    };
    const rows = () => (tables[table]?.list ?? []).filter(alcanza);
    /**
     * Lo que resuelve la cadena. En una LECTURA son las filas que pasan el
     * filtro; en una ESCRITURA es su `returning`, o sea las filas que el update
     * o el delete han tocado de verdad.
     *
     * Esa distinción es lo que permite comprobar las guardas de «cero filas»:
     * una action que pide `.select("id")` después de escribir lo hace justo para
     * saber si encontró algo, y un falso que siempre devolviera lista vacía
     * haría fallar el camino bueno, mientras que uno que devolviera siempre una
     * fila aprobaría la guarda sin que existiera. Cuando el caso solo declara
     * `single` (lo normal: es la fila que la action lee antes de escribir), esa
     * es la fila candidata a resultar afectada.
     */
    const resultado = () => {
      if (!escribe) return rows();
      if (tables[table]?.list) return rows();
      const fila = unica();
      return fila !== null && alcanza(fila) ? [fila] : [];
    };
    const chain: unknown = new Proxy(
      {},
      {
        get(_target, prop) {
          if (prop === "then") {
            return (resolve: (value: unknown) => void) =>
              resolve({ data: resultado(), error: null });
          }
          if (prop === "maybeSingle" || prop === "single") {
            return () =>
              Promise.resolve({ data: unica(), error: null });
          }
          if (prop === "eq" || prop === "is") {
            return (columna: string, valor: unknown) => {
              filtros.push([columna, valor]);
              return chain;
            };
          }
          // `.neq` se entiende para no aprobar por accidente: un filtro que el
          // falso ignorase dejaría pasar filas que en la base quedan fuera.
          if (prop === "gte") {
            return (columna: string, valor: unknown) => {
              desde.push([columna, valor]);
              return chain;
            };
          }
          if (prop === "neq") {
            return (columna: string, valor: unknown) => {
              negados.push([columna, valor]);
              return chain;
            };
          }
          if (prop === "insert" || prop === "update" || prop === "delete") {
            return (datos?: Record<string, unknown>) => {
              escribe = true;
              escrituras.push({ tabla: table, op: prop, datos: datos ?? {} });
              return chain;
            };
          }
          return () => chain;
        },
      },
    );
    return chain;
  };
  const rpc = async () => ({
    data: null,
    error: opciones.rateLimited ? { message: "rate_limited" } : null,
  });
  return { from, rpc, escrituras } as unknown as SupabaseClient<Database>;
}

function escriturasEn(
  cliente: SupabaseClient<Database>,
  tabla: string,
): Escritura[] {
  return (
    cliente as unknown as { escrituras: Escritura[] }
  ).escrituras.filter((e) => e.tabla === tabla);
}

/** Monta el cliente del caso y lo deja donde lo lee el sustituto de Supabase. */
function usar(
  tables: Record<string, TableData>,
  opciones: { rateLimited?: boolean } = {},
): SupabaseClient<Database> {
  const cliente = fake(
    {
      // El hogar del que todo cuelga. `getCurrentHousehold` corre de verdad: lee
      // esta membresía y, sin cookie de hogar activo, se queda con la única.
      household_members: {
        list: [
          {
            user_id: "u1",
            role: "owner",
            joined_at: "2026-01-01T00:00:00Z",
            household: {
              id: "h1",
              name: "Casa de prueba",
              invite_code: "ABC123",
              created_at: "2026-01-01T00:00:00Z",
              monthly_budget: 400,
            },
          },
        ],
      },
      ...tables,
    },
    opciones,
  );
  (globalThis as { __fakeSupabase?: unknown }).__fakeSupabase = cliente;
  return cliente;
}

// ---------------------------------------------------------------------------
// Fechas: relativas a hoy, para que el check no caduque
// ---------------------------------------------------------------------------

const SEMANA = getWeekStart();
/** Dos semanas atrás: entera en el pasado sea hoy el día que sea. */
const SEMANA_PASADA = shiftWeek(SEMANA, -2);
const DIA_DE_ESTA_SEMANA = getWeekDays(SEMANA)[3]!;
const DIA_DE_OTRA_SEMANA = getWeekDays(shiftWeek(SEMANA, 1))[0]!;

/*
  Id de entrada con forma de UUID de verdad, y no un «e1»: `updateMenuEntryAction`
  valida con zod antes de nada, así que con un id inventado devolvía «Invalid
  UUID» y los casos que esperaban CERO escrituras pasaban por la razón
  equivocada. Es la trampa de siempre al mirar escrituras: aprobar por un fallo
  anterior. Por eso, ahí donde se espera una escritura, se comprueba también que
  no haya error.
*/
const ENTRADA_ID = "11111111-1111-4111-8111-111111111111";
/** Id de ticket, por el mismo motivo que `ENTRADA_ID`. */
const TICKET_ID = "22222222-2222-4222-8222-222222222222";

const RESUELTO = "Ese plato ya está resuelto: para cambiarlo, deshaz la marca.";
const LIMITE =
  "Has generado menús muchas veces en la última hora. Prueba de nuevo dentro de unos minutos.";

console.log("\nGuardas de las acciones del menú\n");

// ---------------------------------------------------------------------------
// 1. Copiar la semana anterior sobre una semana ya pasada
// ---------------------------------------------------------------------------

console.log("copyPreviousWeekAction");
{
  const cliente = usar({
    weekly_menus: { single: { id: "m-prev" } },
    menu_entries: { list: [{ menu_id: "m-prev", date: SEMANA_PASADA }] },
  });
  const r = await copyPreviousWeekAction(SEMANA_PASADA);

  check("una semana entera pasada se rechaza", Boolean(r.error), r);
  check(
    "y lo dice por lo que es, no por otra cosa",
    (r.error ?? "").includes("ya ha pasado"),
    r,
  );
  /*
    Cero escrituras es LA aserción: sembrar platos en días ya vividos creaba
    entradas sin `cooked_at` que el repaso preguntaba una a una sin que nadie las
    hubiera planificado.
  */
  check(
    "no siembra ni un plato en días ya vividos",
    escriturasEn(cliente, "menu_entries").length === 0,
    escriturasEn(cliente, "menu_entries"),
  );
  /*
    Y ni siquiera crea el menú de esa semana: la guarda va ANTES de `ensureMenu`.
    Si se colara detrás, quedaría una fila de `weekly_menus` vacía por cada vez
    que alguien lo intenta.
  */
  check(
    "ni crea el menú de esa semana",
    escriturasEn(cliente, "weekly_menus").length === 0,
    escriturasEn(cliente, "weekly_menus"),
  );
}

// ---------------------------------------------------------------------------
// 2. «Otra idea» sobre un plato ya resuelto
// ---------------------------------------------------------------------------

console.log("\nrerollMenuEntryAction");

/** Entrada tal como la lee el reroll, con su semana embebida. */
function entrada(extra: Record<string, unknown>) {
  return {
    single: {
      menu_id: "m1",
      // Un día que siempre está por llegar: los casos de esta sección hablan de
      // la marca, no del día (el del día vivido va en la sección 7).
      date: DIA_DE_OTRA_SEMANA,
      meal_slot: "dinner",
      cooked_at: null,
      skipped_at: null,
      menu: { week_start: SEMANA },
      ...extra,
    },
  };
}

{
  const cliente = usar({ menu_entries: entrada({ cooked_at: SEMANA }) });
  const r = await rerollMenuEntryAction(ENTRADA_ID);
  check("un plato cocinado no se cambia por otra idea", r.error === RESUELTO, r);
  check(
    "y no se toca la entrada",
    escriturasEn(cliente, "menu_entries").length === 0,
  );
}

{
  const cliente = usar({ menu_entries: entrada({ skipped_at: SEMANA }) });
  const r = await rerollMenuEntryAction(ENTRADA_ID);
  check("un plato marcado «no se hizo» tampoco", r.error === RESUELTO, r);
  check(
    "y tampoco se toca",
    escriturasEn(cliente, "menu_entries").length === 0,
  );
}

/*
  El orden importa y es lo que fija este par: la guarda va antes del rate limit,
  así que negar un reroll no gasta cuota de IA. Con el contador diciendo
  «rate_limited» en los dos casos, el error delata quién habló primero.
*/
{
  usar({ menu_entries: entrada({ cooked_at: SEMANA }) }, { rateLimited: true });
  const r = await rerollMenuEntryAction(ENTRADA_ID);
  check("la guarda habla ANTES del rate limit (no gasta cuota)", r.error === RESUELTO, r);
}

{
  usar({ menu_entries: entrada({}) }, { rateLimited: true });
  const r = await rerollMenuEntryAction(ENTRADA_ID);
  check(
    "y un plato sin resolver la pasa (llega al rate limit)",
    r.error === LIMITE,
    r,
  );
}

// ---------------------------------------------------------------------------
// 3. Guardar el texto de un plato enlazado a una receta
// ---------------------------------------------------------------------------

console.log("\nupdateMenuEntryAction");

const ENLAZADO = { single: { recipe: { name: "Gazpacho" } } };

{
  const cliente = usar({ menu_entries: ENLAZADO });
  const r = await updateMenuEntryAction(ENTRADA_ID, "Gazpacho");
  check("guardar el MISMO nombre no escribe nada", !r.error, r);
  /*
    Lo que se protege: el update pone `recipe_id` a null a propósito (editar
    desvincula), y el panel llega con el nombre de la receta ya escrito. Sin esta
    rama, abrir el panel y pulsar «Guardar» desvinculaba la receta sin que nadie
    hubiera cambiado nada, y con ella se iban coste, ingredientes y señales.
  */
  check(
    "y por tanto no desvincula la receta",
    escriturasEn(cliente, "menu_entries").length === 0,
    escriturasEn(cliente, "menu_entries"),
  );
}

{
  const cliente = usar({ menu_entries: ENLAZADO });
  await updateMenuEntryAction(ENTRADA_ID, "  GAZPACHO  ");
  check(
    "ni con otras mayúsculas y espacios (compara normalizado)",
    escriturasEn(cliente, "menu_entries").length === 0,
  );
}

{
  const cliente = usar({ menu_entries: ENLAZADO });
  const r = await updateMenuEntryAction(ENTRADA_ID, "Gazpacho con picatostes");
  const [escritura] = escriturasEn(cliente, "menu_entries");
  check("un nombre distinto SÍ se guarda", !r.error && escritura?.op === "update", {
    r,
    escritura,
  });
  check(
    "y entonces sí desvincula, que es lo pedido",
    escritura?.datos.recipe_id === null && escritura?.datos.source === "manual",
    escritura,
  );
}

{
  const cliente = usar({ menu_entries: ENLAZADO });
  const r = await updateMenuEntryAction(ENTRADA_ID, "   ");
  check(
    "sin texto se quita el plato (misma semántica que «Quitar»)",
    !r.error && escriturasEn(cliente, "menu_entries")[0]?.op === "delete",
    { r, escrituras: escriturasEn(cliente, "menu_entries") },
  );
}

// ---------------------------------------------------------------------------
// 4. Duplicar un plato fuera de su semana
// ---------------------------------------------------------------------------

console.log("\nduplicateMenuEntryAction");

const ORIGEN = {
  single: {
    menu_id: "m1",
    recipe_id: "r1",
    free_text: null,
    menu: { week_start: SEMANA },
  },
};

{
  const cliente = usar({ menu_entries: ORIGEN });
  const r = await duplicateMenuEntryAction(ENTRADA_ID, DIA_DE_OTRA_SEMANA, "dinner");
  check("una fecha de otra semana se rechaza", Boolean(r.error), r);
  /*
    La copia se inserta con el `menu_id` del original: con una fecha de otra
    semana la fila nace invisible en la UI —que pinta semana por semana— y a la
    vez viva para el repaso, que busca por rango de fechas y no por `menu_id`.
  */
  check(
    "y no nace ningún plato fantasma",
    escriturasEn(cliente, "menu_entries").length === 0,
    escriturasEn(cliente, "menu_entries"),
  );
}

{
  const cliente = usar({ menu_entries: ORIGEN });
  const r = await duplicateMenuEntryAction(
    ENTRADA_ID,
    DIA_DE_ESTA_SEMANA,
    "dinner",
  );
  const [escritura] = escriturasEn(cliente, "menu_entries");
  check("dentro de la semana sí duplica", !r.error && escritura?.op === "insert", {
    r,
    escritura,
  });
  check(
    "acotado al hogar",
    escritura?.datos.household_id === "h1",
    escritura,
  );
  /*
    La copia nace sin cocinar: copiar `cooked_at` daría por comido un plato que
    nadie ha hecho, y además lo sacaría del repaso.
  */
  check(
    "y nace sin cocinar ni marcar",
    !("cooked_at" in (escritura?.datos ?? {})) &&
      !("skipped_at" in (escritura?.datos ?? {})),
    escritura,
  );
}

// ---------------------------------------------------------------------------
// 5. Descartar un ticket ya confirmado
// ---------------------------------------------------------------------------

/*
  Esta guarda ES de otra clase que las cuatro de arriba, y por eso está aquí: el
  borrado ya se filtraba con `.neq("status", "confirmed")`, o sea que un ticket
  confirmado NUNCA se borraba. Lo que fallaba era el parte de guerra — un borrado
  que no encuentra fila no es un error para Supabase, así que la action decía `ok`
  y la pantalla remataba con «Ticket descartado» sobre un ticket que seguía ahí,
  con su stock y sus precios dentro del hogar.

  Lo que se fija es que se lea el estado ANTES y se conteste con la verdad. Ojo:
  este check NO puede fijarlo por las escrituras, porque el cliente falso no
  distingue «borré una fila» de «no borré ninguna» — igual que Supabase—. Se fija
  por el error, que es justo lo que faltaba.
*/
console.log("\ndeleteReceiptAction");

{
  const cliente = usar({ receipts: { single: { status: "confirmed" } } });
  const r = await deleteReceiptAction(TICKET_ID);
  check(
    "un ticket confirmado no se descarta en silencio",
    (r.error ?? "").includes("ya está confirmado"),
    r,
  );
  check(
    "y no se intenta borrar",
    escriturasEn(cliente, "receipts").length === 0,
    escriturasEn(cliente, "receipts"),
  );
}

{
  usar({ receipts: { single: null } });
  const r = await deleteReceiptAction(TICKET_ID);
  check("un ticket que no existe lo dice", r.error === "Ticket no encontrado.", r);
}

{
  const cliente = usar({ receipts: { single: { status: "parsed" } } });
  const r = await deleteReceiptAction(TICKET_ID);
  check("uno sin confirmar sí se descarta", !r.error, r);
  check(
    "y se borra de verdad",
    escriturasEn(cliente, "receipts")[0]?.op === "delete",
    escriturasEn(cliente, "receipts"),
  );
}

// ---------------------------------------------------------------------------
// 6. Escribir sobre un plato que ya no está
// ---------------------------------------------------------------------------

/*
  Todas estas actions filtran por `id` + `household_id`, y un update o un delete
  que no encuentra fila NO es un error para Supabase: devuelve `{ error: null }`
  y cero filas. Sin contar esas filas, la action respondía «hecho» y la pantalla
  lo celebraba —el ✓ de cocinado, el icono de fijado, el toast de «plato
  quitado»— sobre algo que ya no existía.

  Y no hace falta mala suerte para llegar aquí: basta que tu pareja quite ese
  plato desde su móvil mientras tú tienes el panel abierto, que es el uso normal
  de una app de hogar compartida. El mismo agujero se abre si la cookie de hogar
  activo cambió en otra pestaña: entonces el `household_id` del filtro es el de
  otro hogar y no encuentra NADA, con lo que la app confirmaba cambios que no
  ocurrieron en ninguna parte.

  Se prueba con la tabla vacía (`single: null`), que es como se ve una fila
  borrada desde estas actions. Ojo al leerlo: lo que se comprueba es que
  devuelven error, no que no escriban — la escritura se INTENTA siempre, y es su
  `returning` vacío el que delata que no tocó nada.
*/
console.log("\nEscribir sobre un plato que ya no está");

const SIN_ENTRADA = { menu_entries: { single: null } };

{
  usar(SIN_ENTRADA);
  const r = await toggleEntryPinnedAction(ENTRADA_ID, true);
  check("fijar un plato borrado lo dice", Boolean(r.error), r);
}

{
  usar(SIN_ENTRADA);
  const r = await removeMenuEntryAction(ENTRADA_ID);
  check("quitarlo dos veces lo dice", Boolean(r.error), r);
}

{
  usar(SIN_ENTRADA);
  const r = await updateMenuEntryAction(ENTRADA_ID, "Gazpacho");
  check("renombrarlo lo dice", Boolean(r.error), r);
}

{
  usar(SIN_ENTRADA);
  const r = await toggleEntryCookedAction(ENTRADA_ID, false);
  check("desmarcar «cocinado» lo dice", Boolean(r.error), r);
}

{
  usar(SIN_ENTRADA);
  const r = await toggleEntrySkippedAction(ENTRADA_ID, false);
  check("desmarcar «no se hizo» lo dice", Boolean(r.error), r);
}

/*
  El contrapunto, que es lo que impide «arreglar» esto devolviendo error
  siempre: con la fila delante, las mismas actions tienen que funcionar.
*/
{
  const cliente = usar({ menu_entries: { single: { id: ENTRADA_ID, date: "2020-01-01" } } });
  const r = await toggleEntryPinnedAction(ENTRADA_ID, true);
  check("y con el plato delante sí se fija", !r.error, r);
  check(
    "escribiendo de verdad",
    escriturasEn(cliente, "menu_entries")[0]?.datos.pinned === true,
    escriturasEn(cliente, "menu_entries"),
  );
}

// ---------------------------------------------------------------------------
// 7. Días ya vividos y marcas resueltas en las hermanas
// ---------------------------------------------------------------------------

/*
  La auditoría del 23-sep-2026 encontró la forma de siempre en cinco sitios más:
  la regla estaba razonada en una action y faltaba en su hermana. El candado de
  días vividos de `generateMenuAction` no estaba en copiar la semana EN CURSO,
  ni en «Otra idea», ni en generar un hueco; la limpieza de `skipped_at` del
  reroll no estaba en mover; y marcar «cocinado» o «no se hizo» no miraba la
  marca que ya había. Cada caso mira el error y lo que se escribe.
*/
console.log("\nDías ya vividos y marcas resueltas");

const HOY = todayLocalISO();
const SEMANA_ANTERIOR = shiftWeek(SEMANA, -1);

/** Una entrada de menú tal como la lee `getMenuEntries`. */
function plato(extra: Record<string, unknown>) {
  return {
    id: "e",
    menu_id: "m-prev",
    date: HOY,
    meal_slot: "dinner",
    position: 0,
    recipe_id: null,
    free_text: "Plato",
    cooked_at: null,
    skipped_at: null,
    skipped_reason: null,
    source: "manual",
    pinned: false,
    recipe: null,
    ...extra,
  };
}

/*
  Copiar la semana anterior sobre la semana EN CURSO: el veto de semana entera no
  aplica, así que lo que se comprueba es el candado día a día. Con un plato por
  día en la semana de origen, se copian exactamente los días de hoy en adelante
  (un lunes, los siete; un domingo, uno). Y el marcador «(elegir plato)» no se
  copia: como `manual`, «Completar» ya no lo rellenaría nunca.
*/
{
  const cliente = usar({
    weekly_menus: {
      single: (f: Record<string, unknown>) =>
        f.week_start === SEMANA_ANTERIOR
          ? { id: "m-prev" }
          : f.week_start === SEMANA
            ? { id: "m-esta" }
            : null,
    },
    menu_entries: {
      list: [
        ...getWeekDays(SEMANA_ANTERIOR).map((date, i) =>
          plato({ id: `e${i}`, date, free_text: `Plato ${i}` }),
        ),
        plato({
          id: "hueco",
          date: getWeekDays(SEMANA_ANTERIOR)[6],
          meal_slot: "lunch",
          free_text: PLACEHOLDER_DISH_TEXT,
        }),
      ],
    },
  });
  const r = await copyPreviousWeekAction(SEMANA);
  const copiadas = escriturasEn(cliente, "menu_entries")
    .filter((e) => e.op === "insert")
    .flatMap((e) => e.datos as unknown as Record<string, unknown>[]);
  const pendientes = getWeekDays(SEMANA).filter((d) => d >= HOY).length;

  check("copiar sobre la semana en curso funciona", !r.error, r);
  check(
    "pero no siembra ningún día ya vivido",
    copiadas.every((row) => String(row.date) >= HOY),
    copiadas.map((row) => row.date),
  );
  check(
    "y copia justo los días que quedan",
    copiadas.length === pendientes,
    { copiadas: copiadas.length, pendientes },
  );
  check(
    "sin arrastrar los marcadores «(elegir plato)»",
    copiadas.every((row) => row.free_text !== PLACEHOLDER_DISH_TEXT),
    copiadas,
  );
}

/*
  «Otra idea» y generar un hueco en un día ya vivido: se niegan, y ANTES del rate
  limit (con el contador diciendo «rate_limited», el error delata quién habló
  primero). Sin esto escribían un plato inventado en un día que ya ocurrió.
*/
{
  usar(
    { menu_entries: entrada({ date: getWeekDays(SEMANA_PASADA)[2] }) },
    { rateLimited: true },
  );
  const r = await rerollMenuEntryAction(ENTRADA_ID);
  check(
    "«Otra idea» en un día vivido se niega antes del rate limit",
    (r.error ?? "").includes("ya ha pasado"),
    r,
  );
}

{
  const cliente = usar({}, { rateLimited: true });
  const r = await generateSlotEntryAction(
    SEMANA_PASADA,
    getWeekDays(SEMANA_PASADA)[2]!,
    "dinner",
  );
  check(
    "generar un hueco de un día vivido se niega antes del rate limit",
    (r.error ?? "").includes("ya ha pasado"),
    r,
  );
  check(
    "sin crear menú ni plato",
    escriturasEn(cliente, "weekly_menus").length === 0 &&
      escriturasEn(cliente, "menu_entries").length === 0,
  );
}

/*
  Mover es replanificar: un «no se hizo» se queda en el día de origen. Sin
  limpiarlo, el plato llegaba descartado a su día nuevo y el repaso no lo
  preguntaba nunca.
*/
{
  const cliente = usar({
    menu_entries: {
      single: {
        menu_id: "m1",
        date: DIA_DE_OTRA_SEMANA,
        meal_slot: "dinner",
        cooked_at: null,
        menu: { week_start: shiftWeek(SEMANA, 1) },
      },
    },
  });
  const r = await moveMenuEntryAction(ENTRADA_ID, DIA_DE_OTRA_SEMANA, "lunch");
  const datos = escriturasEn(cliente, "menu_entries").find(
    (e) => e.op === "update",
  )?.datos;
  check("mover un plato funciona", !r.error, r);
  check(
    "y se lleva por delante el «no se hizo» y su motivo",
    datos !== undefined &&
      "skipped_at" in datos &&
      datos.skipped_at === null &&
      "skipped_reason" in datos &&
      datos.skipped_reason === null,
    datos,
  );
}

/*
  Marcas sobre un plato ya cocinado. Re-marcarlo no escribe y lo dice
  (`already`), para que nadie vuelva a proponer el descuento: dos vistas viejas
  del repaso contestando lo mismo descontaban la despensa dos veces. Y «no se
  hizo» encima se niega: borraba en silencio el `cooked_at`.
*/
const COCINADO = { menu_entries: { single: { date: "2020-01-01", cooked_at: "2020-01-01" } } };

{
  const cliente = usar(COCINADO);
  const r = await toggleEntryCookedAction(ENTRADA_ID, true);
  check("re-marcar «cocinado» avisa de que ya lo estaba", r.already === true && !r.error, r);
  check(
    "sin escribir nada",
    escriturasEn(cliente, "menu_entries").length === 0,
    escriturasEn(cliente, "menu_entries"),
  );
}

{
  const cliente = usar(COCINADO);
  const r = await toggleEntrySkippedAction(ENTRADA_ID, true);
  check(
    "«no se hizo» sobre un plato cocinado se niega",
    (r.error ?? "").includes("cocinado"),
    r,
  );
  check(
    "sin tocar su cooked_at",
    escriturasEn(cliente, "menu_entries").length === 0,
    escriturasEn(cliente, "menu_entries"),
  );
}

{
  const cliente = usar({
    menu_entries: { single: { date: "2020-01-01", cooked_at: null } },
  });
  const r = await toggleEntrySkippedAction(ENTRADA_ID, true);
  check("y sobre uno sin cocinar sí se marca", !r.error, r);
  check(
    "escribiendo la marca",
    escriturasEn(cliente, "menu_entries")[0]?.datos.skipped_at === "2020-01-01",
    escriturasEn(cliente, "menu_entries"),
  );
}

/*
  «Añadir a la lista lo que falte» solo cuenta lo que queda POR COCINAR. Con el
  menú entero resuelto o en el pasado, no queda nada que comprar; antes proponía
  los ingredientes de lo ya comido (y recién descontado).
*/
const NO_QUEDAN = "No quedan platos con receta por cocinar en este menú.";
const MANANA_O_DESPUES = DIA_DE_OTRA_SEMANA;

{
  usar({
    shopping_lists: { single: { id: "l1", name: "Lista" } },
    menu_entries: {
      list: [
        { recipe_id: "r-pasado", date: getWeekDays(SEMANA_PASADA)[0], cooked_at: null, skipped_at: null },
        { recipe_id: "r-cocinado", date: MANANA_O_DESPUES, cooked_at: HOY, skipped_at: null },
        { recipe_id: "r-descartado", date: MANANA_O_DESPUES, cooked_at: null, skipped_at: HOY },
      ],
    },
  });
  const r = await computeMissingForMenuAction("m1");
  check("sin platos por cocinar no propone comprar nada", r.error === NO_QUEDAN, r);
}

{
  usar({
    shopping_lists: { single: { id: "l1", name: "Lista" } },
    menu_entries: {
      list: [
        { recipe_id: "r-pendiente", date: MANANA_O_DESPUES, cooked_at: null, skipped_at: null },
      ],
    },
  });
  // Pasado el filtro entra en el cálculo, que consulta tablas que este falso no
  // simula: basta con que NO conteste «no quedan».
  let error: string | undefined;
  try {
    error = (await computeMissingForMenuAction("m1")).error;
  } catch {
    error = undefined;
  }
  check("con un plato pendiente sí entra en el cálculo", error !== NO_QUEDAN, error);
}

// ---------------------------------------------------------------------------
// Las acciones que llaman a la IA
// ---------------------------------------------------------------------------

/*
  Aquí lo falso es la RED, no el SDK: `generateObject`, el provider de Google y
  la clasificación de errores corren de verdad sobre un `fetch` que contesta por
  Google. Es lo que hace falta para fijar lo que el compilador no ve: a qué modelo
  se llama, cuántas veces, cuándo NO se llama al segundo y qué se hace con lo que
  contesta.
*/
console.log("\nEl relevo de modelo de las recetas");
{
  type Respuesta = "bien" | "vacia" | "colgado" | 404 | 429 | 503;
  const PRINCIPAL = "gemini-helium";
  const RELEVO = "gemini-3.5-flash-lite";
  /** El reloj va cien veces más rápido: 25 s son 250 ms. */
  const ACELERA = 100;

  delete process.env.AI_MODEL_RECIPES;
  process.env.GOOGLE_GENERATIVE_AI_API_KEY = "clave-de-prueba";
  process.env.NEXT_PUBLIC_SUPABASE_URL = "http://supabase.prueba";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "clave-de-prueba";

  const plazoReal = AbortSignal.timeout.bind(AbortSignal);
  const fetchReal = globalThis.fetch;
  const errorReal = console.error;
  let plazos: number[] = [];
  AbortSignal.timeout = (ms: number) => {
    plazos.push(ms);
    return plazoReal(ms / ACELERA);
  };
  // Los fallos se provocan a propósito: su registro solo ensuciaría la salida.
  console.error = () => {};
  // El temporizador de `AbortSignal.timeout` no mantiene vivo a Node: sin esto,
  // con la petición colgada el proceso se cierra antes de que venza el plazo.
  const vivo = setInterval(() => {}, 1_000);

  type Guion = Record<string, Respuesta | Respuesta[]>;

  /**
   * Ejecuta una acción con cada modelo contestando lo que diga el guion; con una
   * lista, una respuesta por intento. `contenido` es el JSON que escribe el
   * modelo cuando contesta.
   */
  async function conGoogle<T>(
    guion: Guion,
    contenido: (modelo: string, vacia: boolean) => unknown,
    accion: () => Promise<T>,
  ) {
    const llamadas: string[] = [];
    let devueltas = 0;
    plazos = [];
    globalThis.fetch = (async (entrada: unknown, init?: RequestInit) => {
      const url = entrada instanceof Request ? entrada.url : String(entrada);
      if (url.includes("refund_ai_usage")) {
        devueltas += 1;
        return new Response(null, { status: 204 });
      }
      const modelo = /models\/([^:]+):/.exec(url)?.[1] ?? url;
      const previas = llamadas.filter((m) => m === modelo).length;
      llamadas.push(modelo);
      const dice = guion[modelo];
      const r = Array.isArray(dice) ? dice[previas] : dice;
      if (r === "bien" || r === "vacia") {
        return Response.json({
          candidates: [
            {
              content: {
                role: "model",
                parts: [{ text: JSON.stringify(contenido(modelo, r === "vacia")) }],
              },
              finishReason: "STOP",
            },
          ],
          usageMetadata: {
            promptTokenCount: 1,
            candidatesTokenCount: 1,
            totalTokenCount: 2,
          },
        });
      }
      if (r === "colgado") {
        return new Promise<Response>((_resolve, reject) => {
          const signal = init?.signal;
          signal?.addEventListener("abort", () => reject(signal.reason));
        });
      }
      return Response.json(
        { error: { code: r, message: "de prueba", status: "PRUEBA" } },
        // Sin esto el SDK espera segundos de verdad entre reintentos.
        { status: r ?? 500, headers: { "retry-after-ms": "1" } },
      );
    }) as typeof fetch;
    const r = await accion();
    return { r, llamadas, devueltas };
  }

  async function escribir(guion: Guion) {
    usar({});
    const c = await conGoogle(
      guion,
      (modelo, vacia) => ({
        prep_minutes: vacia ? null : 30,
        ingredients: vacia ? [] : [{ name: "Arroz", quantity: 200, unit: "g" }],
        steps: vacia ? [] : [`Escrito por ${modelo}.`],
      }),
      () =>
        generateRecipeDetailsAction({
          name: "Arroz caldoso",
          description: null,
          servings: 2,
          mealTypes: ["lunch"],
          ingredients: [],
        }),
    );
    return { ...c, paso: c.r.details?.steps[0] };
  }

  {
    const c = await escribir({ [PRINCIPAL]: "bien", [RELEVO]: "bien" });
    check("si el principal contesta, la receta es suya", c.paso === `Escrito por ${PRINCIPAL}.`, c);
    check("y al relevo ni se le llama", c.llamadas.join() === PRINCIPAL, c.llamadas);
    check("25 s para el principal dentro de 45 s en total", [...plazos].sort().join() === "25000,45000", plazos);
  }
  {
    const c = await escribir({ [PRINCIPAL]: "colgado", [RELEVO]: "bien" });
    check("si el principal se cuelga, contesta el relevo", c.paso === `Escrito por ${RELEVO}.`, c);
    check("con una llamada a cada uno", c.llamadas.join() === `${PRINCIPAL},${RELEVO}`, c.llamadas);
  }
  for (const codigo of [503, 429, 404] as const) {
    const c = await escribir({ [PRINCIPAL]: codigo, [RELEVO]: "bien" });
    check(
      `un ${codigo} del principal pasa al relevo sin insistir`,
      c.paso === `Escrito por ${RELEVO}.` &&
        c.llamadas.join() === `${PRINCIPAL},${RELEVO}`,
      c,
    );
  }
  {
    // Medido: lite se saturó tres veces seguidas y sobraban 35 s sin usar.
    const c = await escribir({ [PRINCIPAL]: 429, [RELEVO]: [503, 503, 503, "bien"] });
    check("el relevo saturado insiste hasta tres veces más", c.paso === `Escrito por ${RELEVO}.`, c);
  }
  {
    /*
      El caso que más fácil se «arregla» mal: vacío es la respuesta CORRECTA a un
      plato que no existe, y lite se inventa la receta en vez de darla vacía.
    */
    const c = await escribir({ [PRINCIPAL]: "vacia", [RELEVO]: "bien" });
    check("una receta vacía no es un fallo: no se pide otra", c.llamadas.join() === PRINCIPAL, c.llamadas);
    check("y se dice que no se ha sabido escribir", (c.r.error ?? "").startsWith("No he sabido"), c.r);
  }
  {
    const antes = Date.now();
    const c = await escribir({ [PRINCIPAL]: "colgado", [RELEVO]: "colgado" });
    const tardo = (Date.now() - antes) * ACELERA;
    check("si fallan los dos, se dice que tardó demasiado", (c.r.error ?? "").includes("tardó demasiado"), c.r);
    // Holgura amplia: lo que se descarta es que el relevo estrene 45 s (70 s).
    check("y el relevo no estrena plazo: el total sigue en 45 s", tardo < 65_000, tardo);
    check("ni se devuelve la cuota: hubo trabajo", c.devueltas === 0, c.devueltas);
  }
  {
    const c = await escribir({ [PRINCIPAL]: 429, [RELEVO]: 429 });
    check("los dos sin cuota: se avisa de que está saturado", (c.r.error ?? "").includes("saturado"), c.r);
    check("y al usuario se le devuelve su intento", c.devueltas === 1, c.devueltas);
  }
  {
    const c = await escribir({ [PRINCIPAL]: "colgado", [RELEVO]: 429 });
    check("un 429 del relevo no borra lo que gastó el principal", c.devueltas === 0, c.devueltas);
  }

  // --- Google saturado -----------------------------------------------------

  /*
    El 503 es Google sin capacidad, y salía como un fallo cualquiera: al que
    escaneaba un ticket se le pedía «una foto más nítida» y perdía el intento.
  */
  console.log("\nGoogle saturado no es culpa de tu foto");
  for (const codigo of [503, 429] as const) {
    usar({});
    const form = new FormData();
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    form.set("file", new File([jpeg], "ticket.jpg", { type: "image/jpeg" }));
    const c = await conGoogle({ [RELEVO]: codigo }, () => ({}), () =>
      scanReceiptAction({}, form),
    );
    check(`un ${codigo} al leer un ticket se cuenta como saturación`, (c.r.error ?? "").includes("saturado"), c);
    check("y devuelve el intento", c.devueltas === 1, c);
  }
  {
    const c = await escribir({ [PRINCIPAL]: 503, [RELEVO]: 503 });
    check("lo mismo con los dos modelos de las recetas", (c.r.error ?? "").includes("saturado") && c.devueltas === 1, c);
  }

  // --- Los platos que la IA repite -------------------------------------------

  /*
    La decisión la fija `check:menu`; aquí, que las DOS puertas que piden platos
    a la IA la usen de verdad. Olvidarla en una es la forma habitual de fallar.
  */
  console.log("\nLos platos repetidos se cambian en las dos puertas");
  const PROXIMA = shiftWeek(SEMANA, 1);
  const ANTERIOR = shiftWeek(PROXIMA, -1);
  const recetas = [
    { id: "r-lentejas", name: "Lentejas" },
    { id: "r-tortilla", name: "Tortilla de patatas" },
  ].map((r) => ({
    ...r,
    meal_types: [],
    seasons: ["all"],
    servings: 2,
    prep_minutes: 30,
    recipe_ingredients: [],
  }));
  const plato = { recipe_name: "lentejas", saved_recipe_id: null, description: null, ingredients: [] };
  const conPrefs = (prefs: Record<string, unknown>) =>
    usar({
      weekly_menus: {
        single: { id: "m-nuevo" },
        list: [{ id: "m-prev", generated_by: "ai", week_start: ANTERIOR }],
      },
      menu_entries: {
        list: [
          { id: "e-prev", menu_id: "m-prev", date: ANTERIOR, meal_slot: "dinner", position: 0, recipe_id: "r-lentejas", free_text: null, cooked_at: null, skipped_at: null, skipped_reason: null, source: "ai", pinned: false, recipe: { name: "Lentejas", is_saved: true, source: "manual" } },
        ],
      },
      recipes: { list: recetas },
      household_menu_prefs: {
        single: { goal: "balanced", diet_style: "omnivore", avoid_text: null, servings: 2, plan_breakfast: false, checkin_enabled: true, ...prefs },
      },
    });
  const puestos = (cliente: SupabaseClient<Database>) =>
    escriturasEn(cliente, "menu_entries")
      .filter((e) => e.op === "insert")
      .map((e) => e.datos.recipe_id);

  const puertas = {
    "la semana entera": {
      contenido: { days: [{ day_index: 6, meals: [{ slot: "dinner", dishes: [plato] }] }] },
      accion: () => generateMenuAction(PROXIMA),
    },
    "un hueco suelto": {
      contenido: plato,
      accion: () => generateSlotEntryAction(PROXIMA, getWeekDays(PROXIMA)[6]!, "dinner"),
    },
  };
  for (const [nombre, puerta] of Object.entries(puertas)) {
    const normal = conPrefs({});
    const c = await conGoogle({ [RELEVO]: "bien" }, () => puerta.contenido, puerta.accion);
    check(`${nombre}: lo de la semana pasada se cambia por otra receta`, !c.r.error && puestos(normal).join() === "r-tortilla", { r: c.r, puestos: puestos(normal) });

    const sinGluten = conPrefs({ diet_style: "gluten_free" });
    const d = await conGoogle({ [RELEVO]: "bien" }, () => puerta.contenido, puerta.accion);
    check(`${nombre}: en una casa sin gluten la app no elige por su cuenta`, !d.r.error && puestos(sinGluten).join() === "r-lentejas", { r: d.r, puestos: puestos(sinGluten) });
  }

  clearInterval(vivo);
  AbortSignal.timeout = plazoReal;
  globalThis.fetch = fetchReal;
  console.error = errorReal;
}

// ---------------------------------------------------------------------------
// 12. El campo de /lista pinta lo mismo que guarda el servidor
// ---------------------------------------------------------------------------

/*
  La fila sale en pantalla al pulsar Enter y `addListItemAction` la confirma medio
  segundo después: la misma decisión (qué producto es, qué unidad y cantidad le
  tocan, si es una fila nueva o se suma a una que ya está) está escrita dos veces.
  Si una cambia y la otra no, no falla nada: la fila nace en «Otros» y salta, o
  sale repetida y desaparece. Por eso se comparan entre ellas con la acción de
  verdad, desde lo que se teclea hasta lo que se inserta.
*/
console.log("\nEl campo de /lista y addListItemAction");
{
  const producto = (
    id: string,
    name: string,
    defaultUnit: CatalogProduct["defaultUnit"],
    packSize: number | null = null,
  ): CatalogProduct => ({
    id,
    name,
    normalizedName: normalizeName(name),
    defaultUnit,
    defaultLocation: "pantry",
    purchaseCount: 0,
    packSize,
    icon: null,
    categoryName: "Despensa",
    categoryIcon: null,
    categorySort: 5,
  });
  const catalogo = [
    producto("p-leche", "Leche", "ud"),
    producto("p-tomates", "Tomates", "kg"),
    producto("p-huevos", "Huevos", "ud", 12),
    producto("p-arroz", "Arroz", "ud"),
    producto("p-freson", "Fresón 500g", "ud"),
  ];
  /** Lo que ya hay en la lista: arroz en gramos, leche, y pan sin producto. */
  const fila = (
    id: string,
    name: string,
    quantity: number | null,
    unit: ListItem["unit"],
    productId: string | null,
    isChecked = false,
  ): ListItem => ({
    id,
    name,
    quantity,
    unit,
    isChecked,
    productId,
    addedByMe: true,
    position: 1,
    createdAt: "2026-12-24T09:00:00Z",
  });
  const lista = [
    fila("i-leche", "Leche", 2, "ud", "p-leche"),
    fila("i-arroz", "Arroz", 300, "g", "p-arroz"),
    fila("i-pan", "pan", 1, null, null),
    fila("i-huevos", "Huevos", 1, "ud", "p-huevos", true),
  ];

  const casos: [escrito: string, esperado: "nueva" | "suma"][] = [
    ["2 yogures griegos", "nueva"], // no está en el catálogo
    ["tomate", "nueva"], // en singular, y al peso: sin cantidad
    ["1 kg de tomates", "nueva"],
    ["Fresón 500g", "nueva"], // la cifra es del nombre
    ["huevos", "nueva"], // está, pero ya en el carro
    ["leche", "suma"],
    ["3 leches", "suma"],
    ["arroz", "nueva"], // 1 ud no se suma a 300 g
    ["200 g de arroz", "suma"],
    ["2 pan", "suma"], // sin unidad ninguno de los dos
    ["1 kg pan", "suma"], // uno de los dos no tiene unidad
  ];

  for (const [escrito, esperado] of casos) {
    const cliente = usar({
      shopping_lists: { single: { id: "l1", name: "Lista" } },
      products: {
        single: ({ normalized_name }: Record<string, unknown>) => {
          const p = catalogo.find((c) => c.normalizedName === normalized_name);
          return p ? { id: p.id, name: p.name, default_unit: p.defaultUnit } : null;
        },
      },
      inventory_items: { list: [] },
      shopping_list_items: {
        single: { id: "i-nueva", position: 4 },
        list: lista.map((i) => ({
          id: i.id,
          name: i.name,
          quantity: i.quantity,
          unit: i.unit,
          product_id: i.productId,
          is_checked: i.isChecked,
          product: i.productId ? { name: i.name } : null,
        })),
      },
    });

    const { name, quantity, unit } = readListEntry(escrito, catalogo);
    const alta: AddInput = {
      kind: "free",
      name: findInCatalog(name, catalogo)?.name ?? name,
      quantity,
      unit,
    };
    const pintada = optimisticItem(alta, catalogo, { id: "t", position: 5, createdAt: "" });
    const suma = joinsExistingRow(lista, pintada);

    const r = await runAddAction(alta);
    const [escritura] = escriturasEn(cliente, "shopping_list_items");
    const datos = escritura?.datos ?? {};
    check(
      `«${escrito}»: ${esperado === "suma" ? "se suma a lo que hay" : "fila nueva, igual en los dos lados"}`,
      r.ok === true &&
        suma === (esperado === "suma") &&
        suma === Boolean(r.merged) &&
        (suma
          ? escritura?.op === "update"
          : escritura?.op === "insert" &&
            datos.product_id === pintada.productId &&
            datos.quantity === pintada.quantity &&
            datos.unit === pintada.unit &&
            datos.name === pintada.name),
      { r, suma, pintada, escritura },
    );
  }

  /*
    El selector del «+» manda lo marcado en una tanda y por id. Si lo escrito
    llevaba unidad tiene que llegar con ella: solo con la cantidad, «300 g de
    arroz» serían 300 unidades.
  */
  const ARROZ_ID = "33333333-3333-4333-8333-333333333333";
  const HUEVOS_ID = "44444444-4444-4444-8444-444444444444";
  const cliente = usar({
    shopping_lists: { single: { id: "l1", name: "Lista" } },
    products: {
      list: [
        { id: ARROZ_ID, name: "Arroz", default_unit: "ud" },
        { id: HUEVOS_ID, name: "Huevos", default_unit: "ud" },
      ],
    },
    shopping_list_items: { single: { position: 4 }, list: [] },
  });
  const r = await addListItemsAction([
    { kind: "product", productId: ARROZ_ID, quantity: 300, unit: "g" },
    { kind: "product", productId: HUEVOS_ID, quantity: null, unit: null },
  ]);
  const filas = escriturasEn(cliente, "shopping_list_items")[0]
    ?.datos as unknown as Record<string, unknown>[] | undefined;
  check(
    "en el «+», lo escrito entra con su unidad y lo demás con la del producto",
    r.ok === true &&
      filas?.length === 2 &&
      filas[0]!.quantity === 300 &&
      filas[0]!.unit === "g" &&
      filas[1]!.quantity === 1 &&
      filas[1]!.unit === "ud",
    { r, filas },
  );
}

console.log(
  fallos === 0
    ? "\nGuardas de las acciones: todo correcto.\n"
    : `\nGuardas de las acciones: ${fallos} fallo(s).\n`,
);
process.exit(fallos === 0 ? 0 : 1);
