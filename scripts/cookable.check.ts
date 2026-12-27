/**
 * Comprobaciones de «Qué puedes cocinar». Lo ejecuta `npm run check:platos` (ver
 * `scripts/check-cookable.mjs`).
 *
 * Prueba los módulos puros que deciden qué platos salen con la despensa:
 *
 *   · `menus/ingredient-match.ts`: qué se da por hecho que hay y qué producto vale
 *     por otro. Son reglas sobre nombres, así que lo que se fija es sobre todo lo
 *     que NO vale: decir «te falta» de más se corrige de un vistazo; prometer un
 *     salmón a la plancha con el ahumado, no.
 *   · `recipes/cookable.ts`: qué platos entran, en qué orden y en qué grupo.
 *   · `recipes/starter-dishes.ts`: la cuenta del botón «Añadir N productos». Corre
 *     en el navegador con los datos ya masticados, o sea que es una segunda cuenta
 *     de lo mismo, y promete un número que la pantalla siguiente enseña. Aquí se
 *     comparan las dos con el pack y el catálogo de verdad.
 *   · `recipes/seed`: cómo se hace cada plato del pack.
 *   · `trigramSearch`, en `lib/similarity.ts`: el atajo con el que se busca el
 *     producto de nombre más parecido. Cuál de los parecidos vale, en la primera.
 *
 * Nada de esto lo ve el compilador: quitar cualquiera de las reglas deja los
 * tipos como estaban y lo que cambia es qué plato se le propone a quién.
 *
 * Lo que NO se prueba: las consultas (`cookable-server.ts`), el pintado, ni que
 * «lo que falta» sea lo que la lista apuntaría (eso, en `check:menu`). Lo que
 * escriben los dos botones de la ficha está en `check:guardas`, y qué platos no van
 * con lo que se come en casa, en `check:evita`.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { isAssumedBasic, varietyOf } from "@/features/menus/ingredient-match";
import {
  buildCatalogIndex,
  pantryStock,
  resolveAvailable,
  type CatalogEntry,
} from "@/features/menus/missing";
import {
  describeDish,
  dishNeeds,
  groupDishes,
  rankDishes,
  summarizeDishes,
  urgentProducts,
  type CandidateIngredient,
  type CookingMoment,
  type Dish,
  type DishCandidate,
  type UrgencyRow,
} from "@/features/recipes/cookable";
import { readAvoided } from "@/features/recipes/avoided";
import { recipeInputSchema } from "@/features/recipes/schemas";
import { SEED_RECIPES } from "@/features/recipes/seed";
import { countDishes } from "@/features/recipes/starter-dishes";
import { findStepTimers } from "@/features/recipes/step-timers";
import { todayLocalISO } from "@/lib/dates";
import { normalizeName } from "@/lib/normalize";
import { sameWord } from "@/lib/product-words";
import { trigramSearch, trigramSimilarity } from "@/lib/similarity";
import type { UnitType } from "@/lib/supabase/types";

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

// ---------------------------------------------------------------------------
seccion("Lo que se da por hecho que hay");
// ---------------------------------------------------------------------------

{
  const basicos = ["Sal", "Aceite de oliva virgen extra", "Pimienta", "Agua", "Vinagre"];
  const no = basicos.filter((n) => !isAssumedBasic(normalizeName(n)));
  check("la sal, el aceite, la pimienta, el agua y el vinagre", no.length === 0, no);
}
{
  // Parecidos que no están en todas las casas, y lo que se acaba a media receta.
  const parecidos = ["Aceite de sésamo", "Agua de coco", "Vinagre balsámico", "Azúcar", "Harina"];
  const si = parecidos.filter((n) => isAssumedBasic(normalizeName(n)));
  check("pero no sus primos, ni el azúcar o la harina", si.length === 0, si);
}

// ---------------------------------------------------------------------------
seccion("Qué producto vale por lo que pide la receta");
// ---------------------------------------------------------------------------

const producto = (id: string, name: string): CatalogEntry => ({
  id,
  name,
  normalizedName: normalizeName(name),
  defaultUnit: "ud",
});

const VALEN: [ingrediente: string, producto: string][] = [
  ["Leche", "Leche semidesnatada Lauki 1L"],
  ["Leche", "Leche sin lactosa"],
  ["Tomates", "Tomate pera"],
  ["Pimientos", "Pimiento rojo"],
  ["Cebollas", "Cebolla morada"],
  ["Pechugas de pollo", "Pechuga pollo fileteada"],
  ["Pan", "Pan integral"],
  ["Huevos", "Huevos camperos L"],
  // Cómo viene envasado no cambia el plato.
  ["Atún en lata", "Atún claro en aceite"],
  ["Guisantes congelados", "Guisantes extrafinos"],
  ["Garbanzos cocidos", "Garbanzo pedrosillano cocido"],
];
const NO_VALEN: [ingrediente: string, producto: string][] = [
  ["Leche", "Leche de avena"],
  ["Leche", "Leche condensada"],
  ["Leche", "Leche corporal"],
  ["Tomates", "Tomate frito"],
  ["Patatas", "Patatas fritas"],
  ["Pan", "Pan rallado"],
  ["Salmón", "Salmón ahumado"],
  ["Pechugas de pollo", "Pechuga de pavo"],
  ["Pechugas de pollo", "Pechuga de pollo empanada"],
  ["Cebollas", "Cebolla frita"],
  ["Ajos", "Ajo en polvo"],
  ["Arroz", "Arroz con leche"],
  ["Pimientos", "Pimientos del piquillo"],
  ["Gambas congeladas", "Gambas al ajillo"],
  ["Garbanzos cocidos", "Garbanzos secos"],
  ["Atún en lata", "Paté de atún"],
  ["Jamón cocido", "Jamón serrano"],
  // Va en un solo sentido: pedir rallado es pedir rallado.
  ["Queso rallado", "Queso en lonchas"],
  // El diccionario no conoce el miso, así que no hay quien confirme que lo es.
  ["Miso", "Miso instantáneo"],
];
/** Lo que no es una variedad, pero se llama casi igual y es lo mismo. */
const SE_PARECEN: [ingrediente: string, producto: string][] = [
  ["Tomate frito", "Tomate frito Orlando"],
  ["Leche semidestanada", "Leche semidesnatada"],
  ["Pechuga de pollo", "Pechugas de pollo"],
  // La receta empieza por el corte o el envase, y lo que es va después.
  ["Filete de merluza", "Merluza"],
  ["Lomos de salmón", "Salmón"],
  ["Lata de atún", "Atún en lata"],
  ["Lonchas de jamón serrano", "Jamón serrano"],
  ["Media cebolla", "Cebollas"],
  // Cómo lo quiere la receta es cosa de quien cocina.
  ["Lentejas secas", "Lentejas"],
  ["Zanahoria rallada", "Zanahorias"],
  // Que el producto diga de más no lo cambia.
  ["Hamburguesa de pollo", "Hamburguesa de pollo campero sin gluten"],
];
/** Los que tienen letras de sobra en común. Las seis primeras salieron en casas reales. */
const SOLO_SE_PARECEN: [ingrediente: string, producto: string][] = [
  ["Mantequilla", "Galleta con mantequilla"],
  ["Pechugas de pollo", "Alitas de pollo"],
  ["Pechugas de pollo", "Tiras de pollo"],
  ["Jamón cocido", "Cocido"],
  ["Avena", "Leche avena"],
  ["Tomate", "Tomate frito"],
  ["Dientes de ajo", "Pasta de dientes"],
  ["Pechuga", "Lechuga"],
  ["Leche", "Leche avena"],
  ["Naranja", "Zumo naranja"],
  ["Carrilleras", "Croquetas de carrillera"],
  // De otra cosa. Con la lista de la compra de por medio: a la casa sin gluten le
  // apuntaba la de trigo.
  ["Harina de maíz", "Harina de trigo"],
  ["Aceite de coco", "Aceite de girasol"],
  ["Filete de pollo", "Filete de pavo"],
  // Aquí es la receta la que dice algo que el producto no.
  ["Macarrones sin gluten", "Macarrones"],
  ["Carne picada vegetal", "Carne picada"],
  ["Mantequilla vegana", "Mantequilla"],
  ["Salmón ahumado", "Salmón"],
  ["Pimientos del piquillo", "Pimientos"],
];
const vale = ([a, b]: [string, string]) =>
  varietyOf(normalizeName(a))(normalizeName(b));
/** La pregunta entera, como la hace la app: ¿lo tiene una casa en la que solo hay eso? */
const loTiene = ([a, b]: [string, string]) =>
  resolveAvailable(
    normalizeName(a),
    null,
    buildCatalogIndex([producto("eso", b)]),
    new Set(["eso"]),
  ) !== null;
{
  const mal = VALEN.filter((par) => !vale(par));
  check(`${VALEN.length} variedades del mismo producto`, mal.length === 0, mal);
}
{
  const mal = NO_VALEN.filter(vale);
  check(`${NO_VALEN.length} que se llaman parecido y son otra cosa`, mal.length === 0, mal);
}
{
  const buenas = [...VALEN, ...SE_PARECEN];
  const mal = buenas.filter((par) => !loTiene(par));
  check(`con ${buenas.length} de ellos en casa, la receta lo tiene`, mal.length === 0, mal);
}
{
  const malas = [...NO_VALEN, ...SOLO_SE_PARECEN];
  const mal = malas.filter(loTiene);
  check(`con otros ${malas.length} no, por mucho que se parezcan`, mal.length === 0, mal);
}
{
  // Unos dientes de ajo vinculados a «Ajos», que se han acabado.
  const casa = buildCatalogIndex([
    producto("ajos", "Ajos"),
    producto("morado", "Ajo morado malla"),
    producto("pasta", "Pasta de dientes"),
  ]);
  const sale = (hay: string) =>
    resolveAvailable("dientes de ajo", "ajos", casa, new Set([hay]))?.productId ?? null;
  check("lo vinculado también encuentra sus variedades", sale("morado") === "morado", sale("morado"));
  check("y no se cambia por lo que solo se le parece", sale("pasta") === "ajos", sale("pasta"));
}
{
  // Las alitas se parecen más. Descartarlas no puede dejar sin las pechugas.
  const casa = buildCatalogIndex([
    producto("alitas", "Alitas de pollo"),
    producto("pechuga", "Pechuga de pollo entera Alipende"),
  ]);
  const cual = resolveAvailable("pechugas de pollo", null, casa, new Set(["alitas", "pechuga"]));
  check("el más parecido de los que valen, no el más parecido", cual?.productId === "pechuga", cual);
}

// ---------------------------------------------------------------------------
// El hogar de prueba
// ---------------------------------------------------------------------------

const CATALOGO = [
  producto("patatas", "Patatas"),
  producto("huevos", "Huevos"),
  producto("cebollas", "Cebollas"),
  producto("leche", "Leche"),
  producto("semi", "Leche semidesnatada"),
  producto("arroz", "Arroz"),
  producto("sal", "Sal"),
  producto("perejil", "Perejil"),
];
const INDICE = buildCatalogIndex(CATALOGO);
const HOY = todayLocalISO();
const dentroDe = (dias: number) => {
  const d = new Date(`${HOY}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
};
const CENA_DE_INVIERNO: CookingMoment = { todayISO: HOY, season: "winter", slot: "dinner" };
const NADA_QUE_EVITAR = readAvoided({ dietStyle: "omnivore", avoidText: null });

const ing = (name: string, optional = false): CandidateIngredient => ({
  name,
  productId: null,
  quantity: 1,
  unit: "ud",
  optional,
});
function plato(
  name: string,
  ingredientes: (string | CandidateIngredient)[],
  extra: Partial<DishCandidate> = {},
): DishCandidate {
  return {
    ref: { kind: "seed", id: normalizeName(name) },
    name,
    description: null,
    servings: 2,
    prepMinutes: null,
    hasSteps: false,
    mealTypes: ["dinner"],
    seasons: ["all"],
    ingredients: ingredientes.map((i) => (typeof i === "string" ? ing(i) : i)),
    avgRating: null,
    lastCookedAt: null,
    ...extra,
  };
}

/**
 * Una fila de la despensa: producto, cantidad y, si acaso, días a la caducidad o,
 * sin fecha, lo que le queda de lo que suele aguantar (de una semana).
 */
type Fila = [id: string, cantidad: number, caducaEn?: number, aguanta?: number];

/** `dudoso` son las filas que nadie toca desde hace tanto que puede que ya no queden. */
function salen(
  platos: DishCandidate[],
  despensa: Fila[],
  {
    dudoso = [],
    lista = [],
    momento = CENA_DE_INVIERNO,
  }: { dudoso?: Fila[]; lista?: string[]; momento?: CookingMoment } = {},
): Dish[] {
  const filas: (UrgencyRow & { productName: string })[] = [
    ...despensa.map((fila) => ({ fila, unseenFor: null })),
    ...dudoso.map((fila) => ({ fila, unseenFor: "3 semanas" })),
  ].map(({ fila: [id, quantity, caduca, aguanta], unseenFor }) => ({
    productId: id,
    productName: CATALOGO.find((p) => p.id === id)!.name,
    quantity,
    expiryDate: caduca === undefined ? null : dentroDe(caduca),
    estimate: aguanta === undefined ? null : { until: dentroDe(aguanta), days: 7 },
    unseenFor,
    useSoon: false,
    minQuantity: null,
  }));
  return rankDishes({
    avoided: NADA_QUE_EVITAR,
    candidates: platos,
    index: INDICE,
    pantry: { ...pantryStock(filas), listProductIds: new Set(lista), listNames: new Set() },
    urgent: urgentProducts(filas),
    moment: momento,
  });
}
const nombres = (platos: readonly Dish[]) => platos.map((d) => d.name).join(", ");

const TORTILLA = plato("Tortilla", ["Patatas", "Huevos", "Cebollas", "Sal"]);
const PURE = plato("Puré", ["Patatas", "Leche", "Sal"]);

// ---------------------------------------------------------------------------
seccion("Qué platos salen");
// ---------------------------------------------------------------------------

{
  const [d] = salen([TORTILLA], [["patatas", 1], ["huevos", 1], ["cebollas", 1]]);
  check("con todo en casa no falta nada, aunque nadie apunte la sal", d?.away === 0, d);
  check(
    "y la sal sale como lo que es: supuesta",
    d?.ingredients.find((i) => i.name === "Sal")?.status === "assumed",
    d?.ingredients,
  );
}
{
  const [d] = salen([TORTILLA], [["patatas", 1], ["huevos", 1], ["cebollas", 1], ["sal", 0]]);
  check("si la casa lleva la cuenta de su sal y está a cero, falta", d?.away === 1, d);
}
{
  const [d] = salen([TORTILLA], [["patatas", 1], ["huevos", 1]], { lista: ["cebollas"] });
  check("lo apuntado en la lista todavía no está en casa", d?.away === 1, d);
}
{
  const [d] = salen(
    [plato("Tortilla", ["Patatas", "Huevos", ing("Perejil", true)])],
    [["patatas", 1], ["huevos", 1]],
  );
  check("lo opcional no hace falta", d?.away === 0, d);
}
{
  // La leche de la masa y la de la salsa: la ficha dice la que hace falta en total.
  const parte = (quantity: number | null, unit: UnitType | null, optional = false) => ({
    ...ing("Leche", optional),
    quantity,
    unit,
  });
  const leche = (...partes: CandidateIngredient[]) => {
    const [d] = salen([plato("Crepes", partes)], [["leche", 1]]);
    const filas = d.ingredients.filter((i) => i.name === "Leche");
    return filas.map((i) => `${i.quantity} ${i.unit}${i.optional ? " ?" : ""}`).join(" | ");
  };
  const casos: [que: string, sale: string, esperado: string][] = [
    ["en dos partes de la receta, se suma", leche(parte(250, "ml"), parte(50, "ml")), "300 ml"],
    ["también en otra medida", leche(parte(1, "l"), parte(500, "ml")), "1.5 l"],
    ["si no se puede sumar, lo primero", leche(parte(2, "ud"), parte(50, "ml")), "2 ud"],
    ["la que no dice cuánta no quita la otra", leche(parte(null, null), parte(50, "ml")), "50 ml"],
    [
      "opcional, solo si lo es en las dos",
      leche(parte(250, "ml"), parte(50, "ml", true)),
      "300 ml",
    ],
  ];
  for (const [que, sale, esperado] of casos) check(que, sale === esperado, sale);
}
{
  const ds = salen([TORTILLA, PURE], [["arroz", 1]]);
  check("un plato del que no hay nada en casa no sale", ds.length === 0, nombres(ds));
}
{
  // Con esto contando, a quien solo tiene apuntado el aceite le salía el pack entero.
  const ds = salen(
    [TORTILLA, plato("Arroz", ["Arroz", ing("Perejil", true)])],
    [["sal", 1], ["perejil", 1]],
  );
  check("ni si de él solo están la sal o lo opcional", ds.length === 0, nombres(ds));
}
{
  const [d] = salen([PURE], [["patatas", 1], ["leche", 0], ["semi", 1]]);
  const leche = d?.ingredients.find((i) => i.name === "Leche");
  check("la semidesnatada vale por la leche que se acabó", d?.away === 0, d);
  check("y se dice con qué se hace", leche?.madeWith === "Leche semidesnatada", leche);
}
{
  const [d] = salen([PURE], [["patatas", 1], ["leche", 1], ["semi", 1]]);
  const leche = d?.ingredients.find((i) => i.name === "Leche");
  check("con la leche en casa no hay nada que explicar", leche?.madeWith === null, leche);
}

// ---------------------------------------------------------------------------
seccion("Con lo que puede que ya no quede no se cuenta");
// ---------------------------------------------------------------------------

{
  // Unas cebollas de hace un mes. Proponer la tortilla con ellas es mandar a la
  // cocina a por algo que no está.
  const cebollas = (despensa: Fila[], lista?: string[]) => {
    const [d] = salen([TORTILLA], [["patatas", 1], ["huevos", 1], ...despensa], {
      dudoso: [["cebollas", 1]],
      lista,
    });
    return { away: d?.away, ...d?.ingredients.find((i) => i.name === "Cebollas") };
  };
  const solas = cebollas([]);
  check("al plato le faltan", solas.away === 1 && solas.status === "missing", solas);
  check("y se sabe por qué, que el inventario las sigue enseñando", solas.doubtful === true, solas);
  const otras = cebollas([["cebollas", 2]]);
  check(
    "si hay otras de las que no se duda, el plato las tiene",
    otras.away === 0 && otras.status === "stock" && otras.doubtful === false,
    otras,
  );
  const apuntadas = cebollas([], ["cebollas"]);
  check("y si ya están en la lista, están apuntadas", apuntadas.status === "list", apuntadas);
}
{
  const [d] = salen([TORTILLA], [["patatas", 1], ["huevos", 1], ["cebollas", 1]], {
    dudoso: [["sal", 1]],
  });
  const sal = d?.ingredients.find((i) => i.name === "Sal");
  check("la sal que lleva meses sin tocarse no se da por hecha: esa casa la apunta", sal?.status === "missing", sal);
}
{
  const ds = salen([TORTILLA, PURE], [["arroz", 1]], { dudoso: [["patatas", 1], ["leche", 1]] });
  check("un plato del que solo hay dudas no sale", ds.length === 0, nombres(ds));
}

// ---------------------------------------------------------------------------
seccion("En qué orden");
// ---------------------------------------------------------------------------

const DESPENSA: Fila[] = [["patatas", 1], ["huevos", 1], ["arroz", 1]];
const A = plato("A", ["Patatas"]);
const B = plato("B", ["Huevos"]);

{
  const falta = plato("Le falta una", ["Huevos", "Cebollas"], { avgRating: 5 });
  const ds = salen([falta, plato("Entero", ["Patatas"], { avgRating: 1 })], DESPENSA);
  check("primero lo que ya se puede hacer, guste lo que guste", ds[0]?.name === "Entero", nombres(ds));
}
{
  const ds = salen([A, B], [["patatas", 1], ["huevos", 1, 1]]);
  check("entre iguales, el que gasta lo que caduca", ds[0]?.name === "B", nombres(ds));
}
{
  const ds = salen([A, B], [["patatas", 1], ["huevos", 1, -2]]);
  check("pero lo ya caducado no empuja a cocinarlo", ds[0]?.name === "A", nombres(ds));
  check(
    "aunque el plato sale, con su aviso",
    ds[1]?.ingredients[0]?.urgency?.state === "expired",
    ds[1]?.ingredients,
  );
}
{
  const ds = salen([A, B], [["patatas", 1], ["huevos", 1, undefined, 1]]);
  check(
    "lo fresco sin fecha empuja igual, y no dice que caduque",
    ds[0]?.name === "B" &&
      ds[0].ingredients[0]?.urgency?.label === "Aguanta un día más",
    ds[0]?.ingredients,
  );
}
{
  const ds = salen([A, B], [["patatas", 1], ["huevos", 1, undefined, -2]]);
  check(
    "y pasado lo que suele aguantar deja de empujar, sin darlo por caducado",
    ds[0]?.name === "A" && ds[1]?.ingredients[0]?.urgency?.state === "soon",
    ds.map((d) => d.ingredients),
  );
}
{
  const ds = salen([plato("A", ["Patatas"], { lastCookedAt: dentroDe(-2) }), B], DESPENSA);
  check("lo de antes de ayer descansa", ds[0]?.name === "B", nombres(ds));
}
{
  const verano = plato("A", ["Patatas"], { seasons: ["summer"] });
  check("lo de verano, en invierno, al final", nombres(salen([verano, B], DESPENSA)) === "B, A");
  const agosto = { ...CENA_DE_INVIERNO, season: "summer" as const };
  check("y en verano, en su sitio", nombres(salen([verano, B], DESPENSA, { momento: agosto })) === "A, B");
}
{
  const comida = plato("A", ["Patatas"], { mealTypes: ["lunch"] });
  check("a la hora de cenar, lo de cenar", nombres(salen([comida, B], DESPENSA)) === "B, A");
}
check("a igualdad se respeta el orden en que llegan", nombres(salen([B, A], DESPENSA)) === "B, A");

{
  const fila = (
    productId: string,
    quantity: number,
    dias: number,
    { useSoon = false, unseenFor = null }: { useSoon?: boolean; unseenFor?: string | null } = {},
  ) => ({
    productId,
    quantity,
    expiryDate: dentroDe(dias),
    estimate: null,
    unseenFor,
    useSoon,
    minQuantity: null,
  });
  const urgente = urgentProducts([
    fila("huevos", 1, 2),
    fila("huevos", 1, 1),
    fila("huevos", 1, 3),
    fila("patatas", 0, -1),
    fila("arroz", 1, 200),
    fila("leche", 1, 40, { useSoon: true }),
    fila("cebollas", 1, 1, { useSoon: true, unseenFor: "3 semanas" }),
  ]);
  check("de varias filas del mismo producto manda la que antes caduca", urgente.get("huevos")?.days === 1);
  check("lo agotado no corre prisa", !urgente.has("patatas"));
  check("ni lo que caduca el año que viene", !urgente.has("arroz"));
  check("ni lo que puede que ya no quede, lleve la marca que lleve", !urgente.has("cebollas"));
  check("lo marcado «consumir pronto» sí, y no por la fecha", urgente.get("leche")?.days === null, urgente.get("leche"));
}

// ---------------------------------------------------------------------------
seccion("Los grupos de la pantalla y el aviso del inventario");
// ---------------------------------------------------------------------------

{
  const con = (away: number, n: number) =>
    Array.from({ length: n }, (_, i) => ({ name: `${away}-${i}`, away }) as Dish);
  const forma = (ds: Dish[]) => groupDishes(ds).map((g) => `${g.away}:${g.dishes.length}`).join(" ");

  check("se enseña hasta lo que le faltan dos cosas", forma([...con(0, 3), ...con(1, 1), ...con(2, 2), ...con(3, 9)]) === "0:3 1:1 2:2");
  check("y más allá solo si con eso no hay casi nada", forma([...con(2, 1), ...con(3, 9), ...con(4, 9)]) === "2:1 3:9");
  check("sin platos no hay grupos", forma([]) === "");

  const aviso = summarizeDishes([...con(0, 2), ...con(1, 5)]);
  check("el aviso habla de lo que ya se puede cocinar", aviso?.ready === true && aviso.count === 2, aviso);
  const casi = summarizeDishes([...con(1, 5), ...con(2, 5)]);
  check("si no hay nada, de lo que le falta una cosa", casi?.ready === false && casi.count === 5, casi);
  check("y si no, se calla", summarizeDishes(con(2, 5)) === null);
}

// ---------------------------------------------------------------------------
seccion("El botón promete lo mismo que enseña la pantalla");
// ---------------------------------------------------------------------------

/** El catálogo sembrado, que es lo que se marca al empezar. */
function catalogoSembrado(): CatalogEntry[] {
  const sql = readFileSync(
    path.join(REPO_ROOT, "supabase/migrations/20260721170000_seed_default_products.sql"),
    "utf8",
  );
  const fila = /\('([^']+)',\s*'([^']+)',\s*'[^']+',\s*'([^']+)',\s*'[^']+'\)/g;
  return [...sql.matchAll(fila)].map(([, name, normalizedName, unit], i) => ({
    id: `s${i}`,
    name,
    normalizedName,
    defaultUnit: unit as UnitType,
  }));
}

{
  const catalogo = catalogoSembrado();
  check("el catálogo sembrado se lee de su migración", catalogo.length > 50, catalogo.length);
  const index = buildCatalogIndex(catalogo);
  const pack = SEED_RECIPES.map((r) =>
    plato(r.name, r.ingredients.map((i) => ({ ...ing(i.name), ...i })), { seasons: r.seasons }),
  );
  const sinProducto = [
    ...new Set(
      pack.flatMap((p) =>
        p.ingredients
          .map((i) => normalizeName(i.name))
          .filter((n) => !isAssumedBasic(n) && !index.byNorm.has(n)),
      ),
    ),
  ];
  // Un plato con un ingrediente que no se puede marcar no saldría nunca.
  check("todo lo que lleva el pack se puede marcar", sinProducto.length === 0, sinProducto);

  const candidatos = [
    ...pack,
    // Lo que tiene un recetario de verdad y el pack no: opcionales, un producto
    // enlazado que se llama de otra forma, algo que no está en el catálogo y
    // platos de una sola cosa o de ninguna.
    plato("Mía", ["Patatas", ing("Huevos", true), "Azafrán"]),
    plato("Enlazada", [{ ...ing("Papas"), productId: index.byNorm.get("patatas")!.id }, "Huevos"]),
    plato("Arroz blanco", ["Arroz", "Sal"]),
    plato("Solo sal", ["Sal", "Aceite de oliva"]),
  ];
  const needs = dishNeeds(candidatos, index);

  // Aleatorio con semilla, para que un fallo se pueda repetir.
  let semilla = 20261224;
  const azar = () => {
    semilla = (semilla * 1103515245 + 12345) % 2147483648;
    return semilla / 2147483648;
  };
  const distintas: unknown[] = [];
  let conPlatos = 0;
  for (let vuelta = 0; vuelta < 400; vuelta += 1) {
    const cuanto = azar();
    const marcados = catalogo.filter(() => azar() < cuanto);
    const boton = countDishes(needs, new Set(marcados.map((c) => c.id)));
    const filas = marcados.map((c) => ({
      productId: c.id,
      productName: c.name,
      quantity: 1,
      unseenFor: null,
    }));
    const pantalla = rankDishes({
      avoided: NADA_QUE_EVITAR,
      candidates: candidatos,
      index,
      pantry: { ...pantryStock(filas), listProductIds: new Set(), listNames: new Set() },
      urgent: new Map(),
      moment: CENA_DE_INVIERNO,
    });
    const listos = pantalla.filter((d) => d.away === 0).length;
    const casi = pantalla.filter((d) => d.away === 1).length;
    if (listos > 0) conPlatos += 1;
    if (boton.ready !== listos || boton.almost !== casi) {
      distintas.push({ marcados: marcados.map((c) => c.name), boton, listos, casi });
    }
  }
  check("en 400 despensas al azar, los dos cuentan lo mismo", distintas.length === 0, distintas[0]);
  check("y no por salir siempre cero", conPlatos > 100 && conPlatos < 400, conPlatos);
}

// ---------------------------------------------------------------------------
seccion("El nombre más parecido del catálogo");
// ---------------------------------------------------------------------------

{
  // `trigramSearch` se salta lo que no puede parecerse, porque el inventario
  // pregunta en cada carga por todos los ingredientes de todas las recetas. Lo que
  // tiene que contestar lo define recorrer la lista entera. Va dos veces la misma
  // lista: a igual parecido gana el primero, y así hay empates.
  const nombres = catalogoSembrado().flatMap((c) => [
    c.normalizedName,
    `${c.normalizedName} extra`,
  ]);
  const lista = [...nombres, ...nombres];
  const buscar = trigramSearch(lista);
  // Y descartando algunos: el que gana puede ser de los que no se aceptan.
  const unoDeCadaTres = (sitio: number) => sitio % 3 === 0;
  const recorrer = (nombre: string, umbral: number, vale?: (sitio: number) => boolean) => {
    let mejor: { sitio: number; parecido: number } | null = null;
    for (const [sitio, otro] of lista.entries()) {
      if (vale && !vale(sitio)) continue;
      const parecido = trigramSimilarity(nombre, otro);
      if (parecido >= umbral && (mejor === null || parecido > mejor.parecido)) {
        mejor = { sitio, parecido };
      }
    }
    return mejor?.sitio ?? null;
  };

  const preguntas = [
    ...SEED_RECIPES.flatMap((r) => r.ingredients.map((i) => normalizeName(i.name))),
    ...nombres.map((n) => n.slice(0, -2)),
    ...nombres.map((n) => n.split(" ").toReversed().join(" ")),
    "azafran en hebras",
    "",
  ].flatMap((nombre) => [0.2, 0.4, 0.8].map((umbral) => ({ nombre, umbral })));
  const distintas = preguntas.filter(
    ({ nombre, umbral }) =>
      buscar(nombre, umbral) !== recorrer(nombre, umbral) ||
      buscar(nombre, umbral, unoDeCadaTres) !== recorrer(nombre, umbral, unoDeCadaTres),
  );
  const sinNadie = preguntas.filter((p) => buscar(p.nombre, p.umbral) === null).length;
  check("sale el mismo que recorriéndolo entero", distintas.length === 0, distintas.slice(0, 3));
  check("lo haya o no", sinNadie > 0 && sinNadie < preguntas.length / 2, sinNadie);
}

// ---------------------------------------------------------------------------
seccion("Lo que dice la ficha de lo que lleva");
// ---------------------------------------------------------------------------

{
  // Qué es cada alimento está en `check:evita`; aquí, que a la ficha le llegue.
  const ficha = (kind: "saved" | "menu" | "seed", ingredientes: string[], dietStyle: "omnivore" | "gluten_free") =>
    describeDish(
      { ...plato("Macarrones con tomate", ingredientes), ref: { kind, id: "m" } },
      {
        index: INDICE,
        pantry: { ...pantryStock([]), listProductIds: new Set(), listNames: new Set() },
        urgent: new Map(),
        avoided: readAvoided({ dietStyle, avoidText: null }),
      },
    );
  const suya = ficha("saved", ["Macarrones", "Queso rallado", "Tomate frito"], "gluten_free");
  check("una casa sin gluten ve que los macarrones lo llevan", suya.clash === "Lleva gluten: macarrones.", suya.clash);
  check("y cómo quitar el aviso, si la receta es suya", suya.clashTip !== null);
  check("si es de la app o del menú, no, que no se edita", ficha("seed", ["Macarrones"], "gluten_free").clashTip === null && ficha("menu", ["Macarrones"], "gluten_free").clashTip === null);
  check("los alérgenos salen en todas las casas", ficha("seed", ["Macarrones", "Queso rallado"], "omnivore").allergens.join() === "gluten,leche");
  check("y sin nada que evitar no hay aviso", ficha("saved", ["Macarrones"], "omnivore").clash === null);
}

// ---------------------------------------------------------------------------
seccion("Cómo se hacen los platos del pack");
// ---------------------------------------------------------------------------

{
  // Nadie ha cocinado estas recetas antes de publicarlas. Esto mira lo que se puede
  // mirar sin encender el fuego.
  const palabras = (texto: string) =>
    normalizeName(texto).split(/[^a-z0-9]+/).filter(Boolean);
  const sale = (palabra: string, en: string[]) => en.some((p) => sameWord(p, palabra));
  const enCada = (mal: (r: (typeof SEED_RECIPES)[number]) => unknown[]) =>
    SEED_RECIPES.flatMap((r) => mal(r).map((que) => `${r.name}: ${que}`));

  const sinPasos = SEED_RECIPES.filter((r) => r.steps.length === 0 || !(r.prepMinutes > 0));
  check("todos dicen cómo se hacen y en cuánto tiempo", sinPasos.length === 0, sinPasos.map((r) => r.name));

  // La copia de cada casa se edita en el formulario: lo que no pasara su validación
  // no se podría volver a guardar.
  const cambiados = SEED_RECIPES.filter((r) => {
    const { name, description, servings, prepMinutes, mealTypes, seasons, steps } = r;
    const receta = { name, description, servings, prepMinutes, mealTypes, seasons, steps };
    const guardada = recipeInputSchema.safeParse({ ...receta, ingredients: [] });
    return JSON.stringify(guardada.data) !== JSON.stringify({ ...receta, ingredients: [] });
  });
  check("y el formulario de recetas los guarda tal cual", cambiados.length === 0, cambiados.map((r) => r.name));

  const olvidados = enCada((r) => {
    const pasos = palabras(r.steps.join(" "));
    return r.ingredients.filter((i) => !sale(palabras(i.name)[0]!, pasos)).map((i) => i.name);
  });
  check("los pasos usan todos los ingredientes", olvidados.length === 0, olvidados);

  /*
    Lo que no está en los ingredientes no se avisa de que falta ni se apunta en la
    lista: se descubre con la sartén al fuego. «Caldo» y «lomo» no cuentan, que
    también son el líquido de un guiso y un corte. Al escribir una receta que nombre
    algo de fuera de esta lista, añádelo.
  */
  const alimentos = [
    ...new Set([
      ...SEED_RECIPES.flatMap((r) => r.ingredients.map((i) => palabras(i.name)[0]!)),
      ...palabras(`pollo, cerdo, ternera, pavo, chorizo, bacon, pimentón, pimienta, laurel,
        perejil, orégano, comino, tomillo, romero, albahaca, cilantro, azafrán, colorante,
        guindilla, cayena, vino, brandy, harina, maicena, levadura, azúcar, puerro, apio,
        champiñones, setas, judías, espinacas, berenjena, aceitunas, maíz, almendras,
        mostaza, kétchup, soja`),
    ]),
  ].filter((a) => a !== "caldo" && a !== "lomo");
  const colados = enCada((r) => {
    const lleva = r.ingredients.flatMap((i) => palabras(i.name));
    return palabras([r.description, ...r.steps].join(" ")).filter(
      (p) => sale(p, alimentos) && !sale(p, lleva),
    );
  });
  check("y no nombran ninguno que no esté en la lista", colados.length === 0, colados);

  // En cifras, que es como el modo cocinado sabe poner el temporizador.
  const sinTiempo = enCada((r) =>
    r.steps.filter(
      (p) =>
        (/\b(cuec|hornea)/.test(normalizeName(p)) && findStepTimers(p).length === 0) ||
        /\b(un|una|dos|tres|cuatro|cinco|seis|ocho|diez|quince|veinte|treinta|media) (minuto|hora)/.test(normalizeName(p)),
    ),
  );
  check("lo que se cuece o se hornea dice cuánto, y en cifras", sinTiempo.length === 0, sinTiempo);

  const cortos = enCada((r) => {
    const fuego = r.steps
      .filter((p) => !p.includes("nevera"))
      .flatMap(findStepTimers)
      .reduce((total, t) => total + t.seconds / 60, 0);
    return fuego > r.prepMinutes ? [`${r.prepMinutes} min, y los pasos suman ${fuego}`] : [];
  });
  check("los minutos dan para los tiempos que dicen los pasos", cortos.length === 0, cortos);

  const raros = enCada((r) =>
    r.steps.filter(
      (p) => !/^[A-ZÁÉÍÓÚÑ].*\.$/.test(p) || /\s{2}|^\S+(ar|er|ir)\b|º/.test(p),
    ),
  );
  check("en imperativo, sin numerar y con su punto final", raros.length === 0, raros);
}

console.log(
  fallos === 0
    ? "\nQué puedes cocinar: todo correcto.\n"
    : `\nQué puedes cocinar: ${fallos} fallo(s).\n`,
);
process.exit(fallos === 0 ? 0 : 1);
