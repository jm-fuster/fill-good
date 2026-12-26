/**
 * Comprobaciones de la sincronización de la lista de la compra. Lo ejecuta
 * `npm run check:lista` (ver `scripts/check-list-sync.mjs`, que lo empaqueta con
 * esbuild porque esto es TypeScript y tira del alias `@/`).
 *
 * Prueba las REGLAS de `src/features/shopping-list/list-sync.ts` con los
 * escenarios que provocaban los fallos que se veían en el móvil: una respuesta
 * del servidor que llega tarde y resucita lo que acabas de quitar, un eco que
 * devuelve el número viejo al stepper, un alta que desaparece porque la lectura
 * salió antes de crearla. Son carreras de tiempos: el compilador no las ve y a
 * mano solo se reproducen con suerte, así que se fijan aquí.
 *
 * Desde dic-2026 prueba también tres cosas más:
 *  · que la lista funcione SIN COBERTURA (`outbox.ts`, `sync-engine.ts` y
 *    `list-store.ts`), con un servidor de mentira al que se le corta la red, se
 *    le pierden las respuestas o deja de contestar. El fallo que hay que impedir
 *    es silencioso: algo que marcaste y que no llegó, o que llegó dos veces. Y
 *    que la página que se guarda para abrirla así sirva (`saved-pages.check.ts`).
 *  · cómo se lee lo que se escribe para apuntar (`lib/parse-quantity.ts` y
 *    `quick-add.ts`), en el campo de `/lista` y en el buscador del selector. Ahí
 *    un fallo no da error: crea un producto que se llama «de tomates», sin
 *    pasillo, al lado del que ya tenías. Varias cosas seguidas o pegadas, en
 *    `read-list-text.check.ts`.
 *  · qué pone el mensaje cuando se manda la lista (`list-text.ts`). Lo lee quien
 *    está en la tienda y no puede mirar la app: si dice «Huevos, 2» en vez de «2
 *    packs = 20 ud», compra dos huevos.
 *
 * Lo que NO se prueba: el pintado (eso se mira en pantalla) ni el transporte de
 * Realtime (eso depende de Supabase y de la identidad de réplica de la tabla,
 * ver la migración `..._lista_realtime_borrados.sql`). Qué hace de verdad el
 * servidor con cada cambio, y que un alta decida lo mismo aquí que allí, lo fija
 * `check:guardas`.
 */
import { parseCopy, serializeCopy } from "@/features/shopping-list/list-copy";
import { createListStore } from "@/features/shopping-list/list-store";
import {
  createHealScheduler,
  mergeDeltaInto,
  mergeSnapshot,
  PAYLOAD_GRACE_MS,
  sortSyncedItems,
  type ListItemRealtimeRow,
  type SyncedItem,
  type SyncGuards,
} from "@/features/shopping-list/list-sync";
import {
  changeRow,
  createRow,
  dueChanges,
  MAX_CHANGES,
  MAX_TRIES,
  parseOutbox,
  removeRow,
  serializeOutbox,
  type ChangeResult,
  type Outbox,
  type SyncRequest,
} from "@/features/shopping-list/outbox";
import {
  createListSync,
  type DeviceStorage,
  type ListSync,
  type PostOutcome,
  type SyncNews,
} from "@/features/shopping-list/sync-engine";
import { listAsText } from "@/features/shopping-list/list-text";
import type { CatalogProduct, ListItem } from "@/features/shopping-list/queries";
import {
  addedLabel,
  findInCatalog,
  readListEntry,
} from "@/features/shopping-list/quick-add";
import { normalizeName } from "@/lib/normalize";
import { parseQuantityFromText } from "@/lib/parse-quantity";
import { checkReadListText } from "./read-list-text.check";
import { checkSavedPages } from "./saved-pages.check";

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

function seccion(titulo: string) {
  console.log(`\n${titulo}`);
}

/** Ítem de prueba con la forma mínima que exige la sincronización. */
type Item = SyncedItem & {
  /** Solo para comprobar que los campos del servidor sí entran. */
  categoryName?: string;
};

function item(id: string, extra: Partial<Item> = {}): Item {
  return {
    id,
    productId: null,
    name: id.toUpperCase(),
    quantity: 1,
    unit: null,
    isChecked: false,
    position: 0,
    createdAt: "2026-07-30T10:00:00.000Z",
    ...extra,
  };
}

function guards(over: Partial<SyncGuards> = {}): SyncGuards {
  return {
    tombstones: new Map(),
    touched: new Map(),
    pending: new Map(),
    ...over,
  };
}

/** Lo pendiente, tal como queda después de apuntar estos cambios. */
const pendiente = (...edits: ((box: Outbox) => Outbox)[]): Outbox =>
  edits.reduce<Outbox>((box, edit) => edit(box), new Map());

const ids = (items: Item[]) => items.map((i) => i.id).join(",");

// ── Lo quitado aquí no vuelve ───────────────────────────────────────────────
seccion("Quitar un artículo");
{
  const local = [item("a"), item("b")];
  const quitada = Date.now();
  const antes = quitada - 200;
  const despues = quitada + 200;
  const g = guards({
    tombstones: new Map([["b", { at: quitada, echoed: true }]]),
  });

  // La respuesta que se pidió ANTES del borrado sigue trayendo la fila.
  const rezagada = mergeSnapshot(local.slice(0, 1), local, g, { askedAt: antes });
  check("una respuesta rezagada no resucita lo quitado", ids(rezagada) === "a", {
    ids: ids(rezagada),
  });

  // El fallo real era este: bastaba UNA respuesta limpia para soltar el veto, y
  // la siguiente rezagada devolvía el artículo a la pantalla.
  const limpia = mergeSnapshot(rezagada, [item("a")], g, { askedAt: antes });
  const otraRezagada = mergeSnapshot(limpia, local, g, { askedAt: antes });
  check(
    "y sigue sin volver tras una respuesta limpia por medio",
    ids(otraRezagada) === "a",
    { ids: ids(otraRezagada) },
  );
  check(
    "ni con la página que devuelve una acción, que no dice cuándo se leyó",
    ids(mergeSnapshot(limpia, local, g)) === "a",
  );

  // Pedida después, ya no puede ser vieja: si la trae, es que la han recuperado.
  const recuperada = mergeSnapshot(limpia, local, g, { askedAt: despues });
  check(
    "pero si la trae una lectura pedida DESPUÉS, es que ha vuelto",
    ids(recuperada) === "a,b",
    { ids: ids(recuperada) },
  );
}

// ── Un alta reciente no se borra por una lectura vieja ──────────────────────
seccion("Añadir un artículo");
{
  // La trae Realtime mientras hay una lectura en el aire.
  const local = [item("a"), item("nuevo", { position: 9 })];
  const llego = Date.now();
  const g = () => guards({ touched: new Map([["nuevo", llego]]) });

  const conAlta = mergeSnapshot(local, [item("a")], g(), {
    askedAt: llego - 200,
  });
  check(
    "una lectura pedida antes del alta no se lleva el artículo nuevo",
    ids(conAlta) === "a,nuevo",
    { ids: ids(conAlta) },
  );
  const sinAlta = mergeSnapshot(local, [item("a")], g(), {
    askedAt: llego + 200,
  });
  check(
    "pedida después, lo que el servidor no tiene desaparece",
    ids(sinAlta) === "a",
    { ids: ids(sinAlta) },
  );

  // La apuntada aquí y sin confirmar no depende de los tiempos: puede llevar una
  // hora esperando cobertura.
  const propia = guards({
    pending: pendiente((box) => createRow(box, local[1], Date.now())),
  });
  check(
    "lo apuntado aquí y sin enviar no se lo lleva ninguna lectura",
    ids(
      mergeSnapshot(local, [item("a")], propia, { askedAt: llego + 9_000 }),
    ) === "a,nuevo",
  );

  // Y la memoria de lo reciente no crece sin fin.
  const podada = guards({
    touched: new Map([["viejo", Date.now() - PAYLOAD_GRACE_MS - 1_000]]),
  });
  mergeSnapshot([], [], podada);
  check("la memoria de lo reciente se poda", podada.touched.size === 0);
}

// ── Lo hecho aquí y sin confirmar: manda lo local ──────────────────────────
seccion("Lo hecho aquí y sin confirmar");
{
  const local = [item("a", { isChecked: true, quantity: 3, position: 5 })];
  const servidor = [
    item("a", {
      isChecked: false,
      quantity: 2,
      position: 0,
      name: "NOMBRE NUEVO",
      categoryName: "Lácteos",
    }),
  ];

  const now = Date.now();
  const todo = pendiente((box) =>
    changeRow(box, local[0], { checked: true, quantity: 3, position: 5 }, now),
  );
  const ocupada = mergeSnapshot(local, servidor, guards({ pending: todo }));
  check(
    "no pisa el marcado ni la cantidad de una fila que se está escribiendo",
    ocupada[0].isChecked === true && ocupada[0].quantity === 3,
    ocupada[0],
  );
  check(
    "ni su posición (un reorden a medio guardar no salta)",
    ocupada[0].position === 5,
    ocupada[0],
  );
  check(
    "pero sí trae lo que solo sabe el servidor (categoría, nombre)",
    ocupada[0].categoryName === "Lácteos" && ocupada[0].name === "NOMBRE NUEVO",
    ocupada[0],
  );

  const soloMarcada = pendiente((box) =>
    changeRow(box, local[0], { checked: true }, now),
  );
  const mezclada = mergeSnapshot(
    local,
    servidor,
    guards({ pending: soloMarcada }),
  );
  check(
    "y solo protege lo tocado: la cantidad que cambió la pareja sí entra",
    mezclada[0].isChecked === true && mezclada[0].quantity === 2,
    mezclada[0],
  );

  const libre = mergeSnapshot(local, servidor, guards());
  check(
    "sin nada pendiente, manda el servidor",
    libre[0].isChecked === false && libre[0].quantity === 2,
    libre[0],
  );
}

// ── Cambio ajeno durante una lectura ───────────────────────────────────────
/*
  El que faltaba (auditoría del 23-sep-2026). En el móvil A salta el latido y
  sale una cura; 100 ms después B marca «Leche» y el cambio llega a A por
  Realtime, que la pinta marcada; 200 ms más tarde llega la respuesta de la cura,
  leída ANTES del cambio de B, con «Leche» sin marcar. Sin salvaguarda, A volvía
  a verla pendiente hasta el siguiente latido, y con la cantidad era peor: el
  siguiente «+» de A escribía sobre el número viejo, pisando el de B. Con ~40
  latidos por móvil en una compra de veinte minutos, pasaba más de una vez.
*/
seccion("Cambio ajeno durante una lectura");
{
  // A ya aplicó el cambio de B (marcada, 2 ud); la cura trae lo de antes.
  const local = [item("a", { isChecked: true, quantity: 2 })];
  const curaVieja = [item("a", { isChecked: false, quantity: 3 })];

  const llego = Date.now();
  const g = () => guards({ touched: new Map([["a", llego]]) });
  const r = mergeSnapshot(local, curaVieja, g(), { askedAt: llego - 200 });
  check(
    "una cura pedida antes del cambio de la pareja no lo deshace",
    r[0].isChecked === true && r[0].quantity === 2,
    r[0],
  );
  const r2 = mergeSnapshot(local, curaVieja, g(), { askedAt: llego + 200 });
  check(
    "pedida después, manda el servidor (no se congela lo local)",
    r2[0].isChecked === false && r2[0].quantity === 3,
    r2[0],
  );
}

// ── Cambios sueltos de Realtime ────────────────────────────────────────────
seccion("Cambio suelto de Realtime");
{
  const row = (over: Partial<ListItemRealtimeRow> = {}): ListItemRealtimeRow => ({
    id: "a",
    list_id: "lista",
    product_id: null,
    name: "ROTULO DE LA FILA",
    // `numeric` de Postgres puede llegar como cadena.
    quantity: "2.50",
    unit: null,
    is_checked: true,
    added_by: null,
    position: 4,
    created_at: "2026-07-30T11:00:00.000Z",
    ...over,
  });

  const libre = mergeDeltaInto(item("a", { productId: null }), row());
  check("la cantidad llega como número", libre.quantity === 2.5, libre);
  check("el marcado se aplica", libre.isChecked === true, libre);
  check("la posición se aplica", libre.position === 4, libre);
  check(
    "en un texto libre, el nombre de la fila es el que vale",
    libre.name === "ROTULO DE LA FILA",
    libre,
  );

  // Con producto vinculado el nombre que se ve es el del PRODUCTO: la columna de
  // la fila es solo el rótulo del alta y puede haber quedado desfasada al
  // renombrar desde el inventario. Pisarlo devolvería el nombre viejo.
  const vinculado = mergeDeltaInto(
    item("a", { productId: "p1", name: "Aceite de oliva virgen extra" }),
    row({ product_id: "p1", name: "Aceite" }),
  );
  check(
    "con producto vinculado NO se pisa el nombre vivo",
    vinculado.name === "Aceite de oliva virgen extra",
    vinculado,
  );
}

// ── Orden ──────────────────────────────────────────────────────────────────
seccion("Orden de la lista");
{
  const desordenados = [
    item("cogido", { isChecked: true, position: 0 }),
    item("segundo", { position: 2 }),
    item("primero", { position: 1 }),
  ];
  const ordenados = sortSyncedItems(desordenados);
  check(
    "lo pendiente va antes de lo que ya está en el carro",
    ids(ordenados) === "primero,segundo,cogido",
    { ids: ids(ordenados) },
  );

  const enElPasillo = sortSyncedItems(desordenados, { checkedLast: false });
  check(
    "en el modo compra manda la posición (los cogidos los agrupa el pasillo)",
    ids(enElPasillo) === "cogido,primero,segundo",
    { ids: ids(enElPasillo) },
  );

  const empate = sortSyncedItems([
    item("nuevo", { position: 1, createdAt: "2026-07-30T12:00:00.000Z" }),
    item("antiguo", { position: 1, createdAt: "2026-07-30T09:00:00.000Z" }),
  ]);
  check(
    "a igual posición, desempata la antigüedad",
    ids(empate) === "antiguo,nuevo",
    { ids: ids(empate) },
  );
}

// ── Lo que se escribe para apuntar ─────────────────────────────────────────
seccion("Cantidad dentro del texto");
{
  // [escrito, nombre, cantidad, unidad]
  const casos: [string, string, number | null, string | null][] = [
    ["leche", "leche", null, null],
    ["2 leche", "leche", 2, null],
    ["leche 2", "leche", 2, null],
    ["6 huevos", "huevos", 6, null],
    ["300g arroz", "arroz", 300, "g"],
    ["aceite 1,5 l", "aceite", 1.5, "l"],
    // Los dos fallos que lo trajeron aquí. El «de» es del castellano, no del
    // producto, y el nombre puede tener más de una palabra.
    ["1 kg de tomates", "tomates", 1, "kg"],
    ["300g de arroz", "arroz", 300, "g"],
    ["2 litros de leche", "leche", 2, "l"],
    ["500 g d'arròs", "arròs", 500, "g"],
    ["2 yogures griegos", "yogures griegos", 2, null],
    ["2 latas de atún", "latas de atún", 2, null],
    // El punto de los miles. Con una medida grande es el de los decimales.
    ["1.500 g de patatas", "patatas", 1500, "g"],
    ["1.500 kg de patatas", "patatas", 1.5, "kg"],
    ["1 kg. de patatas", "patatas", 1, "kg"],
    ["6 unidades de yogur", "yogur", 6, "ud"],
    // La equis de multiplicar no es parte del nombre.
    ["pan x2", "pan", 2, null],
    ["leche x 2", "leche", 2, null],
    ["2x pan", "pan", 2, null],
    // Números que SON del nombre. Partirlos crea otro producto.
    ["7 up", "7 up", null, null],
    ["7 up zero", "7 up zero", null, null],
    ["3 en uno", "3 en uno", null, null],
    ["1906 reserva especial", "1906 reserva especial", null, null],
    ["papel 12 rollos", "papel 12 rollos", null, null],
    ["vino 75cl", "vino 75cl", null, null],
    ["queso 2x250g", "queso 2x250g", null, null],
    // Sin nombre no hay nada que apuntar: a medio teclear no sale un «kg».
    ["2 kg", "2 kg", null, null],
    ["2 kg de", "2 kg de", null, null],
    // Con letra, como se dicta y como te lo escribe otra persona.
    ["dos leches", "leches", 2, null],
    ["medio kilo de carne", "carne", 0.5, "kg"],
    ["1/4 kg de gambas", "gambas", 0.25, "kg"],
    ["un kilo y medio de patatas", "patatas", 1.5, "kg"],
    ["litro de leche", "leche", 1, "l"],
    ["una docena de huevos", "huevos", 12, "ud"],
    ["un par de pimientos", "pimientos", 2, null],
    ["200 de jamón york", "jamón york", 200, "g"],
    // Media sandía no es una sandía y media, y un cuarto de pollo no son 250 g.
    ["media sandía", "media sandía", null, null],
    ["un cuarto de pollo", "un cuarto de pollo", null, null],
    // La cantidad aparte, detrás.
    ["Leche, 6 l", "Leche", 6, "l"],
    ["Leche (2)", "Leche", 2, null],
    ["Leche: 2", "Leche", 2, null],
    ["Leche - 2", "Leche", 2, null],
    ["huevos, una docena", "huevos", 12, "ud"],
    ["12 huevos camperos, 2 ud", "12 huevos camperos", 2, "ud"],
    ["2 botes de tomate, 400 g", "botes de tomate, 400 g", 2, null],
    ["Atún: 3 latas", "latas de atún", 3, null],
    ["La Casera 2 botellas", "botellas de La Casera", 2, null],
    ["levadura, 1 sobre", "sobre de levadura", 1, null],
    // Sin decir cuántos, el envase es del nombre.
    ["atún en lata", "atún en lata", null, null],
    ["2 atún en lata", "atún en lata", 2, null],
    ["200 g de atún en lata", "atún en lata", 200, "g"],
  ];
  for (const [escrito, name, quantity, unit] of casos) {
    const r = parseQuantityFromText(escrito);
    check(
      `«${escrito}» → «${name}»${quantity === null ? "" : ` · ${quantity} ${unit ?? "(sin unidad)"}`}`,
      r.name === name && r.quantity === quantity && r.unit === unit,
      r,
    );
  }
}

seccion("Lo escrito, con el catálogo delante");
{
  const producto = (name: string, packSize: number | null = null): CatalogProduct => ({
    id: `p-${normalizeName(name)}`,
    name,
    normalizedName: normalizeName(name),
    defaultUnit: "ud",
    defaultLocation: "pantry",
    purchaseCount: 0,
    packSize,
    icon: null,
    categoryName: null,
    categoryIcon: null,
    categorySort: 0,
  });
  const catalogo = [
    producto("Leche"),
    producto("Tomates"),
    producto("Tomate frito"),
    producto("Limones"),
    producto("Huevos", 12),
    producto("Fresón 500g"),
    producto("Licor 43"),
  ];
  const elegido = (name: string) => catalogo.find((p) => p.name === name)!;

  const entero = readListEntry("fresón 500G", catalogo);
  check(
    "un nombre del catálogo escrito entero no se parte, aunque lleve cifras",
    normalizeName(entero.name) === "freson 500g" && entero.quantity === null,
    entero,
  );
  const suelto = readListEntry("fresas 500 g", catalogo);
  check(
    "y si no está en el catálogo, la cifra sí es la cantidad",
    suelto.name === "fresas" && suelto.quantity === 500 && suelto.unit === "g",
    suelto,
  );

  const conCantidad = readListEntry("2 lec", catalogo, elegido("Leche"));
  check(
    "elegir del desplegable conserva la cantidad escrita",
    conCantidad.name === "Leche" && conCantidad.quantity === 2,
    conCantidad,
  );
  const sinCantidad = readListEntry("licor 4", catalogo, elegido("Licor 43"));
  check(
    "pero «licor 4» + Licor 43 no son cuatro licores",
    sinCantidad.name === "Licor 43" && sinCantidad.quantity === null,
    sinCantidad,
  );

  check(
    "en singular va al producto en plural, y al revés",
    findInCatalog("tomate", catalogo)?.name === "Tomates" &&
      findInCatalog("limón", catalogo)?.name === "Limones" &&
      findInCatalog("leches", catalogo)?.name === "Leche",
    ["tomate", "limón", "leches"].map((n) => findInCatalog(n, catalogo)?.name),
  );
  check(
    "pero no a uno que solo se le parece",
    findInCatalog("Tomate rosa", catalogo) === undefined,
    findInCatalog("Tomate rosa", catalogo),
  );

  const dicho = (name: string, quantity: number | null) => {
    const r = addedLabel({ kind: "free", name, quantity, unit: null }, catalogo);
    return r.amount ? `${r.name} · ${r.amount}` : r.name;
  };
  check("sin cantidad escrita no se dice «1 ud»", dicho("leche", null) === "Leche");
  check("con cantidad, sí", dicho("leche", 2) === "Leche · 2 ud", dicho("leche", 2));
  check(
    "y un pack se dice siempre, que es la sorpresa",
    dicho("huevos", null) === "Huevos · 1 pack = 12 ud" &&
      dicho("huevos", 10) === "Huevos · 10 packs = 120 ud",
    [dicho("huevos", null), dicho("huevos", 10)],
  );
}

// ── La lista por escrito ───────────────────────────────────────────────────
seccion("La lista que se manda");
{
  const fila = (
    name: string,
    [categoryName, categoryIcon, categorySort]: [string, string | null, number],
    extra: Partial<ListItem> = {},
  ): ListItem => ({
    ...item(name),
    name,
    categoryName,
    categoryIcon,
    categorySort,
    categoryId: categoryIcon && categoryName,
    productIcon: null,
    packSize: null,
    ...extra,
  });
  const FRUTA: [string, string, number] = ["Fruta", "🍎", 1];
  const VERDURA: [string, string, number] = ["Verdura", "🥦", 2];
  const LACTEOS: [string, string, number] = ["Lácteos y huevos", "🥛", 5];
  const OTROS: [string, null, number] = ["Otros", null, 9000];
  const pendiente = [
    fila("Huevos", LACTEOS, { quantity: 2, unit: "ud", packSize: 10 }),
    fila("Cable USB", OTROS),
    fila("Patatas", VERDURA, { quantity: 2, unit: "kg" }),
    fila("Plátanos", FRUTA, { quantity: 6, unit: "ud" }),
    fila("Tomates", VERDURA, { quantity: null, unit: "kg" }),
  ];

  const porPasillos = listAsText(pendiente, { grouped: true });
  check(
    "por pasillos, con lo que hay que comprar de cada cosa",
    porPasillos ===
      `Lista de la compra

🍎 Fruta
- Plátanos, 6 ud

🥦 Verdura
- Patatas, 2 kg
- Tomates

🥛 Lácteos y huevos
- Huevos, 2 packs = 20 ud

Otros
- Cable USB`,
    porPasillos,
  );
  const enSuTienda = listAsText(pendiente, {
    grouped: true,
    chainOrder: { "Lácteos y huevos": 1, Verdura: 2, Fruta: 3 },
  });
  check(
    "y en el orden de la tienda elegida",
    enSuTienda.match(/^\S+ (Fruta|Verdura|Lácteos)/gm)?.join() ===
      "🥛 Lácteos,🥦 Verdura,🍎 Fruta",
    enSuTienda,
  );
  const dePieza = listAsText(pendiente, { grouped: false });
  check(
    "sin agrupar va en el orden en que se ve, y sin pasillos",
    dePieza ===
      `Lista de la compra

- Huevos, 2 packs = 20 ud
- Cable USB
- Patatas, 2 kg
- Plátanos, 6 ud
- Tomates`,
    dePieza,
  );

  // [línea, lo que tiene la fila]
  const cantidades: [string, Partial<ListItem>][] = [
    ["- X", { quantity: 1, unit: "ud" }],
    ["- X", { quantity: 1, unit: null }],
    ["- X", { quantity: null, unit: "g" }],
    ["- X, 3 ud", { quantity: 3, unit: null }],
    ["- X, 1 kg", { quantity: 1, unit: "kg" }],
    ["- X, 0,75 kg", { quantity: 0.75, unit: "kg" }],
    // Uno solo se calla, menos si no se adivina qué es «uno».
    ["- X, 1 pack = 10 ud", { quantity: 1, unit: "ud", packSize: 10 }],
    [
      "- X, 1 ud = 500 ml",
      { quantity: 1, content: { size: 500, unit: "ml", estimate: false } },
    ],
    [
      "- X, 3 ud ≈ 600 g",
      { quantity: 3, content: { size: 200, unit: "g", estimate: true } },
    ],
  ];
  for (const [linea, extra] of cantidades) {
    const texto = listAsText([fila("X", OTROS, extra)], { grouped: false });
    check(`una línea: «${linea}»`, texto.endsWith(`\n\n${linea}`), texto);
  }
}

// ── Varias cosas de una vez ────────────────────────────────────────────────
checkReadListText(check, seccion);

// ── Agrupar las curas ──────────────────────────────────────────────────────
seccion("Agrupador de curas");

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Espera a que pase algo, sin contar con cuánto tarda. */
async function cuando(pasa: () => boolean) {
  for (let i = 0; i < 1_000 && !pasa(); i++) await espera(1);
}

{
  let veces = 0;
  const scheduler = createHealScheduler(async () => {
    veces += 1;
  });

  // Quince altas de golpe son quince eventos: UNA lectura.
  for (let i = 0; i < 15; i++) scheduler.schedule(20);
  await espera(80);
  check("una ráfaga de cambios se cura una sola vez", veces === 1, { veces });

  // Gana el plazo más corto: pedir "en 2 s" después de "en 20 ms" no lo retrasa.
  veces = 0;
  scheduler.schedule(20);
  scheduler.schedule(2_000);
  await espera(80);
  check("gana el plazo más corto pedido", veces === 1, { veces });

  scheduler.dispose();
  veces = 0;
  scheduler.schedule(10);
  await espera(50);
  check("al desmontar no se cura más", veces === 0, { veces });

  scheduler.resume();
  scheduler.schedule(10);
  await espera(50);
  check("y al volver a montar (React en desarrollo) sí", veces === 1, { veces });
  scheduler.dispose();
}

{
  // Si el cambio llega MIENTRAS se está leyendo, hay que volver a leer: los datos
  // en vuelo pueden ser anteriores a ese cambio.
  let veces = 0;
  let enCurso = false;
  let solapadas = 0;
  const lenta = createHealScheduler(async () => {
    if (enCurso) solapadas += 1;
    enCurso = true;
    veces += 1;
    await espera(60);
    enCurso = false;
  });

  lenta.schedule(0);
  await espera(20);
  lenta.schedule(0); // llega con la lectura a medias
  await espera(200);
  check("un cambio durante la lectura provoca otra", veces === 2, { veces });
  check("y nunca hay dos lecturas a la vez", solapadas === 0, { solapadas });
  lenta.dispose();
}

{
  // Una cura que falla no puede dejar el agrupador colgado.
  let veces = 0;
  const rota = createHealScheduler(async () => {
    veces += 1;
    throw new Error("sin red");
  });
  rota.schedule(0);
  await espera(50);
  rota.schedule(0);
  await espera(50);
  check("una cura que falla no bloquea las siguientes", veces === 2, { veces });
  rota.dispose();
}

// ── Sin cobertura ──────────────────────────────────────────────────────────
/*
  Un servidor de mentira con una lista dentro y, delante, una red que se puede
  estropear de las tres formas en que falla en un súper: cortada (falla al
  momento), muda (acepta la petición y no contesta nadie) y la peor, la que se
  queda la petición, la cumple y pierde la respuesta. Los tiempos van en
  milésimas de los de verdad.
*/
const LISTA = "lista-1";

function servidorFalso(filas: Item[]) {
  const rows = new Map(filas.map((fila) => [fila.id, { ...fila }]));
  const peticiones: SyncRequest[] = [];
  const estado = {
    red: "bien" as "bien" | "cortada" | "muda" | "pierde la respuesta",
    /** Filas que el servidor no consigue guardar. */
    fallan: new Set<string>(),
    existe: true,
    tarda: 5,
    aLaVez: 0,
    maximo: 0,
  };

  const aplicar = (request: SyncRequest): ChangeResult[] =>
    request.changes.map((c) => {
      const base = { id: c.id, rev: c.rev };
      if (estado.fallan.has(c.id)) return { ...base, status: "error" };
      if (c.removed) {
        rows.delete(c.id);
        return { ...base, status: "ok" };
      }
      const { create } = c;
      if (!rows.has(c.id)) {
        if (!create) return { ...base, status: "gone" };
        const gemela = [...rows.values()].find(
          (r) => !r.isChecked && r.name === create.name,
        );
        if (gemela) {
          gemela.quantity = Math.max(gemela.quantity ?? 0, c.quantity ?? 0);
          return { ...base, status: "merged", rowId: gemela.id };
        }
        rows.set(c.id, item(c.id, { name: create.name }));
      }
      const fila = rows.get(c.id)!;
      if (c.checked !== undefined) fila.isChecked = c.checked;
      if (c.quantity !== undefined) fila.quantity = c.quantity;
      if (c.position !== undefined) fila.position = c.position;
      return { ...base, status: "ok" };
    });

  const post = async (
    request: SyncRequest,
    { signal }: { signal: AbortSignal },
  ): Promise<PostOutcome> => {
    peticiones.push(request);
    estado.aLaVez += 1;
    estado.maximo = Math.max(estado.maximo, estado.aLaVez);
    try {
      if (estado.red === "cortada") throw new TypeError("Failed to fetch");
      if (estado.red === "muda") {
        await new Promise((_, falla) => {
          signal.addEventListener("abort", () => falla(new Error("cortada")));
        });
      }
      await espera(estado.tarda);
      if (!estado.existe) return { kind: "missing" };
      const results = aplicar(request);
      const at = Date.now();
      const items = [...rows.values()].map((r) => ({ ...r })) as never[];
      if (estado.red === "pierde la respuesta") {
        estado.red = "bien";
        throw new TypeError("Failed to fetch");
      }
      return {
        kind: "ok",
        data: { results, at, ...(request.view ? { items } : {}) },
      };
    } finally {
      estado.aLaVez -= 1;
    }
  };
  return { rows, peticiones, estado, post };
}

/**
 * Espera a que no quede ninguna petición en marcha. Si la relectura que pidió el
 * caso anterior contesta en mitad del siguiente, la fila se va de la pantalla
 * antes de tocarla; con el ordenador cargado llegó a pasar.
 */
async function enCalma(servidor: ReturnType<typeof servidorFalso>) {
  // Dos veces seguidas: de una respuesta a la relectura que provoca hay un hueco.
  for (let quieto = 0; quieto < 2; ) {
    await espera(10);
    quieto = servidor.estado.aLaVez === 0 ? quieto + 1 : 0;
  }
}

/** El almacén del móvil: sobrevive a cerrar la app y lo comparten las pestañas. */
function almacen(): DeviceStorage & { textos: Map<string, string> } {
  const textos = new Map<string, string>();
  return {
    textos,
    read: (id) => textos.get(id) ?? null,
    write: (id, value) => {
      if (value === null) textos.delete(id);
      else textos.set(id, value);
    },
    listIds: () => [...textos.keys()],
  };
}

const motor = (
  servidor: ReturnType<typeof servidorFalso>,
  box: DeviceStorage,
  retryMs = [20, 40],
) =>
  createListSync({
    post: servidor.post,
    storage: box,
    timeoutMs: 120,
    slowMs: 40,
    retryMs,
  });

const aFila = (row: ListItemRealtimeRow): Item =>
  item(row.id, {
    productId: row.product_id,
    name: row.name,
    quantity: row.quantity === null ? null : Number(row.quantity),
    isChecked: row.is_checked,
    position: row.position,
    createdAt: row.created_at,
  });

/** Abre la lista en una pantalla, con lo que traía la página. */
function pantalla(
  sync: ListSync,
  copies: DeviceStorage,
  payload: Item[],
  loadedAt = Date.now(),
) {
  const store = createListStore<Item>({
    listId: LISTA,
    view: "lista",
    sync,
    copies,
    payload,
    loadedAt,
    toItem: aFila,
  });
  const cerrar = store.open();
  const noticias: SyncNews[] = [];
  sync.onNews((news) => noticias.push(news));
  return { store, cerrar, noticias, ver: (id: string) => store.items().find((i) => i.id === id) };
}

const fila = (id: string, extra: Partial<Item> = {}): ListItemRealtimeRow => {
  const i = item(id, extra);
  return {
    id,
    list_id: LISTA,
    product_id: i.productId,
    name: i.name,
    quantity: i.quantity,
    unit: i.unit,
    is_checked: i.isChecked,
    added_by: null,
    position: i.position,
    created_at: i.createdAt,
  };
};

seccion("Marcar sin cobertura");
{
  const compra = [item("leche"), item("pan", { position: 1 })];
  const servidor = servidorFalso(compra);
  const box = almacen();
  const copias = almacen();
  servidor.estado.red = "cortada";

  const sync = motor(servidor, box);
  const p = pantalla(sync, copias, compra);
  p.store.change("leche", { checked: true });
  check("se marca al momento", p.ver("leche")?.isChecked === true);
  await espera(120);
  check(
    "y sigue marcada aunque los envíos fallen",
    p.ver("leche")?.isChecked === true,
    p.ver("leche"),
  );
  check(
    "la pantalla puede decir que no hay conexión y que queda algo",
    sync.status(LISTA).offline && sync.status(LISTA).pending === 1,
    sync.status(LISTA),
  );
  p.cerrar();

  // Se cierra la app y se vuelve a abrir, todavía sin red: la página es la que
  // guardó el service worker, de antes de marcar nada.
  const otro = motor(servidor, box);
  const q = pantalla(otro, copias, compra, Date.now() - 60_000);
  check(
    "al cerrar y volver a abrir sin red, sigue marcada",
    q.ver("leche")?.isChecked === true && q.ver("pan")?.isChecked === false,
    q.store.items(),
  );

  servidor.estado.red = "bien";
  otro.wake();
  await espera(60);
  check(
    "al volver la cobertura llega al servidor",
    servidor.rows.get("leche")?.isChecked === true,
    servidor.rows.get("leche"),
  );
  check(
    "y no queda nada por enviar",
    otro.status(LISTA).pending === 0 &&
      !otro.status(LISTA).offline &&
      box.textos.size === 0,
    otro.status(LISTA),
  );
  q.cerrar();

  // Y otra vez sin red: lo que se marcó ya no está «pendiente», así que solo lo
  // recuerda la copia de la lista. La página guardada sigue siendo la vieja.
  servidor.estado.red = "cortada";
  const r = pantalla(motor(servidor, box), copias, compra, Date.now() - 60_000);
  check(
    "lo ya enviado también se recuerda al abrir sin red",
    r.ver("leche")?.isChecked === true,
    r.store.items(),
  );
  r.cerrar();
}
{
  // Sin red, cada toque es un envío que falla. Contarlos como tiempo sin
  // cobertura haría esperar lo máximo a quien más ha marcado.
  const compra = ["a", "b", "c", "d", "e"].map((id) => item(id));
  const servidor = servidorFalso(compra);
  const p = pantalla(motor(servidor, almacen(), [20, 40, 5_000]), almacen(), compra);
  await espera(30);
  servidor.estado.red = "cortada";
  for (const { id } of compra) {
    p.store.change(id, { checked: true });
    await espera(5);
  }
  servidor.estado.red = "bien";
  await espera(100);
  check(
    "marcar muchas cosas seguidas sin red no retrasa que lleguen",
    [...servidor.rows.values()].every((r) => r.isChecked),
    [...servidor.rows.values()].map((r) => r.isChecked),
  );
  p.cerrar();
}

seccion("Una respuesta que se pierde");
{
  // El servidor lo guarda y el móvil no se entera: hay que repetir, y repetir no
  // puede duplicar ni sumar dos veces.
  const servidor = servidorFalso([item("leche", { quantity: 2 })]);
  const p = pantalla(motor(servidor, almacen()), almacen(), [
    item("leche", { quantity: 2 }),
  ]);
  await espera(30);
  servidor.estado.red = "pierde la respuesta";
  p.store.create({ name: "PAN", productId: null, quantity: 3, unit: null });
  await espera(100);
  const panes = () => p.store.items().filter((i) => i.name === "PAN");
  const [pan] = panes();
  check(
    "un alta repetida no se duplica",
    servidor.rows.size === 2 && servidor.rows.get(pan.id)?.quantity === 3,
    [...servidor.rows.values()],
  );
  check(
    "y en pantalla hay una, al final",
    panes().length === 1 && p.store.items().at(-1) === pan && pan.position === 1,
    p.store.items(),
  );

  servidor.estado.red = "pierde la respuesta";
  p.store.remove(pan.id);
  await espera(100);
  check(
    "y quitarla tampoco falla a la segunda",
    servidor.rows.size === 1 && ids(p.store.items()) === "leche",
  );
  p.cerrar();
}

seccion("Cambiar de idea mientras viaja");
{
  const servidor = servidorFalso([item("leche")]);
  const box = almacen();
  const sync = motor(servidor, box);
  const p = pantalla(sync, almacen(), [item("leche")]);
  await espera(30);
  servidor.estado.tarda = 25;

  p.store.change("leche", { checked: true });
  await espera(10); // ya ha salido
  p.store.change("leche", { checked: false });
  await espera(120);
  check(
    "marcar y desmarcar deja lo último que se pulsó",
    servidor.rows.get("leche")?.isChecked === false &&
      p.ver("leche")?.isChecked === false,
    servidor.rows.get("leche"),
  );
  check("sin nada pendiente", sync.status(LISTA).pending === 0);

  // Un toque que no cambia lo que ya viaja no se repite.
  const antes = servidor.peticiones.length;
  p.store.change("leche", { checked: true });
  await espera(10);
  p.store.change("leche", { checked: false });
  p.store.change("leche", { checked: true });
  await espera(120);
  check(
    "y si se vuelve a lo que ya había salido, no se manda otra vez",
    servidor.rows.get("leche")?.isChecked === true &&
      servidor.peticiones.slice(antes).filter((r) => r.changes.length > 0)
        .length === 1,
    servidor.peticiones.slice(antes),
  );
  p.cerrar();
}
{
  const compra = [item("leche"), item("sal")];
  const servidor = servidorFalso(compra);
  const p = pantalla(motor(servidor, almacen()), almacen(), compra);
  await espera(30);
  servidor.estado.tarda = 25;

  // Lo que se toca de un alta mientras viaja ya no es un alta: si la otra persona
  // la quita entre medias, mandarla otra vez como nueva la devolvería a la lista.
  p.store.create({ name: "PAN", productId: null, quantity: 1, unit: null });
  const { id } = p.store.items().find((i) => i.name === "PAN")!;
  await espera(5);
  p.store.change(id, { quantity: 3 });
  await cuando(() => servidor.rows.has(id));
  servidor.rows.delete(id);
  await espera(90);
  check(
    "lo que se cambia de un alta mientras viaja no la resucita si la quitan",
    !servidor.rows.has(id) && !p.ver(id),
    [...servidor.rows.keys()],
  );

  // La otra persona ya la había quitado, y aquí también se quita.
  await enCalma(servidor);
  servidor.rows.delete("leche");
  p.store.change("leche", { checked: true });
  await espera(5);
  p.store.remove("leche");
  await espera(90);
  check(
    "lo que han quitado los dos no se cuenta como una pérdida",
    !p.noticias.some((n) => n.gone.some((c) => c.id === "leche")),
    p.noticias,
  );

  // La misma situación, pero aquí se pulsa «Deshacer»: se quiere de vuelta.
  await enCalma(servidor);
  servidor.rows.delete("sal");
  p.store.change("sal", { checked: true });
  await espera(5);
  p.store.restore(p.store.remove("sal")!);
  await espera(120);
  check(
    "y «Deshacer» la recupera aunque ya no estuviera",
    servidor.rows.has("sal") && !!p.ver("sal"),
    [...servidor.rows.keys()],
  );
  p.cerrar();
}

seccion("Cantidades");
{
  const servidor = servidorFalso([item("huevos", { quantity: 1 })]);
  const sync = motor(servidor, almacen());
  const p = pantalla(sync, almacen(), [item("huevos", { quantity: 1 })]);
  await espera(30);
  const antes = servidor.peticiones.length;
  for (let i = 0; i < 5; i++) {
    p.store.step("huevos", (h) => (h.quantity ?? 0) + 1);
    // Tres en el mismo render y dos a la velocidad de un dedo.
    if (i >= 2) await espera(60);
  }
  check(
    "cinco toques seguidos suman cinco, aunque caigan en el mismo render",
    p.ver("huevos")?.quantity === 6,
    p.ver("huevos"),
  );
  await espera(750);
  const envios = servidor.peticiones
    .slice(antes)
    .filter((r) => r.changes.length > 0);
  check(
    "y son un solo envío, con el número final",
    envios.length === 1 && servidor.rows.get("huevos")?.quantity === 6,
    envios,
  );

  // Cerrar la app con el dedo aún caliente no espera al debounce.
  p.store.step("huevos", (h) => (h.quantity ?? 0) + 1);
  sync.hurryAll();
  await espera(40);
  check(
    "al irse a segundo plano sale ya",
    servidor.rows.get("huevos")?.quantity === 7,
    servidor.rows.get("huevos"),
  );
  p.cerrar();

  const adelantado = pendiente((b) =>
    changeRow(b, item("a"), { quantity: 2 }, Date.now() + 3_600_000),
  );
  check(
    "si el móvil corrige su reloj hacia atrás, no espera una hora",
    dueChanges(adelantado, Date.now()).length === 1,
  );
}

seccion("Reordenar");
{
  const compra = ["a", "b", "c", "d"].map((id, position) => item(id, { position }));
  const servidor = servidorFalso(compra);
  const p = pantalla(motor(servidor, almacen()), almacen(), compra);
  await espera(30);
  const antes = servidor.peticiones.length;
  p.store.reorder(["a", "c", "b", "d"]);
  check("se ve al momento", ids(p.store.items()) === "a,c,b,d", ids(p.store.items()));
  await espera(50);
  const enviados = servidor.peticiones.slice(antes).flatMap((r) => r.changes);
  check(
    "y solo se envían las filas que se han movido",
    enviados.map((c) => c.id).sort().join() === "b,c" &&
      servidor.rows.get("c")?.position === 1,
    enviados,
  );
  p.cerrar();
}

seccion("Añadir y quitar sin que haya salido");
{
  const servidor = servidorFalso([item("leche")]);
  const sync = motor(servidor, almacen());
  const p = pantalla(sync, almacen(), [item("leche")]);
  await espera(30);
  const antes = servidor.peticiones.length;
  const apunta = () => {
    p.store.create({ name: "PAN", productId: null, quantity: 1, unit: null });
    return p.store.items().find((i) => i.name === "PAN")!.id;
  };
  p.store.remove(apunta());
  await espera(60);
  check(
    "lo que se añade y se quita antes de salir no molesta al servidor",
    servidor.peticiones.length === antes && sync.status(LISTA).pending === 0,
    servidor.peticiones.slice(antes),
  );

  // Si llegó a intentarse, puede que el servidor lo tenga: hay que decírselo.
  servidor.estado.red = "pierde la respuesta";
  const enviado = apunta();
  await espera(12);
  p.store.remove(enviado);
  await espera(120);
  check(
    "y si pudo llegar, se quita también allí",
    servidor.rows.size === 1 && ids(p.store.items()) === "leche",
    [...servidor.rows.keys()],
  );

  const quitada = pendiente(
    (b) => removeRow(b, item("a"), 1),
    (b) => changeRow(b, item("a"), { checked: true }, 2),
  );
  check(
    "lo que se ha quitado no se puede marcar después",
    quitada.get("a")?.removed === true && quitada.get("a")?.checked === undefined,
    [...quitada],
  );

  // Una compra entera apuntada en el sótano. Con `keepalive` el navegador limita
  // lo que pesa cada petición: de una vez, no saldría ninguna.
  servidor.estado.red = "cortada";
  for (let i = 0; i < MAX_CHANGES * 2 + 1; i++) {
    p.store.create({ name: `COSA ${i}`, productId: null, quantity: 1, unit: null });
  }
  await espera(10);
  servidor.estado.red = "bien";
  await sync.flush(LISTA);
  check(
    "muchas cosas de golpe van en varias tandas y llegan todas",
    servidor.rows.size === MAX_CHANGES * 2 + 2 &&
      servidor.peticiones.every((r) => r.changes.length <= MAX_CHANGES),
    { filas: servidor.rows.size, tandas: servidor.peticiones.map((r) => r.changes.length) },
  );
  p.cerrar();
}

seccion("Deshacer");
{
  const compra = [item("leche", { quantity: 4, position: 3 }), item("pan")];
  const servidor = servidorFalso(compra);
  const p = pantalla(motor(servidor, almacen()), almacen(), compra);
  await espera(30);

  // Con el borrado ya hecho en el servidor.
  const quitada = p.store.remove("leche")!;
  await espera(40);
  check("quitar llega enseguida al servidor", !servidor.rows.has("leche"));
  p.store.restore(quitada);
  await espera(40);
  check(
    "deshacer la devuelve igual: mismo id, cantidad y sitio",
    servidor.rows.get("leche")?.quantity === 4 &&
      servidor.rows.get("leche")?.position === 3,
    servidor.rows.get("leche"),
  );
  // El eco del borrado llega tarde, cuando ya se ha recuperado.
  p.store.onDelta({ type: "delete", id: "leche" });
  check("y el eco atrasado del borrado no se la lleva", !!p.ver("leche"));

  // Sin red: quitar y arrepentirse antes de que salga nada.
  servidor.estado.red = "cortada";
  const pan = p.store.remove("pan")!;
  await espera(50);
  p.store.restore(pan);
  servidor.estado.red = "bien";
  await espera(120);
  check(
    "sin cobertura, deshacer tampoco pierde la fila",
    servidor.rows.has("pan") && !!p.ver("pan"),
    [...servidor.rows.keys()],
  );
  p.cerrar();
}

seccion("Lo que ha hecho entre tanto la otra persona");
{
  const compra = [item("leche"), item("pan", { position: 1 })];
  const servidor = servidorFalso(compra);
  const sync = motor(servidor, almacen());
  const p = pantalla(sync, almacen(), compra);
  await espera(30);

  // Los dos apuntan lo mismo sin verse.
  servidor.rows.set("suya", item("suya", { name: "HUEVOS", quantity: 2 }));
  p.store.create({ name: "HUEVOS", productId: null, quantity: 1, unit: null });
  await espera(80);
  const huevos = (rows: Item[]) => rows.filter((i) => i.name === "HUEVOS");
  check(
    "el mismo artículo apuntado por los dos se queda en una fila",
    huevos([...servidor.rows.values()]).length === 1 &&
      huevos(p.store.items()).length === 1,
    p.store.items(),
  );
  check(
    "sin sumar cantidades: son los mismos huevos",
    p.ver("suya")?.quantity === 2,
    p.ver("suya"),
  );

  // Quien está sin red marca algo que la otra persona ya ha comprado.
  servidor.estado.red = "cortada";
  p.store.change("pan", { checked: true });
  await espera(40);
  servidor.rows.delete("pan");
  servidor.estado.red = "bien";
  // Y vuelve a perder la red nada más saberlo: no hay relectura que lo arregle.
  const corta = sync.onNews((n) => {
    if (n.gone.length > 0) servidor.estado.red = "cortada";
  });
  await espera(120);
  corta();
  check(
    "marcar algo que ya no está lo quita de la pantalla, y se cuenta",
    !p.ver("pan") &&
      p.noticias.some((n) => n.gone.some((c) => c.id === "pan")) &&
      sync.status(LISTA).pending === 0,
    p.noticias.at(-1),
  );
  p.cerrar();
}

seccion("Lo que el servidor no puede guardar");
{
  const servidor = servidorFalso([item("leche"), item("pan")]);
  const sync = motor(servidor, almacen());
  const p = pantalla(sync, almacen(), [item("leche"), item("pan")]);
  await espera(30);
  servidor.estado.fallan.add("leche");
  p.store.change("leche", { checked: true });
  p.store.change("pan", { checked: true });
  await espera(40);
  check(
    "un cambio que falla no arrastra a los demás",
    servidor.rows.get("pan")?.isChecked === true,
  );
  await espera(400);
  const intentos = servidor.peticiones.filter((r) =>
    r.changes.some((c) => c.id === "leche"),
  ).length;
  check(`se insiste ${MAX_TRIES} veces y no para siempre`, intentos === MAX_TRIES, {
    intentos,
  });
  check(
    "y entonces se avisa y la pantalla vuelve a decir la verdad",
    p.noticias.some((n) => n.lost.some((c) => c.id === "leche")) &&
      p.ver("leche")?.isChecked === false,
    p.ver("leche"),
  );

  servidor.estado.existe = false;
  const antes = p.noticias.length;
  p.store.change("pan", { checked: false });
  await espera(40);
  check(
    "si la lista ya no es suya, no se insiste ni se dice qué había",
    sync.status(LISTA).pending === 0 && p.noticias.length === antes,
    p.noticias.slice(antes),
  );
  p.cerrar();
}

seccion("Una red que no contesta");
{
  const servidor = servidorFalso([item("leche")]);
  const sync = motor(servidor, almacen());
  const p = pantalla(sync, almacen(), [item("leche")]);
  await espera(30);
  servidor.estado.red = "muda";
  p.store.change("leche", { checked: true });
  await espera(20);
  check("al principio no se dice nada", !sync.status(LISTA).offline);
  await espera(40);
  check("pasado un rato se cuenta como sin conexión", sync.status(LISTA).offline);

  // Vuelve la cobertura con la petición todavía colgada.
  servidor.estado.red = "bien";
  sync.wake();
  await espera(30);
  check(
    "al volver no se espera a que caduque la colgada",
    servidor.rows.get("leche")?.isChecked === true &&
      !sync.status(LISTA).offline,
    servidor.rows.get("leche"),
  );

  // Y si nadie avisa de que ha vuelto (el navegador casi nunca se entera cuando
  // hay una raya de cobertura), la colgada se corta sola.
  servidor.estado.red = "muda";
  p.store.change("leche", { checked: false });
  await espera(10);
  servidor.estado.red = "bien";
  await espera(230);
  check(
    "una petición colgada se corta sola y se repite",
    servidor.rows.get("leche")?.isChecked === false,
    servidor.rows.get("leche"),
  );
  p.cerrar();
}
{
  // Se sale de la lista sin cobertura y se vuelve a ella más tarde, con red.
  const sync = motor(servidorFalso([item("leche")]), almacen());
  sync.lostConnection();
  const dejaDeMirar = sync.subscribe(() => {});
  sync.wake();
  check(
    "con el aviso a la vista no se quita hasta que algo llega de verdad",
    sync.status(LISTA).offline,
  );
  dejaDeMirar();
  sync.wake();
  check("y si nadie lo mira, no espera a la próxima visita", !sync.status(LISTA).offline);
}

seccion("Abrir la lista sin cobertura");
{
  // La página guardada es de esta mañana; desde entonces han apuntado huevos.
  const servidor = servidorFalso([item("leche"), item("huevos")]);
  servidor.estado.red = "cortada";
  const p = pantalla(motor(servidor, almacen()), almacen(), [item("leche")]);
  await espera(60);
  check("se ve lo que había", ids(p.store.items()) === "leche");
  servidor.estado.red = "bien";
  await espera(90);
  check(
    "y al volver se pone al día sola, sin tocar nada",
    ids(p.store.items()) === "leche,huevos",
    ids(p.store.items()),
  );
  p.cerrar();
}
{
  // Se apuntó algo sin red en la lista de otro hogar y se cerró la app.
  const servidor = servidorFalso([item("leche")]);
  const box = almacen();
  box.write(
    "lista-2",
    serializeOutbox(pendiente((b) => changeRow(b, item("leche"), { checked: true }, 1))),
  );
  const sync = motor(servidor, box);
  sync.wake();
  await espera(40);
  check(
    "al abrir la app sale lo pendiente de cualquier lista, sin entrar en ella",
    servidor.peticiones[0]?.listId === "lista-2" && box.textos.size === 0,
    servidor.peticiones,
  );
}
{
  const servidor = servidorFalso([item("leche")]);
  servidor.estado.red = "cortada";
  const marcada = [item("leche", { isChecked: true })];
  const copias = almacen();
  copias.write(LISTA, serializeCopy(marcada, Date.now() - 10_000));
  const p = pantalla(motor(servidor, almacen()), copias, [item("leche")]);
  check(
    "si la página es más nueva que la copia, manda la página",
    p.ver("leche")?.isChecked === false,
    p.ver("leche"),
  );

  // Lo que ha hecho la otra persona también se recuerda, aunque se salga ya.
  p.store.onDelta({
    type: "update",
    id: "leche",
    row: fila("leche", { quantity: 6 }),
  });
  p.cerrar();
  const vieja = Date.now() - 60_000;
  const q = pantalla(motor(servidor, almacen()), copias, [item("leche")], vieja);
  check(
    "la copia lleva también lo que llegó de otro móvil justo antes de salir",
    q.ver("leche")?.quantity === 6,
    q.ver("leche"),
  );
  q.cerrar();
}
{
  const servidor = servidorFalso([item("leche")]);
  const sync = motor(servidor, almacen());
  const copias = almacen();
  const p = pantalla(sync, copias, [item("leche")]);
  await espera(30);
  p.store.change("leche", { checked: true });
  await sync.flush(LISTA);
  // Aquí el móvil mata la app: no da tiempo ni a cerrar la pantalla.
  check(
    "lo confirmado pasa a la copia en el momento, por si se cierra la app",
    parseCopy(copias.read(LISTA))?.rows[0].isChecked === true,
    copias.read(LISTA),
  );
  p.cerrar();
}
{
  // En casa se abre un momento y se sale; en el súper, sin red, la página que hay
  // guardada es de antes.
  const servidor = servidorFalso([]);
  servidor.estado.red = "cortada";
  const copias = almacen();
  const hoy = pantalla(motor(servidor, almacen()), copias, [
    item("leche"),
    item("huevos", { position: 1 }),
  ]);
  hoy.cerrar();
  const p = pantalla(
    motor(servidor, almacen()),
    copias,
    [item("leche")],
    Date.now() - 60_000,
  );
  check(
    "lo último que se vio se recuerda, aunque no se tocara nada",
    ids(p.store.items()) === "leche,huevos",
    ids(p.store.items()),
  );
  p.cerrar();
}
{
  // La sesión se acaba con la lista abierta: se borra lo del móvil y después, al
  // salir a la página de entrar, se desmonta la pantalla.
  const servidor = servidorFalso([item("leche")]);
  const copias = almacen();
  const p = pantalla(motor(servidor, almacen()), copias, [item("leche")]);
  await espera(350);
  copias.textos.clear();
  p.cerrar();
  check(
    "y si se ha borrado al cerrar la sesión, salir no la vuelve a escribir",
    copias.textos.size === 0,
    [...copias.textos.values()],
  );
}

seccion("Las páginas guardadas");
await checkSavedPages(check);

seccion("Finalizar la compra con algo sin enviar");
{
  const servidor = servidorFalso([item("leche"), item("pan")]);
  const sync = motor(servidor, almacen());
  const p = pantalla(sync, almacen(), [item("leche"), item("pan")]);
  await espera(30);
  p.store.step("leche", () => 9);
  p.store.change("pan", { checked: true });
  check("con red, espera a que esté todo", (await sync.flush(LISTA)) === true);
  check(
    "incluida la cantidad que aún esperaba",
    servidor.rows.get("leche")?.quantity === 9 &&
      servidor.rows.get("pan")?.isChecked === true,
    [...servidor.rows.values()],
  );

  servidor.estado.red = "cortada";
  p.store.change("leche", { checked: true });
  const empieza = Date.now();
  check("sin red, contesta que no", (await sync.flush(LISTA)) === false);
  check("y sin hacer esperar a los reintentos", Date.now() - empieza < 60);
  check("sin perder lo marcado", p.ver("leche")?.isChecked === true);

  p.store.discard(["leche"]);
  check(
    "lo que ha pasado al inventario sale de la lista y de lo pendiente",
    !p.ver("leche") && sync.status(LISTA).pending === 0,
  );
  p.store.onDelta({
    type: "update",
    id: "leche",
    row: fila("leche", { isChecked: true }),
  });
  check("y no vuelve por el eco de cuando se marcó", !p.ver("leche"));
  p.cerrar();
}

seccion("De una en una");
{
  // Una lectura pedida antes de un cambio y contestada después lo desharía.
  const servidor = servidorFalso([item("leche"), item("pan")]);
  const sync = motor(servidor, almacen());
  const p = pantalla(sync, almacen(), [item("leche"), item("pan")]);
  servidor.estado.tarda = 15;
  p.store.heal(0);
  await espera(8);
  p.store.change("leche", { checked: true });
  p.store.heal(0);
  p.store.change("pan", { checked: true });
  let parpadeos = 0;
  const mira = setInterval(() => {
    if (!p.ver("leche")?.isChecked || !p.ver("pan")?.isChecked) parpadeos += 1;
  }, 1);
  await espera(150);
  clearInterval(mira);
  check("nunca hay dos peticiones a la vez", servidor.estado.maximo === 1, {
    maximo: servidor.estado.maximo,
  });
  check("y ninguna lectura desmarca lo recién marcado", parpadeos === 0, {
    parpadeos,
  });
  p.cerrar();
}

seccion("Dos pestañas a la vez");
{
  const servidor = servidorFalso([item("leche"), item("pan")]);
  servidor.estado.red = "cortada";
  const box = almacen();
  const una = pantalla(motor(servidor, box), almacen(), [item("leche"), item("pan")]);
  const otra = pantalla(motor(servidor, box), almacen(), [item("leche"), item("pan")]);
  una.store.change("leche", { checked: true });
  otra.store.change("pan", { checked: true });
  check(
    "ninguna borra lo que ha apuntado la otra",
    parseOutbox(box.read(LISTA)).size === 2,
    box.read(LISTA),
  );
  servidor.estado.red = "bien";
  await espera(120);
  check(
    "y se envía todo",
    servidor.rows.get("leche")?.isChecked === true &&
      servidor.rows.get("pan")?.isChecked === true &&
      box.textos.size === 0,
    [...servidor.rows.values()],
  );
  una.cerrar();
  otra.cerrar();
}

seccion("Lo que llega de otro móvil");
{
  const compra = [item("leche"), item("pan", { position: 1 })];
  const servidor = servidorFalso(compra);
  const sync = motor(servidor, almacen());
  const p = pantalla(sync, almacen(), compra);
  await espera(30);

  // Tu pareja quita la leche y pulsa «Deshacer»: para la base son un borrado y
  // un alta con el mismo id. Aquí la fila se quedaba fuera para siempre.
  p.store.onDelta({ type: "delete", id: "leche" });
  check("lo que quita la otra persona se va", !p.ver("leche"));
  p.store.onDelta({ type: "insert", id: "leche", row: fila("leche") });
  check("y si le da a «Deshacer», vuelve", !!p.ver("leche"), p.store.items());

  // Al revés: lo quito yo, y llega con retraso el eco de cuando se creó.
  p.store.remove("pan");
  p.store.onDelta({
    type: "insert",
    id: "pan",
    row: fila("pan", { position: 1 }),
  });
  check("un eco atrasado no resucita lo que he quitado yo", !p.ver("pan"));
  await espera(40);

  // Marcar y desmarcar deprisa: el eco del primero llega con los dos hechos.
  p.store.change("leche", { checked: true });
  await espera(30);
  p.store.change("leche", { checked: false });
  await espera(30);
  p.store.onDelta({
    type: "update",
    id: "leche",
    row: fila("leche", { isChecked: true }),
  });
  check(
    "el eco de un toque anterior no mueve la casilla",
    p.ver("leche")?.isChecked === false,
    p.ver("leche"),
  );

  // Con algo pendiente aquí, lo que cambia la otra persona en OTRO campo entra.
  servidor.estado.red = "cortada";
  p.store.change("leche", { checked: true });
  await espera(1_050); // pasada la ventana del eco
  p.store.onDelta({
    type: "update",
    id: "leche",
    row: fila("leche", { isChecked: false, quantity: 5 }),
  });
  check(
    "su cantidad entra sin desmarcar lo que tengo por enviar",
    p.ver("leche")?.isChecked === true && p.ver("leche")?.quantity === 5,
    p.ver("leche"),
  );
  p.cerrar();
}

seccion("La página que devuelve una acción");
{
  const servidor = servidorFalso([item("leche")]);
  const sync = motor(servidor, almacen());
  const p = pantalla(sync, almacen(), [item("leche")], Date.now() - 1_000);
  await espera(30);
  p.store.change("leche", { checked: true });
  await espera(30);
  const vieja = Date.now() - 500;
  p.store.receive([item("leche")], vieja);
  check(
    "si se leyó antes de lo último confirmado, no lo deshace",
    p.ver("leche")?.isChecked === true,
    p.ver("leche"),
  );
  p.store.receive(
    [item("leche", { isChecked: true, name: "LECHE ENTERA" })],
    Date.now() + 1,
  );
  check(
    "y si es más nueva, entra",
    p.ver("leche")?.name === "LECHE ENTERA",
    p.ver("leche"),
  );
  p.cerrar();
}

seccion("Lo guardado en el móvil");
{
  const box = pendiente(
    (b) => createRow(b, item("a", { productId: "p1", quantity: null }), 10),
    (b) => changeRow(b, item("b"), { checked: true }, 20),
  );
  const vuelta = parseOutbox(serializeOutbox(box));
  // Los campos pueden volver en otro orden, que no dice nada.
  const campos = (de: typeof box) =>
    JSON.stringify([...de.values()].map((c) => Object.entries(c).sort()));
  check(
    "lo pendiente vuelve igual que se guardó",
    campos(vuelta) === campos(parseOutbox(serializeOutbox(vuelta))) &&
      vuelta.size === 2 &&
      [...box.values()].every((c) =>
        Object.entries(c).every(
          ([campo, valor]) =>
            JSON.stringify(vuelta.get(c.id)?.[campo as keyof typeof c]) ===
            JSON.stringify(valor),
        ),
      ),
    [...vuelta],
  );
  check(
    "«sin cantidad» no se confunde con «no se ha tocado»",
    vuelta.get("a")?.quantity === null &&
      vuelta.get("b")?.quantity === undefined,
  );
  const basura = [
    null,
    "",
    "{",
    "[]",
    '{"v":99,"changes":[]}',
    '{"v":1,"changes":[null,3,{"id":7},{"id":"x","rev":1},{"id":"y","rev":1,"checked":"sí"}]}',
  ];
  check(
    "un texto que no se entiende no rompe nada",
    basura.every((texto) => parseOutbox(texto).size === 0),
    basura.map((texto) => parseOutbox(texto).size),
  );

  const copia = parseCopy(serializeCopy([item("a", { categoryName: "x" })], 5));
  check(
    "la copia de la lista guarda la fila y la hora, y nada más",
    copia?.at === 5 && copia.rows[0].id === "a" && !("categoryName" in copia.rows[0]),
    copia,
  );
  check(
    "y si le falta algo, no hay copia",
    parseCopy('{"v":1,"at":5,"rows":[{"id":"a"}]}') === null &&
      parseCopy("{") === null,
  );
}

console.log(
  fallos === 0
    ? "\nSincronización de la lista: todo correcto.\n"
    : `\nSincronización de la lista: ${fallos} fallo(s).\n`,
);
process.exit(fallos === 0 ? 0 : 1);
