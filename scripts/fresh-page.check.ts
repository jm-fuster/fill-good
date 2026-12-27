/**
 * Cuándo se vuelve a pedir una pantalla porque la casa ha podido cambiar.
 * Lo ejecuta `npm run check:refresco` (ver `scripts/check-fresh-page.mjs`).
 *
 * Ninguna de las maneras de estropearlo da un error. Pedirla con un panel abierto se lleva
 * lo que se estaba haciendo. Pedirla debajo del dedo mueve las filas al tocarlas. Dar por
 * vista una cosa que llegó con la petición ya en camino deja la pantalla atrás hasta que
 * se cambia de sitio. Pedirla por cada fila la pide catorce veces al hacer un menú. Y
 * comparar relojes que no son el mismo, sin parar.
 *
 * El reloj es simulado: aquí no se espera de verdad.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import {
  isOwnStep,
  lastQuantityChange,
  rememberQuantity,
} from "@/features/inventory/quantity-store";
import {
  APART_MS,
  createFreshPage,
  holdPage,
  isPageHeld,
  onPageFree,
  QUIET_MS,
  seenFor,
  SETTLE_MAX_MS,
  SETTLE_MS,
  STALE_MS,
  TRIES,
} from "@/lib/fresh-page";
import {
  lastHomeChange,
  noteHomeChange,
  noteHomeGap,
  onHomeNews,
  type HomeChange,
} from "@/lib/home-changes";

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
const igual = (nombre: string, sale: unknown, esperado: unknown) =>
  check(nombre, JSON.stringify(sale) === JSON.stringify(esperado), sale);

// --- Una pantalla y su reloj -----------------------------------------------

/** Lo que tarda el servidor en contestar; a mitad, lee. */
const VUELTA = 400;
/** El reloj del servidor no tiene nada que ver con el del móvil. */
const SERVIDOR = 1_800_000_000_000;

function pantalla({ desfaseBase = 0, vuelta = VUELTA } = {}) {
  let ahora = 5_000;
  let turno = 0;
  const pendientes = new Map<number, { en: number; fn: () => void }>();
  const later = (fn: () => void, ms: number) => {
    turno += 1;
    const id = turno;
    pendientes.set(id, { en: ahora + ms, fn });
    return () => void pendientes.delete(id);
  };
  /** Deja correr el tiempo, cumpliendo cada espera en su orden. */
  async function pasan(ms: number) {
    const hasta = ahora + ms;
    for (;;) {
      await new Promise((r) => setImmediate(r));
      const [siguiente] = [...pendientes]
        .filter(([, p]) => p.en <= hasta)
        .sort((a, b) => a[1].en - b[1].en || a[0] - b[0]);
      if (!siguiente) break;
      ahora = Math.max(ahora, siguiente[1].en);
      pendientes.delete(siguiente[0]);
      siguiente[1].fn();
    }
    ahora = hasta;
  }

  const casa = { ultimo: 0, libre: true, red: true };
  /** Cuándo se ha pedido, en milésimas desde el principio. */
  const pedida: number[] = [];
  const servidor = () => SERVIDOR + ahora;
  const page = createFreshPage({
    refresh: () =>
      new Promise((resuelve) => {
        pedida.push(ahora - 5_000);
        const { red } = casa;
        const leida = servidor() + vuelta / 2;
        later(() => {
          if (red) page.loaded(leida);
          resuelve(red);
        }, vuelta);
      }),
    lastChange: () => casa.ultimo,
    isFree: () => casa.libre,
    now: () => ahora,
    later,
  });
  page.loaded(servidor());
  return {
    page,
    casa,
    pedida,
    pasan,
    /** Alguien cambia algo, con la hora de la base. */
    cambia: () => (casa.ultimo = servidor() + desfaseBase),
    /** Y se sabe en el momento, por Realtime. */
    llega() {
      casa.ultimo = servidor() + desfaseBase;
      page.changed();
    },
  };
}

seccion("Al volver, al llegar y cuando no pasa nada");
{
  const a = pantalla();
  a.page.look();
  await a.pasan(60_000);
  igual("sin nada nuevo no se pide", a.pedida, []);

  a.page.doubt();
  igual("tras un rato fuera, en el momento", a.pedida, [60_000]);
  await a.pasan(60_000);
  igual("y una sola vez", a.pedida, [60_000]);

  const b = pantalla();
  await b.pasan(1_000);
  b.cambia();
  b.page.look();
  igual("si cambió algo después de leerla, también", b.pedida, [1_000]);

  const c = pantalla();
  c.casa.ultimo = SERVIDOR - 60_000;
  c.page.look();
  await c.pasan(10_000);
  igual("lo que cambió antes de leerla ya está en ella", c.pedida, []);
}

seccion("Con algo a medias, o con el dedo encima");
{
  const a = pantalla();
  a.casa.libre = false;
  a.page.doubt();
  await a.pasan(120_000);
  igual("con un panel abierto no se pide, esté el rato que esté", a.pedida, []);
  a.casa.libre = true;
  a.page.touched();
  a.page.look();
  igual("al cerrarlo, tampoco en ese instante", a.pedida, []);
  await a.pasan(QUIET_MS);
  igual("sino cuando se deja de tocar", a.pedida, [120_000 + QUIET_MS]);

  const b = pantalla();
  b.page.touched();
  b.page.doubt();
  for (let i = 0; i < 10; i += 1) {
    await b.pasan(1_000);
    b.page.touched();
  }
  igual("mientras se sigue tocando, se espera", b.pedida, []);
  await b.pasan(QUIET_MS);
  igual("y se pide una", b.pedida, [10_000 + QUIET_MS]);

  const c = pantalla();
  c.page.touched();
  c.page.doubt();
  await c.pasan(1_000);
  c.casa.libre = false;
  await c.pasan(60_000);
  igual("si se abre un panel mientras se esperaba, no sale", c.pedida, []);
}

seccion("Lo que cambia la otra persona mientras se mira");
{
  const a = pantalla();
  await a.pasan(10_000);
  a.llega();
  igual("no se pide en el acto", a.pedida, []);
  await a.pasan(60_000);
  igual("sino cuando dejan de llegar cambios", a.pedida, [10_000 + SETTLE_MS]);

  const b = pantalla();
  await b.pasan(10_000);
  for (let i = 0; i < 14; i += 1) {
    b.llega();
    await b.pasan(50);
  }
  await b.pasan(60_000);
  igual("un menú entero la pide una vez", b.pedida, [
    10_000 + 13 * 50 + SETTLE_MS,
  ]);

  const c = pantalla();
  await c.pasan(10_000);
  for (let i = 0; i < 20; i += 1) {
    c.llega();
    await c.pasan(500);
  }
  igual("si no paran de llegar, no se espera para siempre", c.pedida, [
    10_000 + SETTLE_MAX_MS,
    10_000 + SETTLE_MAX_MS + APART_MS,
    10_000 + SETTLE_MAX_MS + 2 * APART_MS,
  ]);
  await c.pasan(60_000);
  const antes = c.pedida.length;
  c.llega();
  await c.pasan(SETTLE_MS - 1);
  igual("los del rato siguiente vuelven a esperarse", c.pedida.length, antes);
  await c.pasan(60_000);
  igual("y se piden", c.pedida.length, antes + 1);

  const d = pantalla();
  await d.pasan(10_000);
  d.page.changed();
  await d.pasan(60_000);
  igual("lo que no enseña no la pide", d.pedida, []);

  const e = pantalla();
  await e.pasan(10_000);
  e.page.touched();
  e.llega();
  await e.pasan(1_000);
  e.page.touched();
  await e.pasan(60_000);
  igual("con el dedo encima, se espera a que se levante", e.pedida, [
    11_000 + QUIET_MS,
  ]);

  const f = pantalla();
  await f.pasan(10_000);
  f.casa.libre = false;
  f.llega();
  await f.pasan(60_000);
  f.casa.libre = true;
  f.page.look();
  igual("lo que llegó en segundo plano se ve al volver", f.pedida, [70_000]);
}

seccion("Lo que llega con la petición en camino");
{
  const a = pantalla();
  a.page.doubt();
  await a.pasan(VUELTA - 100);
  a.cambia();
  a.page.look();
  await a.pasan(60_000);
  igual("si ya no viene en ella, se pide otra, y no seguida", a.pedida, [
    0,
    APART_MS,
  ]);

  const c = pantalla();
  c.page.doubt();
  await c.pasan(100);
  c.cambia();
  c.page.look();
  await c.pasan(60_000);
  igual("si el servidor la leyó después, basta con esa", c.pedida, [0]);

  const b = pantalla();
  b.page.doubt();
  await b.pasan(300);
  b.page.doubt();
  await b.pasan(60_000);
  igual("volver otra vez mientras está en camino cuenta", b.pedida, [
    0,
    APART_MS,
  ]);

  const d = pantalla({ vuelta: 8_000 });
  d.page.doubt();
  await d.pasan(5_000);
  d.page.doubt();
  await d.pasan(60_000);
  igual("con el servidor lento no hay dos a la vez", d.pedida, [0, 8_000]);
}

seccion("Los relojes no coinciden");
{
  for (const [de, desfaseBase] of [
    ["una hora por delante", 3_600_000],
    ["una hora por detrás", -3_600_000],
  ] as const) {
    const a = pantalla({ desfaseBase });
    a.cambia();
    a.page.look();
    await a.pasan(600_000);
    igual(
      `con la base ${de} del servidor, ${desfaseBase > 0 ? "una sola vez por cambio" : "se pierde ese, pero no se atasca"}`,
      a.pedida,
      desfaseBase > 0 ? [0] : [],
    );
    a.page.doubt();
    await a.pasan(60_000);
    igual("y lo siguiente va como siempre", a.pedida.length, desfaseBase > 0 ? 2 : 1);
  }
}

seccion("Cuando falla");
{
  const a = pantalla();
  a.casa.red = false;
  a.page.doubt();
  await a.pasan(600_000);
  igual("se reintenta, cada vez más espaciado, y se deja", a.pedida, [
    0,
    2 * APART_MS,
    6 * APART_MS,
    14 * APART_MS,
    30 * APART_MS,
  ]);
  igual("los intentos son los que dice", a.pedida.length, TRIES);
  a.casa.red = true;
  a.page.look();
  igual("cuando vuelve la red, en el momento", a.pedida.length, TRIES + 1);
  await a.pasan(600_000);
  igual("y con eso basta", a.pedida.length, TRIES + 1);

  const b = pantalla();
  await b.pasan(1_000);
  b.casa.red = false;
  b.cambia();
  b.page.look();
  await b.pasan(1_000);
  b.casa.red = true;
  await b.pasan(60_000);
  igual("un cambio que no se pudo traer no se da por visto", b.pedida, [
    1_000,
    1_000 + 2 * APART_MS,
  ]);
}

seccion("Al irse de la pantalla");
{
  const a = pantalla();
  a.page.touched();
  a.page.doubt();
  a.page.stop();
  await a.pasan(60_000);
  igual("lo que estaba esperando no sale", a.pedida, []);

  const b = pantalla();
  b.page.doubt();
  await b.pasan(VUELTA - 100);
  b.cambia();
  b.page.stop();
  await b.pasan(60_000);
  igual("ni otra después de la que iba en camino", b.pedida, [0]);
}

seccion("Lo que Next tenía guardado");
{
  igual("la primera vez que se ve es de ahora", seenFor(1, 1_000), 0);
  igual("al volver a ella, de cuando se vio", seenFor(1, 1_000 + STALE_MS), STALE_MS);
  igual("cada respuesta lleva su cuenta", seenFor(2, 90_000), 0);
  for (let i = 10; i < 59; i += 1) seenFor(i, 100_000);
  igual("no se guardan todas para siempre", seenFor(1, 200_000), 0);
  igual("y las de ahora siguen", seenFor(58, 160_000), 60_000);
}

seccion("Tener algo a medias");
{
  let avisos = 0;
  const deja = onPageFree(() => (avisos += 1));
  const uno = holdPage();
  const otro = holdPage();
  uno();
  uno();
  check("con dos cosas, soltar una dos veces no suelta la otra", isPageHeld());
  igual("ni avisa", avisos, 0);
  otro();
  check("al soltar la última, ya no queda nada", !isPageHeld());
  igual("y se avisa una vez", avisos, 1);
  deja();
  holdPage()();
  igual("quien se ha ido ya no se entera", avisos, 1);
}

seccion("Lo que se sabe por Realtime");
{
  const fila = (id: string, at: number, resto: Partial<HomeChange> = {}) =>
    noteHomeChange({ what: "pantry", id, at, updatedAt: null, ...resto });
  const noticias: string[] = [];
  const deja = onHomeNews((n) => noticias.push(n));
  igual("sin nada, nada", lastHomeChange(["pantry", "menu"]), 0);
  fila("huevos", 300);
  fila("leche", 200);
  fila("cena", 900, { what: "menu" });
  igual("de la despensa, lo último de la despensa", lastHomeChange(["pantry"]), 300);
  igual("y del menú, lo del menú", lastHomeChange(["menu"]), 900);
  igual("quien enseña las dos cosas, lo último", lastHomeChange(["pantry", "menu"]), 900);
  igual(
    "sin lo que ya se ve, lo siguiente",
    lastHomeChange(["pantry"], (c) => c.id === "huevos"),
    200,
  );
  fila("huevos", 400);
  igual(
    "de una fila cuenta su último cambio",
    lastHomeChange(["pantry"], (c) => c.at === 400),
    200,
  );
  noteHomeGap();
  igual("se avisa de cada cambio, y de que falta por saber", noticias, [
    "change",
    "change",
    "change",
    "change",
    "gap",
  ]);
  deja();
  noteHomeGap();
  igual("quien se ha ido no se entera", noticias.length, 5);
}

seccion("Lo que se toca en el inventario");
{
  igual("sin tocar nada, nada", lastQuantityChange(), 0);
  rememberQuantity("a", 2, "2026-12-27T10:00:05.000Z");
  rememberQuantity("b", 1, "2026-12-27T10:00:01.000Z");
  igual(
    "manda lo último, y no lo último que se apuntó",
    lastQuantityChange(),
    Date.parse("2026-12-27T10:00:05.000Z"),
  );
  check("lo de aquí se reconoce cuando vuelve", isOwnStep("a", "2026-12-27T10:00:05+00:00"));
  check("y los toques anteriores a ese", isOwnStep("a", "2026-12-27T10:00:03+00:00"));
  check("lo que otro cambia después, no", !isOwnStep("a", "2026-12-27T10:00:06+00:00"));
  check("ni lo que no se ha tocado aquí", !isOwnStep("c", "2026-12-27T10:00:01+00:00"));
}

seccion("Qué pantallas van al día");
{
  /**
   * Las que enseñan la despensa o el menú y NO se vuelven a pedir solas, y por qué. Una
   * nueva o va al día o se apunta aquí.
   */
  const QUIETAS: Record<string, string> = {
    "escanear/[receiptId]/revisar": "se está corrigiendo un ticket",
    "inventario/al-dia": "se está contestando qué queda",
    "inventario/revision": "se está poniendo la caducidad a lo comprado",
    lista: "tiene su propia sincronización, fila a fila",
    "lista/compra": "tiene su propia sincronización, fila a fila",
    "recetas/[id]": "se está escribiendo una receta",
    "recetas/[id]/cocinar": "se está cocinando, paso a paso",
    "recetas/nueva": "se está escribiendo una receta",
  };
  /** Leer la despensa o el menú, por cualquiera de sus consultas. */
  const LEE =
    /\bget(Inventory|InventoryItemsByIds|CatchUpItems|StockByProduct|StockLabels|AlreadyStockedProductIds|WeekMenusWithEntries|TodayRecipeIds|MenuEntryForCooking|RecipeBook|Today)\(/;
  const raiz = join("src", "app", "(app)");
  const paginas = readdirSync(raiz, { recursive: true, encoding: "utf8" })
    .map((f) => f.replaceAll("\\", "/"))
    .filter((f) => f.endsWith("/page.tsx"))
    .map((f) => ({
      ruta: f.replace(/\/page\.tsx$/, ""),
      codigo: readFileSync(join(raiz, f), "utf8"),
    }));
  const alDia = paginas.filter(({ codigo }) => codigo.includes("<LivePage"));
  igual("con `LivePage`", alDia.map((p) => p.ruta).sort(), [
    "inventario",
    "inventario/platos",
    "menus",
    "recetas",
  ]);
  for (const { ruta, codigo } of alDia) {
    check(
      `${ruta}: la hora se toma antes de leer nada`,
      /export default async function \w+\([^]*?\) \{\n {2}const loadedAt = nowMs\(\);\n/.test(
        codigo,
      ),
    );
  }
  check(
    "hoy: igual, dentro de su consulta",
    /export async function getToday\(\)[^{]*\{\n {2}const loadedAt = nowMs\(\);\n/.test(
      readFileSync("src/features/today/queries.ts", "utf8"),
    ) &&
      readFileSync(
        "src/features/today/components/today-view.tsx",
        "utf8",
      ).includes("useLivePage({"),
  );
  igual(
    "las demás que leen la despensa o el menú están apuntadas",
    paginas
      .filter(({ codigo }) => LEE.test(codigo))
      .map((p) => p.ruta)
      .filter(
        (ruta) =>
          ruta !== "hoy" &&
          !(ruta in QUIETAS) &&
          !alDia.some((p) => p.ruta === ruta),
      ),
    [],
  );
  igual(
    "y ninguna de las apuntadas se ha puesto al día sin quitarla de aquí",
    alDia.map((p) => p.ruta).filter((ruta) => ruta in QUIETAS),
    [],
  );
}

if (fallos > 0) {
  console.log(`\n${fallos} comprobaciones fallan.`);
  process.exit(1);
}
console.log("\nLas pantallas se ponen al día cuando toca.");
