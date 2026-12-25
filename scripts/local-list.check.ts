/**
 * Comprobaciones de la lista de la compra sin cuenta (`features/local-list`). Lo
 * ejecuta `npm run check:sin-cuenta` (ver `scripts/check-local-list.mjs`).
 *
 * Es la única parte de la app en la que lo que hay en el navegador es el ORIGINAL: no
 * hay servidor del que recuperarlo. Perder algo aquí no da error en ninguna parte,
 * solo deja a alguien sin su lista, y por eso casi todo esto va de no perder nada:
 *
 *   · al guardarla, también con otra pestaña abierta, con datos estropeados o en un
 *     navegador que no deja guardar;
 *   · al pasarla a un hogar, que son dos casos distintos. A una casa nueva va entera
 *     y tal como está; a una que ya tiene la suya, sumándose;
 *   · al cerrar sesión, que se lleva lo del hogar y esto no lo es;
 *   · y sin cobertura: la página se guarda al instalar la app, y si dejara de ser
 *     pública no se instalaría nada.
 *
 * El catálogo se compara con las migraciones que siembran el de un hogar. Está
 * escrito dos veces a propósito (aquí no se puede preguntar al servidor), y es lo que
 * hace que «Leche» encuentre su producto al crear la cuenta.
 *
 * Lo que NO se prueba: el pintado, cuándo se ofrece la cuenta ni el envío a la base
 * (`check:lista`).
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { clearLocalAppData } from "@/features/account/clear-local-data";
import { LOCAL_AISLES, LOCAL_CATALOG } from "@/features/local-list/catalog";
import { asAdditions, moveTo } from "@/features/local-list/handover";
import { createLocalList } from "@/features/local-list/list";
import {
  createRowStorage,
  LOCAL_LIST_KEY,
} from "@/features/local-list/storage";
import type { SyncedItem } from "@/features/shopping-list/list-sync";
import { toWire, type Outbox } from "@/features/shopping-list/outbox";
import type { CatalogProduct } from "@/features/shopping-list/queries";
import { planAdd } from "@/features/shopping-list/quick-add";
import { wireChangeSchema } from "@/features/shopping-list/schemas";

declare const REPO_ROOT: string;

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

/** Lo que guarda un navegador. Con `lleno`, guardar falla. */
function navegador() {
  const datos = new Map<string, string>();
  const estado = { lleno: false };
  return {
    datos,
    estado,
    getItem: (clave: string) => datos.get(clave) ?? null,
    setItem: (clave: string, valor: string) => {
      if (estado.lleno) throw new Error("QuotaExceededError");
      datos.set(clave, valor);
    },
    removeItem: (clave: string) => {
      datos.delete(clave);
    },
  };
}

/** Una pestaña abierta en ese navegador. */
function pestana(movil: ReturnType<typeof navegador>) {
  const guardado = createRowStorage(() => movil);
  return { ...createLocalList(guardado), guardado };
}

const linea = (name: string, extra: Partial<SyncedItem> = {}) => ({
  name,
  productId: null,
  quantity: 1,
  unit: null,
  ...extra,
});

const nombres = (filas: SyncedItem[]) => filas.map((f) => f.name).join("|");

const fila = (filas: SyncedItem[], name: string) =>
  filas.find((f) => f.name === name);

/** La lista tal como se guarda, para comparar dos momentos. */
const foto = (filas: SyncedItem[]) =>
  filas
    .map((f) => `${f.id} ${f.name} ${f.quantity} ${f.isChecked} ${f.position}`)
    .join("|");

// ---------------------------------------------------------------------------
seccion("El catálogo es el de un hogar nuevo");
// ---------------------------------------------------------------------------

/** La última migración que define esa siembra: es la que está en la base. */
function siembra(funcion: string): string {
  const carpeta = path.join(REPO_ROOT, "supabase/migrations");
  const define = `create or replace function public.${funcion}(`;
  const sql = readdirSync(carpeta)
    .sort()
    .map((archivo) => readFileSync(path.join(carpeta, archivo), "utf8"))
    .findLast((texto) => texto.includes(define));
  // Solo la función: detrás suele ir el arreglo de los hogares que ya existían.
  return sql?.slice(sql.indexOf(define)).split("$$;")[0] ?? "";
}

{
  const pasillos = [
    ...siembra("seed_default_categories").matchAll(/\('([^']+)', '([^']+)', (\d+)\)/g),
  ].map(([, nombre, icono, orden]) => `${nombre} ${icono} ${orden}`);
  const aqui = LOCAL_AISLES.map((a) => `${a.name} ${a.icon} ${a.sortOrder}`);
  check("los pasillos se leen de su migración", pasillos.length > 10, pasillos);
  check("son los mismos y en el mismo orden", aqui.join() === pasillos.join(), {
    sobran: aqui.filter((a) => !pasillos.includes(a)),
    faltan: pasillos.filter((p) => !aqui.includes(p)),
  });

  const producto = /\('([^']+)', '([^']+)', '([^']+)', '([^']+)', '[^']+'\)/g;
  const sembrados = [...siembra("seed_default_products").matchAll(producto)].map(
    ([, nombre, clave, pasillo, unidad]) =>
      `${nombre} (${clave}) ${pasillo} ${unidad}`,
  );
  const locales = LOCAL_CATALOG.map(
    (p) => `${p.name} (${p.normalizedName}) ${p.categoryName} ${p.defaultUnit}`,
  );
  check("los productos se leen de su migración", sembrados.length > 50);
  check(
    "son los mismos, con su pasillo y su unidad",
    [...locales].sort().join() === [...sembrados].sort().join(),
    {
      sobran: locales.filter((p) => !sembrados.includes(p)),
      faltan: sembrados.filter((p) => !locales.includes(p)),
    },
  );
  const orden = new Map(LOCAL_AISLES.map((a) => [a.name, a.sortOrder]));
  check(
    "cada producto lleva el sitio de su pasillo",
    LOCAL_CATALOG.every((p) => orden.get(p.categoryName ?? "") === p.categorySort),
  );
}

// ---------------------------------------------------------------------------
seccion("Se guarda con cada toque");
// ---------------------------------------------------------------------------
{
  const movil = navegador();
  const lista = pestana(movil);
  const alAbrir = () => pestana(movil).items();

  lista.create(linea("Leche"));
  check("al apuntar", nombres(alAbrir()) === "Leche");
  lista.create(linea("Pan"));
  lista.create(linea("Huevos"));
  check("lo nuevo va al final", nombres(alAbrir()) === "Leche|Pan|Huevos");
  const [leche, pan] = lista.items();
  lista.step(leche.id, (f) => (f.quantity ?? 0) + 1);
  lista.step(leche.id, (f) => (f.quantity ?? 0) + 1);
  check("dos toques al «+» suman dos", alAbrir()[0].quantity === 3, alAbrir());
  lista.change(leche.id, { checked: true });
  check("al marcar baja al carro", nombres(alAbrir()) === "Pan|Huevos|Leche");
  lista.edit(leche.id, linea("Leche de avena", { quantity: 2, unit: "l" }));
  check(
    "al editar sigue en el carro",
    fila(alAbrir(), "Leche de avena")?.isChecked === true,
    alAbrir(),
  );
  check(
    "sin cambios devuelve el mismo array (React lo exige)",
    lista.items() === lista.items(),
  );

  const antes = foto(lista.items());
  const quitado = lista.remove(pan.id);
  check("quitar", nombres(alAbrir()) === "Huevos|Leche de avena");
  if (quitado) lista.restore(quitado);
  check("y deshacerlo la deja igual, en su sitio", foto(alAbrir()) === antes, alAbrir());

  const comprado = lista.finish();
  check(
    "terminar la compra se lleva solo lo del carro",
    nombres(comprado) === "Leche de avena" && nombres(alAbrir()) === "Pan|Huevos",
  );
  comprado.forEach(lista.restore);
  check("y deshacerlo lo devuelve al carro", foto(alAbrir()) === antes, alAbrir());

  for (const fila of lista.items()) lista.remove(fila.id);
  check("vacía no deja nada en el navegador", movil.datos.size === 0);
}

// ---------------------------------------------------------------------------
seccion("Con dos pestañas abiertas");
// ---------------------------------------------------------------------------
{
  const movil = navegador();
  const [una, otra] = [pestana(movil), pestana(movil)];
  una.create(linea("Leche"));
  otra.create(linea("Pan"));
  una.create(linea("Huevos"));
  check(
    "lo de una no borra lo de la otra",
    nombres(una.items()) === "Leche|Pan|Huevos" && foto(una.items()) === foto(otra.items()),
    [nombres(una.items()), nombres(otra.items())],
  );
  const [leche, pan] = una.items();
  otra.change(pan.id, { checked: true });
  una.change(leche.id, { quantity: 4 });
  check(
    "ni al marcar una cosa cada una",
    fila(otra.items(), "Leche")?.quantity === 4 &&
      fila(una.items(), "Pan")?.isChecked === true,
  );
  otra.remove(leche.id);
  check(
    "editar lo que ya no está lo dice y no lo resucita",
    !una.edit(leche.id, linea("Leche")) && nombres(una.items()) === "Huevos|Pan",
  );
}

// ---------------------------------------------------------------------------
seccion("Con lo guardado estropeado, o sin poder guardar");
// ---------------------------------------------------------------------------
{
  const movil = navegador();
  pestana(movil).create(linea("Leche"));
  const buena = pestana(movil).items()[0];
  const conBasura = { rows: [buena, { id: 7 }, null, { ...buena, id: "b", name: "Pan" }] };
  movil.datos.set(LOCAL_LIST_KEY, JSON.stringify(conBasura));
  check("se salva lo que se entiende", nombres(pestana(movil).items()) === "Leche|Pan");

  for (const roto of ["{", "null", '"hola"', '{"rows":3}', "[]"]) {
    movil.datos.set(LOCAL_LIST_KEY, roto);
    const lista = pestana(movil);
    let vacia = false;
    try {
      vacia = lista.items().length === 0;
      lista.create(linea("Pan"));
    } catch {
      vacia = false;
    }
    check(`«${roto}» no impide apuntar`, vacia && nombres(pestana(movil).items()) === "Pan");
  }
}
{
  const movil = navegador();
  const lista = pestana(movil);
  lista.create(linea("Leche"));
  movil.estado.lleno = true;
  lista.create(linea("Pan"));
  check(
    "si no cabe, se sigue viendo y se sabe",
    nombres(lista.items()) === "Leche|Pan" && !lista.guardado.canSave(),
    nombres(lista.items()),
  );
  movil.estado.lleno = false;
  lista.create(linea("Huevos"));
  check(
    "y en cuanto se puede, se guarda todo",
    nombres(pestana(movil).items()) === "Leche|Pan|Huevos" && lista.guardado.canSave(),
    nombres(pestana(movil).items()),
  );

  // Con las cookies bloqueadas falla hasta nombrar `localStorage`.
  const sinPermiso = createRowStorage(() => {
    throw new Error("SecurityError");
  });
  const enMemoria = createLocalList(sinPermiso);
  enMemoria.create(linea("Leche"));
  enMemoria.create(linea("Pan"));
  check(
    "con el almacenamiento bloqueado vale mientras esté abierta",
    nombres(enMemoria.items()) === "Leche|Pan" && !sinPermiso.canSave(),
  );
}

// ---------------------------------------------------------------------------
seccion("A una casa recién creada va entera");
// ---------------------------------------------------------------------------
{
  const lista = pestana(navegador());
  const nombreLargo = "x".repeat(120);
  lista.create(linea("Leche", { productId: "leche", quantity: 2, unit: "l" }));
  lista.create(linea("Tomates", { productId: "tomates", quantity: null, unit: "kg" }));
  lista.create(linea(nombreLargo));
  lista.change(lista.items()[1].id, { checked: true });
  const filas = lista.items();
  const pendiente: Outbox = moveTo(new Map(), filas, 1_000);
  const envio = [...pendiente.values()].map(toWire);

  check(
    "el servidor acepta todas las líneas",
    envio.every((cambio) => wireChangeSchema.safeParse(cambio).success),
    envio.filter((cambio) => !wireChangeSchema.safeParse(cambio).success),
  );
  const llega = envio.map((c) => ({
    id: c.id,
    name: c.create?.name ?? "",
    quantity: c.quantity ?? null,
    isChecked: c.checked === true,
    position: c.position ?? -1,
  })) as SyncedItem[];
  check(
    "con su cantidad, su sitio y lo del carro en el carro",
    foto(llega) === foto(filas),
    { llega, filas },
  );
  check(
    "ninguna lleva el producto de aquí, que no existe en la base",
    envio.every((c) => c.create !== undefined && c.create.productId === null),
  );
  const repetido = moveTo(pendiente, filas, 2_000);
  check(
    "pasarla dos veces no la duplica",
    repetido.size === filas.length &&
      [...repetido.keys()].join() === [...pendiente.keys()].join(),
  );
}

// ---------------------------------------------------------------------------
seccion("A una casa que ya tiene lista se suma");
// ---------------------------------------------------------------------------
{
  const catalogo = [
    { id: "p-leche", name: "Leche", normalizedName: "leche", defaultUnit: "l" },
    { id: "p-tomate", name: "Tomate", normalizedName: "tomate", defaultUnit: "kg" },
  ].map((p) => ({ ...LOCAL_CATALOG[0], ...p }) as CatalogProduct);
  const casa = [
    { id: "f1", productId: "p-leche", name: "Leche", quantity: 1, unit: "l", isChecked: false },
  ] as (SyncedItem & { packSize: null })[];

  const lista = pestana(navegador());
  lista.create(linea("Leche", { productId: "leche", quantity: 2, unit: "l" }));
  lista.create(linea("Tomates", { productId: "tomates", quantity: 1, unit: "kg" }));
  lista.create(linea("Pan", { productId: "pan" }));
  lista.change(lista.items()[2].id, { checked: true });
  const altas = asAdditions(lista.items(), catalogo);

  check(
    "lo que ya estaba en el carro no pasa",
    altas.map((a) => a.name).join("|") === "Leche|Tomate",
    altas,
  );
  check(
    "ninguna lleva el producto de aquí",
    altas.every((a) => a.kind === "free" && !("productId" in a)),
  );
  const [leche, tomate] = altas.map((a) => planAdd(a, catalogo, casa));
  check(
    "la leche se suma a la que había",
    leche.kind !== "new" && leche.row.id === "f1" && "quantity" in leche && leche.quantity === 3,
    leche,
  );
  check(
    "y «Tomates» es el «Tomate» de esa casa",
    tomate.kind === "new" && tomate.line.productId === "p-tomate",
    tomate,
  );
}

// ---------------------------------------------------------------------------
seccion("Cerrar sesión no se la lleva");
// ---------------------------------------------------------------------------
{
  // `Object.keys(localStorage)` son las claves guardadas: los métodos no salen.
  const guardado: Record<string, string> = {
    [LOCAL_LIST_KEY]: '{"rows":[]}',
    "lista:grouped": "1",
    "cocinar:receta": "2",
    theme: "dark",
  };
  Object.defineProperty(guardado, "removeItem", {
    value: (clave: string) => delete guardado[clave],
  });
  Object.defineProperty(globalThis, "localStorage", {
    value: guardado,
    configurable: true,
  });
  await clearLocalAppData();
  check(
    "se va lo del hogar y se queda lo de quien no tiene",
    Object.keys(guardado).sort().join() === [LOCAL_LIST_KEY, "theme"].sort().join(),
    Object.keys(guardado),
  );
}

// ---------------------------------------------------------------------------
seccion("Se abre sin cobertura y sin sesión");
// ---------------------------------------------------------------------------
{
  const lee = (archivo: string) => readFileSync(path.join(REPO_ROOT, archivo), "utf8");
  const rutas = (texto: string | undefined) =>
    [...(texto ?? "").matchAll(/"(\/[^"]*)"/g)].map(([, ruta]) => ruta);
  const guardadas = rutas(
    lee("serwist.config.js").match(/additionalPrecacheEntries: \[([^\]]*)\]/)?.[1],
  );
  const publicas = rutas(lee("src/proxy.ts").match(/createRouteMatcher\(\[([^]*?)\n\]\)/)?.[1]);
  check("la app la guarda al instalarse", guardadas.includes("/lista-sin-cuenta"), guardadas);
  // Una que no lo fuera respondería 404 y no se instalaría ninguna.
  check(
    "y todo lo que se guarda al instalar es público",
    guardadas.length > 1 && guardadas.every((ruta) => publicas.includes(ruta)),
    { guardadas, publicas },
  );
}

console.log(
  fallos === 0
    ? "\nLista sin cuenta: todo en orden.\n"
    : `\nLista sin cuenta: ${fallos} fallo(s).\n`,
);
process.exit(fallos === 0 ? 0 : 1);
