/**
 * Lo que se deja sin guardar en una receta o al corregir un ticket: que siga ahí al volver.
 * Lo ejecuta `npm run check:borradores` (ver `scripts/check-unsaved.mjs`).
 *
 * Hay tres maneras de estropearlo que no avisan. No guardar algo que se ve en la pantalla:
 * se recupera casi todo y lo que falta no lo echa de menos nadie hasta que cocina. Tomar por
 * escrito lo que no lo es: el aviso de «sigues con lo que dejaste» sale siempre y deja de
 * leerse. Y recuperarlo encima de otra cosa: los productos de otra casa, la receta que
 * entretanto ha cambiado tu pareja.
 */
import { clearLocalAppData } from "@/features/account/clear-local-data";
import type { ReceiptItem } from "@/features/receipts/queries";
import type { ReviewLine } from "@/features/receipts/review";
import {
  correctionsIn,
  reviewOf,
  unsavedReviewKey,
  withCorrections,
  type Review,
} from "@/features/receipts/unsaved-review";
import type { RecipeForEdit } from "@/features/recipes/queries";
import {
  contentOf,
  emptyRow,
  emptyStep,
  isUnsaved,
  readWriting,
  unsavedRecipeKey,
  writingOf,
  type RecipeWriting,
} from "@/features/recipes/unsaved-recipe";
import {
  forgetUnsaved,
  purgeUnsaved,
  readUnsaved,
  UNSAVED_PREFIXES,
  writeUnsaved,
} from "@/lib/unsaved";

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

/** Lo que pasa de verdad entre dejarlo y volver: se guarda como texto. */
const porEscrito = (valor: unknown): unknown => JSON.parse(JSON.stringify(valor));

// --- El dispositivo --------------------------------------------------------

/** Un `localStorage` de mentira: sus claves son sus propiedades, como en el de verdad. */
function dispositivo(inicial: Record<string, string> = {}) {
  const guarda: Record<string, unknown> = Object.create({
    getItem: (k: string) => (k in guarda ? guarda[k] : null),
    setItem: (k: string, v: string) => void (guarda[k] = v),
    removeItem: (k: string) => void delete guarda[k],
  });
  Object.assign(guarda, inicial);
  return guarda;
}
const pon = (valor: unknown) =>
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    get: () => {
      if (valor instanceof Error) throw valor;
      return valor;
    },
  });
const DIA = 24 * 60 * 60 * 1000;
const reloj = Date.now;
const dentroDe = (dias: number) => {
  Date.now = () => reloj() + dias * DIA;
};

seccion("Guardarlo en el dispositivo");
{
  let ls = dispositivo();
  pon(ls);
  writeUnsaved("receta:1", '{"name":"Lentejas «de la abuela»"}', 'antes "así"');
  igual("vuelve lo mismo, con lo que había debajo", readUnsaved("receta:1"), {
    value: { name: "Lentejas «de la abuela»" },
    base: 'antes "así"',
  });
  igual("lo de otra receta no", readUnsaved("receta:2"), null);
  dentroDe(29);
  check("a las cuatro semanas sigue ahí", readUnsaved("receta:1") !== null);
  dentroDe(31);
  igual("pasado un mes, no", readUnsaved("receta:1"), null);
  dentroDe(0);
  forgetUnsaved("receta:1");
  igual("y al olvidarlo no queda nada", Object.keys(ls), []);

  for (const [que, raw] of [
    ["texto suelto", "hola"],
    ["un JSON cortado", '{"at":1'],
    ["sin fecha", '{"value":{"name":"x"}}'],
    ["una fecha que no lo es", '{"at":"ayer","value":{}}'],
    ["nada", "null"],
  ]) {
    pon(dispositivo({ "receta:1": raw }));
    igual(`lo que no se entiende es como si no estuviera: ${que}`, readUnsaved("receta:1"), null);
  }

  ls = dispositivo({
    "receta:vieja": `{"at":${reloj() - 40 * DIA},"base":"","value":{}}`,
    "ticket:rota": "{",
    "receta:nueva:h1": `{"at":${reloj()},"base":"","value":{}}`,
    "lista:pendientes:7": "{",
    theme: "dark",
  });
  pon(ls);
  purgeUnsaved();
  igual("la limpieza quita lo viejo y lo roto, y solo de lo suyo", Object.keys(ls), [
    "receta:nueva:h1",
    "lista:pendientes:7",
    "theme",
  ]);

  pon(new Error("cookies bloqueadas"));
  writeUnsaved("receta:3", '{"name":"Sopa"}', "");
  igual("sin permiso para guardar, dura lo que la página", readUnsaved("receta:3")?.value, {
    name: "Sopa",
  });
  forgetUnsaved("receta:3");
  igual("y también se puede olvidar", readUnsaved("receta:3"), null);
  purgeUnsaved();
}

seccion("Al cerrar sesión");
{
  const todo = () => ({
    [unsavedRecipeKey(undefined, "h1")]: "{}",
    [unsavedRecipeKey("r1", "h1")]: "{}",
    [unsavedReviewKey("t1")]: "{}",
    "lista:pendientes:7": "{}",
    "lista:grouped": "1",
    "cocinar:r1": "{}",
    theme: "dark",
  });
  for (const clave of Object.keys(todo()).slice(0, 3)) {
    check(
      `«${clave}» está entre lo que se borra`,
      UNSAVED_PREFIXES.some((prefijo) => clave.startsWith(prefijo)),
    );
  }
  check(
    "una receta nueva a medias es de su casa, y no sale en otra",
    unsavedRecipeKey(undefined, "h1") !== unsavedRecipeKey(undefined, "h2"),
  );
  let ls = dispositivo(todo());
  pon(ls);
  await clearLocalAppData();
  igual("cerrándola, no queda nada de nadie", Object.keys(ls), ["theme"]);
  ls = dispositivo(todo());
  pon(ls);
  await clearLocalAppData({ keepUnsent: true });
  igual("si se acaba sola, se queda lo que solo está aquí", Object.keys(ls), [
    "receta:nueva:h1",
    "receta:r1",
    "ticket:t1",
    "lista:pendientes:7",
    "theme",
  ]);
}

// --- La receta -------------------------------------------------------------

const RECETA: RecipeForEdit = {
  id: "r1",
  name: "Lentejas",
  description: "Las de los lunes",
  servings: 4,
  prepMinutes: 45,
  mealTypes: ["dinner", "lunch"],
  seasons: ["winter"],
  steps: ["Pica la verdura.", "Cuece 40 minutos."],
  stepsFromAi: false,
  ingredients: [
    { name: "Lentejas", quantity: 300, unit: "g", optional: false, productId: "p1" },
    { name: "Perejil", quantity: null, unit: null, optional: true, productId: null },
  ],
};
const CATALOGO = [{ id: "p1" }, { id: "p2" }];
const guardada = contentOf(writingOf(RECETA));
const enBlanco = contentOf(writingOf(undefined));
/** Se deja a medias y se vuelve otro día. */
const vuelve = (escrito: RecipeWriting, catalogo = CATALOGO) =>
  readWriting(porEscrito(escrito), catalogo);

seccion("Qué es tener algo escrito en una receta");
{
  check("abrir una receta no es escribir", !isUnsaved(writingOf(RECETA), guardada));
  check("ni abrir una en blanco", !isUnsaved(writingOf(undefined), enBlanco));

  const cambios: [string, (r: RecipeWriting) => Partial<RecipeWriting>][] = [
    ["el nombre", () => ({ name: "Lentejas estofadas" })],
    ["la descripción", () => ({ description: "" })],
    ["las raciones", () => ({ servings: "6" })],
    ["los minutos", () => ({ minutes: "50" })],
    ["para qué comida es", () => ({ mealTypes: ["lunch"] })],
    ["la temporada", () => ({ season: "all" })],
    ["el nombre de un ingrediente", ({ rows }) => ({ rows: [{ ...rows[0], name: "Lenteja" }, rows[1]] })],
    ["una cantidad", ({ rows }) => ({ rows: [{ ...rows[0], quantity: "350" }, rows[1]] })],
    ["una unidad", ({ rows }) => ({ rows: [{ ...rows[0], unit: "kg" }, rows[1]] })],
    ["que sea opcional", ({ rows }) => ({ rows: [rows[0], { ...rows[1], optional: false }] })],
    ["un ingrediente menos", ({ rows }) => ({ rows: [rows[0]] })],
    ["uno más", ({ rows }) => ({ rows: [...rows, { ...emptyRow(9), name: "Sal" }] })],
    ["un paso", ({ steps }) => ({ steps: [steps[0], { ...steps[1], text: "Cuece." }] })],
    ["el orden de los pasos", ({ steps }) => ({ steps: [...steps].reverse() })],
    ["un paso menos", ({ steps }) => ({ steps: [steps[0]] })],
  ];
  const abierta = writingOf(RECETA);
  for (const [que, cambia] of cambios) {
    const escrita = { ...abierta, ...cambia(abierta) };
    check(`cambiar ${que} sí lo es`, isUnsaved(escrita, guardada));
    const otraVez = vuelve(escrita);
    check(
      `y al volver sigue cambiado`,
      otraVez !== null && contentOf(otraVez) === contentOf(escrita),
      otraVez,
    );
  }

  const nada: [string, Partial<RecipeWriting>][] = [
    ["añadir una fila y un paso vacíos", {
      rows: [...abierta.rows, emptyRow(7)],
      steps: [...abierta.steps, emptyStep(7)],
    }],
    ["quitar «Comida» y volver a ponerla", { mealTypes: ["dinner", "lunch"] }],
    ["que la app reconozca el producto", {
      rows: [abierta.rows[0], { ...abierta.rows[1], productId: "p2" }],
    }],
  ];
  for (const [que, cambio] of nada) {
    check(`${que}, no`, !isUnsaved({ ...abierta, ...cambio }, guardada));
  }
  const nueva = writingOf(undefined);
  check(
    "en una nueva, tocar solo las raciones, la comida o la temporada tampoco",
    !isUnsaved({ ...nueva, servings: "4", mealTypes: ["dinner"], season: "summer" }, enBlanco),
  );
  for (const [que, cambio] of [
    ["un nombre", { name: "Sopa" }],
    ["un ingrediente", { rows: [{ ...emptyRow(0), name: "Fideos" }] }],
    ["un paso", { steps: [{ key: 0, text: "Hierve el agua" }] }],
    ["los minutos", { minutes: "20" }],
  ] as [string, Partial<RecipeWriting>][]) {
    check(`pero con ${que} ya hay algo que perder`, isUnsaved({ ...nueva, ...cambio }, enBlanco));
  }
}

seccion("Recuperar una receta a medias");
{
  const pegada: RecipeWriting = {
    ...writingOf(undefined),
    name: "Arroz al horno",
    servings: "6",
    asksServings: true,
    mealTypes: ["dinner"],
    season: "summer",
    rows: [
      { key: 4, name: "Arroz", quantity: "0,5", unit: "kg", optional: false, productId: "p2", source: "medio kilo de arroz" },
      { key: 11, name: "Garbanzos", quantity: "", unit: "none", optional: true, productId: "de-otra-casa" },
    ],
    steps: [{ key: 12, text: "Sofríe\ny añade el arroz" }, { key: 3, text: "" }],
  };
  const otraVez = vuelve(pegada);
  igual("con todo: lo que ponía al pegarla y la pregunta de las raciones", otraVez, {
    name: "Arroz al horno",
    description: "",
    servings: "6",
    minutes: "",
    asksServings: true,
    mealTypes: ["dinner"],
    season: "summer",
    rows: [
      { key: 0, name: "Arroz", quantity: "0,5", unit: "kg", optional: false, productId: "p2", source: "medio kilo de arroz" },
      // El producto ya no está, o es de otra casa: se queda el nombre.
      { key: 1, name: "Garbanzos", quantity: "", unit: "none", optional: true, productId: null, source: null },
    ],
    steps: [{ key: 0, text: "Sofríe\ny añade el arroz" }, { key: 1, text: "" }],
  });
  for (const [que, valor] of [
    ["nada", null],
    ["un texto", "Lentejas"],
    ["una lista", []],
    ["un formulario vacío", porEscrito(writingOf(undefined))],
  ] as [string, unknown][]) {
    igual(`${que} no se recupera`, readWriting(valor, CATALOGO), null);
  }
  igual(
    "de lo que no se entienda, el resto",
    readWriting(
      {
        name: "Sopa",
        servings: 4,
        mealTypes: ["lunch", "merienda"],
        season: "otoño",
        rows: [{ name: "Fideos", unit: "puñado" }, "sal", null],
        steps: "Hierve",
      },
      CATALOGO,
    ),
    {
      name: "Sopa",
      description: "",
      servings: "",
      minutes: "",
      asksServings: false,
      mealTypes: ["lunch"],
      season: "all",
      rows: [{ key: 0, name: "Fideos", quantity: "", unit: "none", optional: false, productId: null, source: null }],
      steps: [{ key: 0, text: "" }],
    },
  );

  // Con esto se sabe si la ha cambiado otra persona desde que se dejó.
  check(
    "si tu pareja cambia la receta entretanto, se nota",
    contentOf(writingOf({ ...RECETA, servings: 2 })) !== guardada,
  );
  check(
    "que se borre un producto de casa no es haberla cambiado",
    contentOf(
      writingOf({
        ...RECETA,
        ingredients: RECETA.ingredients.map((i) => ({ ...i, productId: null })),
      }),
    ) === guardada,
  );
}

// --- El ticket -------------------------------------------------------------

const item = (id: string, description: string, productId: string | null): ReceiptItem => ({
  id,
  rawText: description.toUpperCase(),
  description,
  quantity: 1,
  unit: "ud",
  isWeighted: false,
  totalPrice: 1.5,
  pricePerKg: null,
  productId,
  suggestedProductId: null,
  matchStatus: productId ? "auto" : "new_product",
  matchedProductName: null,
});
const LEIDO = reviewOf(
  { storeName: "Mercadona", storeChain: "mercadona", purchasedAt: "2026-12-20", total: 12.4 },
  [item("a", "Leche", "p1"), item("b", "Nectarina", null), item("c", "Pan", null)],
);
const PRODUCTOS = [{ id: "p1" }, { id: "p2" }];
const conLinea = (id: string, cambio: Partial<ReviewLine>): Review => ({
  ...LEIDO,
  lines: LEIDO.lines.map((l) => (l.itemId === id ? { ...l, ...cambio } : l)),
});

seccion("Las correcciones de un ticket");
{
  igual("sin tocar nada, no hay nada que guardar", correctionsIn(LEIDO, LEIDO), null);
  const correcciones: [string, Review][] = [
    ["la tienda", { ...LEIDO, storeName: "Mercadona Valderribas" }],
    ["la cadena", { ...LEIDO, storeChain: "otro" }],
    ["la fecha", { ...LEIDO, purchaseDate: "2026-12-21" }],
    ["el total borrado", { ...LEIDO, total: "" }],
    ["un nombre", conLinea("b", { description: "Nectarinas" })],
    ["una cantidad a medio escribir", conLinea("b", { quantity: "" })],
    ["quitar una línea", conLinea("c", { include: false })],
    ["decir qué producto es", conLinea("b", { productId: "p2" })],
    ["decir que no es ese producto", conLinea("a", { productId: null })],
    ["cómo cuenta en el inventario", conLinea("b", { stockUnitOverride: "ud" })],
    ["que no se sume", conLinea("a", { priceOnlyOverride: true })],
    ["olvidar el nombre viejo", conLinea("a", { replaceAliasId: "n1" })],
    ["quedarse con los dos", conLinea("a", { keepAliasId: "n1" })],
  ];
  for (const [que, corregido] of correcciones) {
    const guardado = correctionsIn(corregido, LEIDO);
    igual(`vuelve ${que}`, withCorrections(LEIDO, porEscrito(guardado), PRODUCTOS), corregido);
  }
  igual(
    "se guarda lo corregido y no el ticket entero",
    correctionsIn(conLinea("b", { quantity: "3" }), LEIDO),
    { lines: { b: { quantity: "3" } } },
  );

  const otroTicket = { ...LEIDO, lines: LEIDO.lines.slice(0, 2) };
  igual(
    "si la línea ya no está, no hay nada que recuperar",
    withCorrections(otroTicket, { lines: { c: { include: false } } }, PRODUCTOS),
    null,
  );
  igual(
    "si el producto que se eligió se ha borrado, se queda como se leyó",
    withCorrections(LEIDO, { lines: { a: { productId: "borrado", quantity: "2" } } }, PRODUCTOS),
    conLinea("a", { quantity: "2" }),
  );
  igual(
    "lo que no se corrige aquí no se puede colar, ni lo que no se entiende",
    withCorrections(
      LEIDO,
      {
        total: 99,
        storeName: null,
        lines: { a: { totalPrice: 0, itemId: "z", include: "no", stockUnitOverride: "caja" }, b: 7 },
      },
      PRODUCTOS,
    ),
    null,
  );
  for (const valor of [null, "x", [], { lines: null }]) {
    igual(`${JSON.stringify(valor)} no recupera nada`, withCorrections(LEIDO, valor, PRODUCTOS), null);
  }
}

console.log(
  fallos === 0
    ? "\nLo que se deja sin guardar: todo correcto.\n"
    : `\nLo que se deja sin guardar: ${fallos} fallo(s).\n`,
);
process.exit(fallos === 0 ? 0 : 1);
