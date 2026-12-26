/**
 * Comprobaciones de lo que no se come en casa. Lo ejecuta `npm run check:evita` (ver
 * `scripts/check-avoided.mjs`).
 *
 *   · `lib/food-kinds.ts`: qué es un alimento según su nombre. Es un diccionario, y se
 *     rompe como el de los dibujos (`check:adivina`): la palabra nueva compila y lo que
 *     estropea es la lectura de otro alimento. Los dos fallos cuestan distinto. Llamar
 *     carne al buey de mar es un aviso de más; no ver el huevo de la mayonesa es ponerle
 *     huevo a quien no puede comerlo.
 *   · `recipes/avoided.ts`: qué se ha escrito en «Evitar ingredientes», que es texto libre,
 *     qué platos lo llevan y qué se dice de ellos.
 *
 * Al añadir un alimento, añade aquí el nombre que lo pidió. Al añadir un plato a la app,
 * lo de abajo comprueba que el diccionario conoce todo lo que lleva y que sus marcas
 * (`vegetarian`, `vegan`, `glutenFree`) dicen lo mismo que sus ingredientes.
 *
 * No cubre lo que hace cada pantalla con ello: qué se pone en lugar de un plato que no
 * vale está en `check:menu`, y que las dos puertas de la IA lo usen, en `check:guardas`.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import type { DietStyle } from "@/features/menus/queries";
import {
  allergensIn,
  avoidsAnything,
  clashIn,
  clashTip,
  isAllKnown,
  readAvoided,
  unclearNote,
  whatClashes,
  type DishContents,
} from "@/features/recipes/avoided";
import { SEED_RECIPES } from "@/features/recipes/seed";
import { readFood } from "@/lib/food-kinds";
import { normalizeName } from "@/lib/normalize";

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

const igual = (a: readonly string[], b: readonly string[]) =>
  [...a].sort().join() === [...b].sort().join();

/** Lo que dice el diccionario de cada nombre, entero: ni una clase de más ni de menos. */
function alimentos(tabla: Record<string, string>) {
  for (const [clases, nombres] of Object.entries(tabla)) {
    const espera = clases.split(" ").filter((c) => c && c !== "nada");
    const mal = nombres
      .split(/,\s*/)
      .map((nombre) => ({ nombre, dice: [...readFood(nombre).kinds] }))
      .filter(({ dice }) => !igual(dice, espera));
    check(`${clases}: ${nombres}`, mal.length === 0, mal);
  }
}

// ---------------------------------------------------------------------------
seccion("Qué es cada alimento");
// ---------------------------------------------------------------------------

alimentos({
  "meat poultry chicken":
    "Pechugas de pollo, Pechuga fileteada, Alitas, Caldo de pollo, Hamburguesas de pollo",
  "meat poultry": "Pavo, Muslo de pavo",
  "meat pork": "Lomo de cerdo, Lomo, Costillas, Bacon, Panceta",
  "meat beef": "Filetes, Carne, Entrecot de ternera, Carne picada de ternera",
  "meat pork beef": "Carne picada, Hamburguesas, Albóndigas",
  "meat pork coldCuts": "Jamón serrano, Chorizo, Fuet, Salchichas",
  "meat lamb": "Cordero, Paletilla",
  "meat offal liver": "Hígado, Paté",
  "fish": "Merluza, Bacalao, Lomo de merluza, Lubina en filetes, Doradas",
  "fish oilyFish": "Salmón, Atún en lata, Boquerones, Pescado",
  "crustacean": "Gambas congeladas, Langostinos, Buey de mar",
  "mollusc": "Mejillones, Pulpo, Calamares, Chocos",
  "egg": "Huevos, Mayonesa, Alioli, Tortilla de patatas, Ensaladilla rusa",
  "milk lactose": "Leche, Yogures, Nata para cocinar, Mantequilla",
  "milk lactose cheese": "Queso curado, Mozzarella, Queso de cabra",
  "gluten pasta": "Macarrones, Espaguetis, Placas de lasaña",
  "gluten": "Pan de molde, Pan rallado, Harina de trigo, Cuscús, Copos de avena",
  "gluten alcohol": "Cerveza",
  "nuts": "Nueces, Almendras, Piñones",
  "nuts peanut": "Frutos secos",
  "peanut": "Cacahuetes",
  "soy gluten": "Salsa de soja",
  "soy legume": "Tofu, Edamame",
  "legume": "Lentejas, Garbanzos cocidos, Judías blancas, Guisantes",
  "legume sesame": "Hummus",
  "lupin legume": "Altramuces",
  "alcohol sulphites": "Vino blanco",
  "mustard": "Mostaza",
  "celery": "Apio",
  "honey": "Miel",
  "mushroom": "Champiñones, Setas",
  "spicy": "Guindilla, Pimentón picante",
  "citrus": "Limones, Naranjas",
  "berry": "Fresas",
  nada: "Tomates, Cebollas, Arroz, Patatas, Agua, Sal",
});

// ---------------------------------------------------------------------------
seccion("Lo que lleva y no se lee en su nombre");
// ---------------------------------------------------------------------------

alimentos({
  "meat pork coldCuts milk lactose gluten": "Croquetas de jamón",
  "meat poultry chicken gluten": "Nuggets",
  "fish crustacean egg gluten": "Palitos de cangrejo, Surimi",
  "crustacean mollusc": "Preparado para paella, Marisco",
  "milk lactose gluten": "Bechamel",
  "milk lactose cheese gluten": "Pizza cuatro quesos",
  "nuts milk lactose cheese": "Pesto",
  "nuts milk lactose soy": "Nocilla",
  "nuts gluten": "Ajoblanco",
  "nuts honey egg": "Turrón",
  "mollusc soy gluten": "Salsa de ostras",
  "gluten": "Salmorejo, Tortillas de trigo",
});

// ---------------------------------------------------------------------------
seccion("Lo que parece y no es");
// ---------------------------------------------------------------------------

alimentos({
  // El nombre de un animal, de un lácteo o de una harina, en otra cosa.
  nada:
    "Corazones de buey, Nuez moscada, Judías verdes, Vinagre de vino, Tortitas de maíz, Espaguetis de calabacín, Pasta de dientes, Paté de aceitunas, Tomate para carne, Especias para paella, Especias de pollo, Caldo de verduras",
  "gluten": "Pan de hamburguesa",
  "peanut": "Mantequilla de cacahuete",
  "nuts": "Leche de almendras",
  "legume": "Hamburguesa de lentejas, Harina de garbanzo",
  "milk lactose": "Leche de vaca",
  "milk lactose cheese": "Queso de vaca, Queso ibérico",
  // De quién es un corte o un embutido lo dice lo que va detrás.
  "meat poultry coldCuts": "Fiambre de pavo, Jamón cocido de pavo",
  "meat pork": "Chuletón de cerdo",
  "fish": "Ventresca de merluza",
  "fish oilyFish": "Paté de atún",
  "meat poultry offal liver": "Paté de pato",
  "meat poultry chicken offal liver": "Higaditos de pollo",
});

// ---------------------------------------------------------------------------
seccion("Lo que dice que no lleva");
// ---------------------------------------------------------------------------

alimentos({
  "pasta": "Macarrones sin gluten",
  // Sigue siendo leche: a quien es alérgico a la proteína no le vale.
  "milk": "Leche sin lactosa",
  "milk cheese": "Queso rallado sin lactosa",
  "gluten": "Cerveza sin alcohol",
  nada: "Chorizo vegano, Hamburguesa vegetal, Pan sin gluten",
});

// ---------------------------------------------------------------------------
seccion("Lo que se escribe en «Evitar ingredientes»");
// ---------------------------------------------------------------------------

const evita = (avoidText: string | null, dietStyle: DietStyle = "omnivore") =>
  readAvoided({ avoidText, dietStyle });
const solo = (nombre: string): DishContents => ({
  name: "Un plato",
  ingredients: [{ name: nombre }],
});

/** Qué se escribe, qué no se puede comer entonces, qué sí, y qué se queda sin comprobar. */
const ESCRITO: [texto: string, no: string, si?: string, dudas?: string][] = [
  ["marisco", "Gambas, Mejillones, Marisco", "Merluza"],
  ["Nada de mariscos ni frutos secos", "Gambas, Nueces, Cacahuetes", "Atún"],
  ["soy alérgica a las nueces", "Nueces, Frutos secos", "Almendras, Nuez moscada"],
  ["mi hija es alérgica a los cacahuetes", "Cacahuetes, Frutos secos", "Nueces"],
  ["Mi marido no come cerdo", "Jamón serrano, Lomo, Carne picada", "Pollo, Lomo de merluza"],
  ["carne", "Pollo, Chorizo, Hamburguesas", "Merluza, Gambas, Huevos"],
  ["carne de cerdo", "Bacon", "Pollo, Ternera"],
  ["carne roja", "Ternera, Cerdo", "Pollo"],
  ["pescado", "Merluza, Atún en lata, Surimi", "Gambas"],
  ["huevo", "Huevos, Mayonesa", "Leche"],
  ["cilantro, marisco, hígado", "Cilantro, Gambas, Paté", "Perejil, Pollo"],
  ["gluten", "Macarrones, Pan, Cerveza", "Macarrones sin gluten, Arroz"],
  ["soy celíaca", "Pan rallado", "Pan sin gluten"],
  ["Intolerancia a la lactosa y al gluten", "Leche, Pan", "Leche sin lactosa, Pan sin gluten"],
  // La alergia a la leche no se arregla quitándole la lactosa.
  ["proteína de la leche", "Leche, Leche sin lactosa, Queso", "Leche de almendras"],
  ["queso azul", "Queso azul", "Queso curado"],
  ["vino", "Vino blanco", "Vinagre de vino, Cerveza"],
  ["No nos gustan las setas ni la berenjena", "Champiñones, Berenjena", "Calabacín"],
  ["el ajo me sienta mal", "Ajos", "Ajetes, Cebolla"],
  ["nada que lleve cebolla", "Cebollas, Cebolla morada", "Cebollino"],
  ["Brócoli, coliflor; coles de bruselas", "Brócoli, Coliflor, Coles de Bruselas", "Col"],
  ["- gluten\n- marisco\n- kiwi", "Pan, Gambas, Kiwis", "Pera"],
  ["legumbres", "Lentejas, Guisantes, Tofu", "Judías verdes"],
  ["somos vegetarianos", "Pollo, Merluza, Gelatina", "Huevos, Queso"],
  ["halal", "Jamón, Vino", "Pollo"],
  ["aceite de palma", "Aceite de palma", "Aceite de oliva"],
  // Lo que sí se come de lo que no.
  ["no comemos carne, salvo pollo", "Ternera, Jamón", "Pollo"],
  ["carne, menos pollo y pavo", "Ternera, Pollo con jamón", "Pollo, Pavo"],
  ["pescado menos atún", "Merluza", "Atún en lata"],
  ["carne pero sí pollo", "Cerdo", "Pollo"],
  // Lo que no está en un nombre se dice, en vez de darlo por comprobado.
  ["poca sal", "", "Sal, Jamón serrano", "poca sal"],
  ["marisco, menos sal", "Gambas", "Sal", "menos sal"],
  ["nada frito", "", "Tomate frito, Patatas", "nada frito"],
  ["huevo crudo", "", "Huevos", "huevo crudo"],
  ["en la cena nada de carne", "", "Pollo", "en la cena nada de carne"],
  ["sal", "", "Sal", "sal"],
  ["dulces", "", "Azúcar, Miel", "dulces"],
  ["fruta", "", "Manzanas", "fruta"],
  ["verduras", "", "Caldo de verduras", "verduras"],
  ["marsico", "", "Gambas", "marsico"],
  ["gambas y poco picante", "Gambas", "Guindilla", "poco picante"],
  // No evitar nada.
  ["nada", "", "Pan, Gambas, Leche"],
  ["Ninguna alergia", "", "Pan, Gambas, Leche"],
  ["de momento nada", "", "Pan, Gambas, Leche"],
];
for (const [texto, no, si = "", dudas = ""] of ESCRITO) {
  const leido = evita(texto);
  const lista = (nombres: string) => nombres.split(/,\s*/).filter(Boolean);
  const vale = (nombre: string) => whatClashes(solo(nombre), leido) === null;
  const mal = {
    seCuela: lista(no).filter(vale),
    sobra: lista(si).filter((n) => !vale(n)),
    dudas: igual(leido.unclear, lista(dudas)) ? [] : [leido.unclear],
  };
  check(
    `«${texto.replaceAll("\n", " ")}»`,
    Object.values(mal).every((m) => m.length === 0),
    mal,
  );
}
check("en una casa que no evita nada vale todo", !avoidsAnything(evita(null)) && !avoidsAnything(evita("nada")));
check("y con una dieta ya no", avoidsAnything(evita(null, "vegan")));

// ---------------------------------------------------------------------------
seccion("Un plato entero");
// ---------------------------------------------------------------------------

const plato = (name: string, ...ingredients: (string | { name: string; optional: boolean })[]): DishContents => ({
  name,
  ingredients: ingredients.map((i) => (typeof i === "string" ? { name: i } : i)),
});
const marisco = evita("marisco");
const dice = (dish: DishContents, avoided = marisco) => clashIn(dish, avoided);

check("dice qué lleva, sin la mayúscula", dice(plato("Arroz", "Arroz", "Gambas congeladas", "Mejillones")) === "Lleva algo que evitas: gambas congeladas y mejillones.", dice(plato("Arroz", "Arroz", "Gambas congeladas", "Mejillones")));
check(
  "y no se calla ninguno, aunque sean muchos",
  dice(plato("Paella", "Gambas", "Mejillones", "Almejas", "Calamares", "Cigalas", "Sepia")) ===
    "Lleva algo que evitas: gambas, mejillones, almejas, calamares, cigalas y sepia.",
);
check("lo opcional no cuenta, que se deja fuera", dice(plato("Arroz", "Arroz", { name: "Gambas", optional: true })) === null);
check("si no hay ingredientes, vale lo que diga el nombre", dice(plato("Arroz con gambas")) === "Por el nombre, lleva algo que evitas.");
check("y si se han olvidado de apuntarlas, también", dice(plato("Arroz con gambas", "Arroz", "Caldo")) !== null);
check("pero unas croquetas pueden ser sin leche", dice(plato("Croquetas", "Harina", "Bebida de soja"), evita("leche")) === null);
check("y una hamburguesa, de lentejas", dice(plato("Hamburguesas", "Lentejas", "Pan rallado"), evita("carne")) === null);
check(
  "la dieta se dice por su nombre",
  dice(plato("Tortilla", "Huevos", "Patatas"), evita(null, "vegan")) === "No es vegano: lleva huevos." &&
    dice(plato("Pollo asado", "Pollo"), evita(null, "vegetarian")) === "No es vegetariano: lleva pollo." &&
    dice(plato("Macarrones", "Macarrones"), evita(null, "gluten_free")) === "Lleva gluten: macarrones.",
);
check(
  "y va delante de lo demás",
  dice(plato("Pasta con gambas", "Macarrones", "Gambas"), evita("marisco", "gluten_free")) === "Lleva gluten: macarrones.",
);
check("la dieta no tapa lo que se evita aparte", dice(plato("Tortilla", "Huevos"), evita("huevo", "vegetarian")) === "Lleva algo que evitas: huevos.");

{
  const consejo = (dish: DishContents, avoided = evita(null, "gluten_free")) => {
    const clash = whatClashes(dish, avoided);
    return clash && clashTip(clash);
  };
  const sinGluten = consejo(plato("Macarrones", "Macarrones", "Tomate frito"));
  check(
    "si en casa ya son sin gluten, se dice cómo ponerlo",
    sinGluten === "Si lo usas sin gluten, ponlo en el nombre del ingrediente, como «macarrones sin gluten», y dejaremos de avisarte.",
    sinGluten,
  );
  check("y poniéndolo se quita", clashIn(plato("Macarrones", "Macarrones sin gluten"), evita(null, "gluten_free")) === null);
  check("con la lactosa igual", Boolean(consejo(plato("Puré", "Leche"), evita("lactosa"))?.includes("«leche sin lactosa»")));
  check("lo que no se vende sin ello no lo lleva", consejo(plato("Arroz", "Gambas"), marisco) === null);
  check("ni lo que se quedaría con lo otro", consejo(plato("Gratinado", "Macarrones", "Leche"), evita("gluten, lactosa")) === null);
  check("ni un plato del que solo se sabe el nombre", consejo(plato("Macarrones con tomate")) === null);
}
check(
  "lo que no se puede comprobar se cuenta",
  unclearNote(evita("Poca sal, marisco y nada frito")) ===
    "Se lo pedimos a la IA, pero no podemos comprobarlo: «poca sal» y «nada frito».",
  unclearNote(evita("Poca sal, marisco y nada frito")),
);
check("y si se puede todo, no se dice nada", unclearNote(marisco) === null);

// ---------------------------------------------------------------------------
seccion("Los alérgenos de un plato");
// ---------------------------------------------------------------------------

{
  const de = (...nombres: string[]) => allergensIn(nombres.map((name) => ({ name })));
  const todos = de(
    "Pan", "Gambas", "Huevos", "Merluza", "Cacahuetes", "Tofu", "Leche",
    "Nueces", "Apio", "Mostaza", "Sésamo", "Vino", "Altramuces", "Mejillones",
  );
  check(
    "los catorce que hay que declarar, y en su orden",
    todos.join() ===
      "gluten,crustáceos,huevo,pescado,cacahuetes,soja,leche,frutos de cáscara,apio,mostaza,sésamo,sulfitos,altramuces,moluscos",
    todos,
  );
  check("la carne, las legumbres o el picante no lo son", de("Pollo", "Lentejas", "Guindilla", "Tomates").length === 0);
  check("la leche sin lactosa sigue siendo leche", de("Leche sin lactosa").join() === "leche");
  check("la pasta sin gluten no lo lleva", de("Macarrones sin gluten").length === 0);
}

// ---------------------------------------------------------------------------
seccion("Las recetas y el catálogo de la app");
// ---------------------------------------------------------------------------

{
  // Las marcas las puso quien escribió la receta; esto las lee de los ingredientes.
  const DIETAS = [
    ["vegetariana", "vegetarian", "vegetarian"],
    ["vegana", "vegan", "vegan"],
    ["sin gluten", "gluten_free", "glutenFree"],
  ] as const;
  for (const [nombre, dieta, marca] of DIETAS) {
    const distintas = SEED_RECIPES.filter(
      (r) => (whatClashes(r, evita(null, dieta)) === null) !== r[marca],
    );
    const con = SEED_RECIPES.filter((r) => r[marca]).length;
    check(`las ${con} que dicen ser aptas para una casa ${nombre} lo son, y las demás no`, distintas.length === 0, distintas.map((r) => r.name));
  }
  // Lo que no se conoce no se propone a quien evita algo: el plato no saldría nunca.
  const raras = SEED_RECIPES.filter((r) => !isAllKnown(r));
  check("se sabe qué es todo lo que llevan", raras.length === 0, raras.map((r) => r.name));
  check("y de un plato sin ingredientes, no", !isAllKnown(plato("Lentejas")) && !isAllKnown(plato("Sopa", "Fideos", "Garum")));

  const sql = readFileSync(
    path.join(REPO_ROOT, "supabase/migrations/20260721170000_seed_default_products.sql"),
    "utf8",
  );
  const catalogo = [...sql.matchAll(/^\s*\('([^']+)', '([^']+)'/gm)].map((m) => m[1]!);
  const desconocidos = catalogo.filter((name) => !isAllKnown(plato("", name)));
  check("ni hay nada en el catálogo que no se conozca", catalogo.length > 50 && desconocidos.length === 0, { catalogo: catalogo.length, desconocidos });

  // Las que se le enseñan a cada casa, con lo que entonces no puede llevar ninguna.
  const NO_PUEDE: [evita: string, ingrediente: RegExp][] = [
    ["marisco", /gambas/],
    ["frutos secos", /frutos secos/],
    ["cerdo", /cerdo|jamon|carne picada/],
    ["lactosa", /leche|nata|queso|mantequilla|yogur/],
    ["legumbres", /lentejas|garbanzos|guisantes/],
    ["cebolla", /cebolla/],
  ];
  for (const [texto, ingrediente] of NO_PUEDE) {
    const llevan = (r: (typeof SEED_RECIPES)[number]) =>
      r.ingredients.some((i) => ingrediente.test(normalizeName(i.name)));
    const mal = SEED_RECIPES.filter(
      (r) => (whatClashes(r, evita(texto)) !== null) !== llevan(r),
    );
    check(`«${texto}» quita las ${SEED_RECIPES.filter(llevan).length} que lo llevan y ninguna más`, SEED_RECIPES.some(llevan) && mal.length === 0, mal.map((r) => r.name));
  }
}

console.log(
  fallos === 0
    ? "\nLo que no se come en casa: todo correcto.\n"
    : `\nLo que no se come en casa: ${fallos} fallo(s).\n`,
);
process.exit(fallos === 0 ? 0 : 1);
