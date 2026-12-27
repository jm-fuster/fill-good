/**
 * Comprobaciones de Hoy, la pantalla con la que se abre la app. Lo ejecuta
 * `npm run check:hoy` (ver `scripts/check-today.mjs`).
 *
 * Prueba las piezas puras que deciden qué se enseña:
 *
 *   · `today/today.ts`: qué se propone gastar y en qué orden, si queda por decidir
 *     qué se come y qué platos se ofrecen entonces.
 *   · `recipes/dish-text.ts`: lo que se dice de un plato en una línea, y que diga
 *     lo mismo que la lista que está debajo.
 *   · `menus/week-ahead.ts`: qué semana se ofrece planificar, aquí y en Menús.
 *
 * Romper cualquiera de estas reglas deja los tipos como estaban. Lo que cambia es
 * que la primera pantalla de la app manda gastar lo que ya se ha pasado, pregunta
 * qué cenar con la cena decidida o dice que falta el pollo que acabas de apuntar. Y que
 * a quien se sienta un domingo a preparar la semana se le ofrece llenar el domingo.
 *
 * Lo que NO se prueba: la consulta que lo reúne (`today/queries.ts`), cuándo se
 * vuelve a pedir (`npm run check:refresco`) ni el pintado.
 */
import {
  getInventoryStatus,
  type FreshnessEstimate,
} from "@/features/inventory/status";
import { nextDaysHref, weekPlanning } from "@/features/menus/week-ahead";
import type { Dish, DishIngredient } from "@/features/recipes/cookable";
import {
  dishLine,
  missingLine,
  mostUrgent,
  withList,
} from "@/features/recipes/dish-text";
import {
  inSpendOrder,
  needsIdea,
  pickIdeas,
  whatToSpend,
  type SpendRow,
} from "@/features/today/today";
import { getWeekDays } from "@/lib/dates";
import { nameList } from "@/lib/name-list";
import { normalizeName } from "@/lib/normalize";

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

const igual = (a: readonly string[], b: readonly string[]) =>
  a.join("|") === b.join("|");

/** Hoy más `dias`, como lo cuenta `getExpiryStatus`. */
const dentroDe = (dias: number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(
    Date.now() + dias * 86_400_000,
  );

const aguanta = (quedan: number, dura = 5): FreshnessEstimate => ({
  until: dentroDe(quedan),
  days: dura,
});

function fila(productName: string, extra: Partial<SpendRow> = {}): SpendRow {
  return {
    id: productName,
    productId: `producto-${productName}`,
    productName,
    productIcon: null,
    categoryIcon: null,
    quantity: 1,
    unit: "ud",
    updatedAt: "2026-12-01T10:00:00Z",
    expiryDate: null,
    estimate: null,
    unseenFor: null,
    useSoon: false,
    minQuantity: null,
    ...extra,
  };
}

// Una despensa con de todo: fechas de envase, aproximadas, marcas y agotados.
const DESPENSA: SpendRow[] = [
  fila("Arroz"),
  fila("Nata caducada", { expiryDate: dentroDe(-2) }),
  fila("Lechuga", { estimate: aguanta(-1) }),
  fila("Queso marcado", { useSoon: true, expiryDate: dentroDe(40) }),
  fila("Yogur", { expiryDate: dentroDe(2) }),
  fila("Pollo", { estimate: aguanta(0, 2) }),
  fila("Leche", { expiryDate: dentroDe(20) }),
  fila("Merluza", { expiryDate: dentroDe(0) }),
  fila("Huevos agotados", { quantity: 0, expiryDate: dentroDe(1) }),
  fila("Jamón caducado y marcado", {
    useSoon: true,
    expiryDate: dentroDe(-1),
  }),
];

// ---------------------------------------------------------------------------
seccion("Qué se propone gastar");
// ---------------------------------------------------------------------------

{
  const salen = whatToSpend(DESPENSA).map((i) => i.name);
  check(
    "por los días que le quedan, lo marcado después, lo que ya se pasó de lo que suele aguantar al final y lo caducado detrás",
    igual(salen, [
      "Merluza",
      "Pollo",
      "Yogur",
      "Queso marcado",
      "Lechuga",
      "Nata caducada",
      "Jamón caducado y marcado",
    ]),
    salen,
  );
}
{
  // El número del título es el del filtro del inventario al que lleva.
  const items = whatToSpend(DESPENSA);
  const flags = DESPENSA.map(getInventoryStatus);
  const cuenta = {
    pronto: items.filter((i) => i.soon).length,
    caducado: items.filter((i) => i.due.state === "expired").length,
  };
  check(
    "la cuenta es la de los filtros «Gastar pronto» y «Caducados» del inventario",
    cuenta.pronto === flags.filter((f) => f.soon).length &&
      cuenta.caducado === flags.filter((f) => f.expired).length &&
      cuenta.pronto > 0 &&
      cuenta.caducado > 0,
    cuenta,
  );
}
{
  const [jamon] = whatToSpend([
    fila("Jamón", { useSoon: true, expiryDate: dentroDe(-1) }),
  ]);
  check(
    "la marca «consumir pronto» no rescata algo que ha caducado",
    jamon?.due.state === "expired",
    jamon,
  );
}
{
  const nada = whatToSpend([
    fila("Leche", { expiryDate: dentroDe(20) }),
    fila("Huevos", { quantity: 0, expiryDate: dentroDe(0) }),
    fila("Pan", { quantity: 0, useSoon: true }),
    fila("Tomates", { quantity: 0, estimate: aguanta(-1) }),
  ]);
  check("lo que no queda no se gasta, y lo que va para largo no corre prisa", nada.length === 0, nada);
}
{
  // Lo que nadie ha tocado en mucho tiempo sigue en el inventario, pero mandar
  // gastarlo es mandar a buscar algo que puede que ya no esté.
  const unseenFor = "3 semanas";
  const salen = whatToSpend([
    fila("Lechuga", { unseenFor, estimate: aguanta(-1) }),
    fila("Pan marcado", { unseenFor, useSoon: true }),
    fila("Nata caducada", { unseenFor, expiryDate: dentroDe(-9) }),
    fila("Yogur", { expiryDate: dentroDe(2) }),
  ]).map((i) => i.name);
  check(
    "ni lo que puede que ya no quede, salvo que haya caducado: eso hay que tirarlo",
    igual(salen, ["Yogur", "Nata caducada"]),
    salen,
  );
}
{
  // Lo recién terminado vuelve a su sitio: el servidor ya no lo manda y la
  // pantalla lo mezcla con lo que queda.
  const items = whatToSpend(DESPENSA);
  const [primero, segundo, ...resto] = items;
  const mezclado = inSpendOrder([segundo, ...resto, primero]);
  check(
    "lo que se acaba de terminar no cambia de sitio",
    igual(
      mezclado.slice(0, 2).map((i) => i.name),
      [primero.name, segundo.name],
    ),
    mezclado.map((i) => i.name),
  );
}
{
  const dos = whatToSpend([
    fila("Tomates", { expiryDate: dentroDe(1) }),
    fila("Ácido", { expiryDate: dentroDe(1) }),
    fila("Berenjena", { expiryDate: dentroDe(1) }),
  ]).map((i) => i.name);
  check("con los mismos días, por orden alfabético", igual(dos, ["Ácido", "Berenjena", "Tomates"]), dos);
}

// ---------------------------------------------------------------------------
seccion("Cuándo se pregunta qué se come");
// ---------------------------------------------------------------------------

{
  const plato = (slot: string, skippedAt: string | null = null) => ({
    slot,
    skippedAt,
  });
  const descartado = "2026-12-01T12:00:00Z";
  const casos: [string, boolean, boolean][] = [
    ["sin nada en el menú, sí", needsIdea([], "lunch"), true],
    ["con la comida puesta, no", needsIdea([plato("lunch")], "lunch"), false],
    [
      "a mediodía con la cena puesta, tampoco: hoy ya tiene plan",
      needsIdea([plato("dinner")], "lunch"),
      false,
    ],
    [
      "por la tarde, lo que se comió a mediodía no contesta a la cena",
      needsIdea([plato("lunch")], "dinner"),
      true,
    ],
    [
      "ni el desayuno a la comida",
      needsIdea([plato("breakfast")], "lunch"),
      true,
    ],
    [
      "un plato descartado deja el hueco libre",
      needsIdea([plato("dinner", descartado)], "dinner"),
      true,
    ],
    [
      "salvo que haya otro en su sitio",
      needsIdea([plato("dinner", descartado), plato("dinner")], "dinner"),
      false,
    ],
  ];
  for (const [nombre, sale, espera] of casos) {
    check(nombre, sale === espera, { sale });
  }
}

// ---------------------------------------------------------------------------
seccion("Qué platos se proponen");
// ---------------------------------------------------------------------------

function lleva(
  name: string,
  status: DishIngredient["status"],
  extra: Partial<DishIngredient> = {},
): DishIngredient {
  return {
    key: `p:${normalizeName(name)}`,
    name,
    quantity: null,
    unit: null,
    optional: false,
    basic: false,
    status,
    madeWith: null,
    doubtful: false,
    urgency: null,
    ...extra,
  };
}

function plato(name: string, ingredients: DishIngredient[]): Dish {
  return {
    key: normalizeName(name),
    ref: { kind: "seed", id: name },
    name,
    description: null,
    servings: 2,
    prepMinutes: null,
    hasSteps: false,
    ingredients,
    away: ingredients.filter(
      (i) => !i.optional && (i.status === "missing" || i.status === "list"),
    ).length,
    clash: null,
    clashTip: null,
    allergens: [],
  };
}

const LISTOS = ["Tortilla", "Lentejas", "Pasta con tomate", "Ensalada"].map(
  (n) => plato(n, [lleva("Huevos", "stock")]),
);
const LE_FALTA_UNA = plato("Pollo al horno", [
  lleva("Pollo", "stock"),
  lleva("Patatas", "missing"),
]);
const LE_FALTAN_DOS = plato("Paella", [
  lleva("Arroz", "stock"),
  lleva("Gambas", "missing"),
  lleva("Mejillones", "list"),
]);

{
  const tres = pickIdeas(LISTOS, [], []).map((d) => d.name);
  check(
    "tres como mucho y en el orden en que llegan",
    igual(tres, ["Tortilla", "Lentejas", "Pasta con tomate"]),
    tres,
  );
}
{
  const sale = pickIdeas([LE_FALTA_UNA, LE_FALTAN_DOS], [], []).map(
    (d) => d.name,
  );
  check(
    "vale uno al que le falta una cosa, pero no dos aunque una esté apuntada",
    igual(sale, ["Pollo al horno"]),
    sale,
  );
}
{
  const sale = pickIdeas(LISTOS, ["TORTILLA ", "Lentejas"], []).map(
    (d) => d.name,
  );
  check(
    "ni lo que ya está en el menú de hoy, se haya descartado o no",
    igual(sale, ["Pasta con tomate", "Ensalada"]),
    sale,
  );
}
{
  const sale = pickIdeas(LISTOS, [], ["TORTILLA "]).map((d) => d.name);
  check(
    "lo de otro día, ya comido o por comer, cede el sitio",
    igual(sale, ["Lentejas", "Pasta con tomate", "Ensalada"]),
    sale,
  );
}
{
  const sale = pickIdeas(
    LISTOS.slice(0, 2),
    [],
    ["Tortilla", "Lentejas"],
  ).map((d) => d.name);
  check(
    "pero sale si no hay otra cosa, en el orden de siempre",
    igual(sale, ["Tortilla", "Lentejas"]),
    sale,
  );
}

// ---------------------------------------------------------------------------
seccion("Qué semana se ofrece planificar");
// ---------------------------------------------------------------------------

/** Una semana cualquiera, de lunes a domingo, con un año de por medio. */
const SEMANA = getWeekDays("2026-12-28");
const [LUNES, , MIERCOLES, , VIERNES, SABADO, DOMINGO] = SEMANA as [
  string,
  string,
  string,
  string,
  string,
  string,
  string,
];
/** Esa semana, con dos huecos libres por cada uno de esos días. */
const planifica = (
  hoy: string,
  libres: readonly string[],
  nextHasDishes = false,
  weekStart = LUNES,
) =>
  weekPlanning({
    weekStart,
    today: hoy,
    freeDates: libres.flatMap((d) => [d, d]),
    nextHasDishes,
  });
const desde = (hoy: string) => SEMANA.filter((d) => d >= hoy);

{
  const p = planifica(MIERCOLES, desde(MIERCOLES));
  check(
    "entre semana y con huecos, generar esta",
    p.generate && p.nextWeek === null && p.onTop === "all",
    p,
  );
}
{
  const p = planifica(MIERCOLES, [MIERCOLES]);
  check(
    "con el resto de la semana decidido ya se puede pasar a la que viene",
    p.generate && p.nextWeek === "plan",
    p,
  );
}
{
  const p = planifica(MIERCOLES, []);
  check("sin nada libre, la que viene va debajo de esta", p.nextWeek === "plan" && !p.onTop, p);
}
{
  const p = planifica(MIERCOLES, [], true);
  check(
    "si la que viene ya tiene platos, entre semana no se dice nada",
    p.nextWeek === null && !p.onTop,
    p,
  );
}
{
  const p = planifica(VIERNES, desde(VIERNES));
  check("el viernes, con el fin de semana libre, aún toca esta", p.nextWeek === null, p);
}
{
  const p = planifica(SABADO, desde(SABADO));
  check(
    "el sábado se ofrecen las dos",
    p.generate && p.nextWeek === "plan" && p.onTop === "all",
    p,
  );
}
{
  const p = planifica(SABADO, []);
  check(
    "y con esta completa, arriba va solo la que viene",
    p.generate && p.nextWeek === "plan" && p.onTop === "nextWeek",
    p,
  );
}
{
  const p = planifica(SABADO, [], true);
  check("si la que viene ya está hecha, nada arriba", p.nextWeek === null && !p.onTop, p);
}
{
  const p = planifica(DOMINGO, [DOMINGO]);
  check(
    "el domingo, la que viene, que en esta no queda nada por delante",
    !p.generate && p.nextWeek === "plan" && p.onTop === "all",
    p,
  );
}
{
  const p = planifica(DOMINGO, []);
  check("y va arriba aunque el domingo esté decidido", p.nextWeek === "plan" && p.onTop === "all", p);
}
{
  const p = planifica(DOMINGO, [], true);
  check("si ya está hecha, el domingo se va a verla", p.nextWeek === "see" && p.onTop === "all", p);
}
{
  const p = planifica(MIERCOLES, SEMANA, false, "2027-01-04");
  check(
    "mirando una semana que no ha llegado, se genera esa y nada más",
    p.generate && p.nextWeek === null && p.onTop === "all",
    p,
  );
}
{
  const p = planifica(MIERCOLES, [], false, "2026-12-21");
  check(
    "y mirando una que ya pasó, nada",
    !p.generate && p.nextWeek === null && !p.onTop,
    p,
  );
}
check(
  "«los próximos días» desde Hoy: el domingo, la semana que viene",
  nextDaysHref(MIERCOLES) === "/menus?week=2026-12-31" &&
    nextDaysHref(DOMINGO) === "/menus?week=2027-01-04",
  [nextDaysHref(MIERCOLES), nextDaysHref(DOMINGO)],
);

// ---------------------------------------------------------------------------
seccion("Lo que se dice de un plato, con la lista delante");
// ---------------------------------------------------------------------------

const lista = (...names: string[]) => ({
  productIds: new Set(names.map(normalizeName)),
  names: new Set<string>(),
});
const suelto = (...names: string[]) => ({
  productIds: new Set<string>(),
  names: new Set(names.map(normalizeName)),
});

{
  check(
    "lo que falta por comprar y lo que ya está apuntado, por separado",
    missingLine(LE_FALTAN_DOS) ===
      "Te falta: Gambas · Ya en la lista: Mejillones",
    missingLine(LE_FALTAN_DOS),
  );
  const conGambas = missingLine(withList(LE_FALTAN_DOS, lista("Gambas", "Mejillones")));
  check(
    "al apuntarlo debajo deja de faltar",
    conGambas === "Ya en la lista: Gambas y Mejillones",
    conGambas,
  );
  const aMano = missingLine(withList(LE_FALTAN_DOS, suelto("gambas", "mejillones")));
  check(
    "también si se escribe a mano, sin elegir el producto",
    aMano === "Ya en la lista: Gambas y Mejillones",
    aMano,
  );
  const vacia = missingLine(withList(LE_FALTAN_DOS, lista()));
  check(
    "y al quitarlo de la lista vuelve a faltar",
    vacia === "Te falta: Gambas y Mejillones",
    vacia,
  );
}
{
  // La receta pide «Leche» y en la lista está la semidesnatada: lo decidió el
  // servidor y la clave es la del producto que vale, no la de lo que pide.
  const natillas = plato("Natillas", [
    lleva("Huevos", "stock"),
    lleva("Leche", "list", {
      key: `p:${normalizeName("Leche semidesnatada")}`,
      madeWith: "Leche semidesnatada",
    }),
  ]);
  const con = withList(natillas, lista("Leche semidesnatada")).ingredients[1];
  check(
    "lo apuntado con otro nombre sigue apuntado",
    con.status === "list" && con.madeWith === "Leche semidesnatada",
    con,
  );
  const sin = withList(natillas, lista()).ingredients[1];
  check(
    "y si se quita, no se queda diciendo con qué se iba a hacer",
    sin.status === "missing" && sin.madeWith === null,
    sin,
  );
}
{
  const enCasa = withList(LISTOS[0], lista("Huevos")).ingredients[0];
  check("lo que hay en casa lo hay, esté o no en la lista", enCasa.status === "stock", enCasa);
}
{
  const guiso = plato("Guiso", [
    lleva("Ternera", "stock"),
    lleva("Sal", "stock", { basic: true }),
    lleva("Perejil", "missing", { optional: true }),
  ]);
  check(
    "con todo en casa se dice de qué sale: sin la sal y sin lo opcional",
    missingLine(guiso) === null && dishLine(guiso) === "Ternera",
    dishLine(guiso),
  );
}
{
  const corre = plato("Crema", [
    lleva("Queso", "stock", {
      urgency: { days: null, state: "soon", label: "Consumir pronto" },
    }),
    lleva("Calabacín", "stock", {
      urgency: { days: 2, state: "soon", label: "Aguanta unos 2 días" },
    }),
    lleva("Nata", "stock", {
      urgency: { days: 1, state: "soon", label: "Caduca mañana" },
    }),
  ]);
  check(
    "de lo que corre prisa se nombra lo que antes se pasa",
    mostUrgent(corre)?.name === "Nata",
    mostUrgent(corre),
  );
  check("y sin prisas no se nombra nada", mostUrgent(LISTOS[0]) === null);
}

// ---------------------------------------------------------------------------
seccion("Los nombres que caben");
// ---------------------------------------------------------------------------

{
  const casos: [string[], number | undefined, string][] = [
    [["Leche"], undefined, "Leche"],
    [["Leche", "Pan"], undefined, "Leche y Pan"],
    // Con uno de más se nombra también: «y 1 más» ocupa lo mismo.
    [["Leche", "Pan", "Arroz", "Sal"], undefined, "Leche, Pan, Arroz y Sal"],
    [
      ["Leche", "Pan", "Arroz", "Sal", "Ajo"],
      undefined,
      "Leche, Pan, Arroz y 2 más",
    ],
    [["Leche", "Pan", "Arroz", "Sal"], 1, "Leche y 3 más"],
  ];
  for (const [nombres, max, espera] of casos) {
    const sale = nameList(nombres, max);
    check(`${nombres.length} ${max ? `con sitio para ${max}` : "nombres"}: «${espera}»`, sale === espera, sale);
  }
}

console.log(
  fallos === 0
    ? "\nHoy: todo en orden."
    : `\nHoy: ${fallos} comprobaciones fallidas.`,
);
process.exitCode = fallos === 0 ? 0 : 1;
