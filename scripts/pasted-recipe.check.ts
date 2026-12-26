/**
 * Pegar una receta en su formulario: qué se lee de cada línea y a qué campo va. Lo ejecuta
 * `npm run check:receta-pegada` (ver `scripts/check-pasted-recipe.mjs`).
 *
 * El nombre de un ingrediente es con lo que la app lo busca en la despensa. Con «2 cebollas
 * grandes picadas» en el nombre no reconoce las cebollas que tienes, y leerlo mal no da
 * error: la lista de la compra apunta lo que hay en casa, y al cocinar no se descuenta. Y
 * un ingrediente que desaparece al pegar no lo ve nadie hasta estar cocinando.
 *
 * Cada línea es una forma en la que se escriben las recetas de verdad. Las reglas tiran
 * unas de otras: si cambias una, aquí se ve a cuáles se lleva por delante.
 *
 * No cubre el formulario (el foco, el aviso, «Deshacer») ni cómo llega el texto pegado
 * (`use-pasted-lines.ts`).
 */
import { LOCAL_CATALOG } from "@/features/local-list/catalog";
import {
  MAX_RECIPE_INGREDIENTS,
  MAX_RECIPE_STEP_LENGTH,
  MAX_RECIPE_STEPS,
} from "@/features/recipes/limits";
import {
  pasteRecipe,
  type PasteTarget,
  type RecipeDraft,
} from "@/features/recipes/paste-recipe";
import {
  readIngredientLine,
  type PastedIngredient,
} from "@/features/recipes/read-ingredient-line";
import { readRecipeText, splitLongStep } from "@/features/recipes/read-recipe-text";
import { spoonsLabel } from "@/features/recipes/spoons";
import type { CatalogProduct } from "@/features/shopping-list/queries";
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

const producto = (name: string): CatalogProduct => ({
  ...LOCAL_CATALOG[0],
  id: `p-${name}`,
  name,
  normalizedName: normalizeName(name),
  defaultUnit: "ud",
  packSize: null,
});

/** El catálogo con el que nace un hogar, y algo suyo. */
const CATALOGO = [...LOCAL_CATALOG, producto("Champiñón laminado")];

/** «Harina · 250 g», «Dientes de ajo · 2» (sin unidad), «Sal»; con «?» si es opcional. */
const dicho = ({ name, quantity, unit, optional }: PastedIngredient) =>
  `${name}${quantity === null ? "" : ` · ${quantity}${unit ? ` ${unit}` : ""}`}${optional ? " ?" : ""}`;

const lineas = (casos: [linea: string, esperado: string][]) => {
  for (const [linea, esperado] of casos) {
    const sale = readIngredientLine(linea, CATALOGO).map(dicho).join(" | ");
    check(`«${linea}» → ${esperado || "nada"}`, sale === esperado, sale);
  }
};

// ---------------------------------------------------------------------------
seccion("La cantidad y la unidad");
// ---------------------------------------------------------------------------
lineas([
  ["250 g de harina", "Harina · 250 g"],
  ["250 gr. harina", "Harina · 250 g"],
  ["½ l de leche", "Leche · 0.5 l"],
  ["1 y 1/2 kg de patatas", "Patatas · 1.5 kg"],
  ["tres cuartos de kilo de patatas", "Patatas · 0.75 kg"],
  ["1.500 g de patatas", "Patatas · 1500 g"],
  ["1.000 cc de agua", "Agua · 1000 ml"],
  ["Unos 200 g de champiñones", "Champiñones · 200 g"],
  ["20 cl de nata", "Nata · 200 ml"],
  ["1 libra de ternera", "Ternera · 454 g"],
  ["una docena de huevos", "Huevos · 12 ud"],
  ["1/2 cebolla", "Cebollas · 0.5 ud"],
  ["Media cebolla morada", "Cebolla morada · 0.5 ud"],
  // De un intervalo, el menor. «1 - 200 g» no lo es: es el primero de una lista.
  ["2-3 zanahorias", "Zanahorias · 2 ud"],
  ["2 o 3 tomates maduros", "Tomates · 2 ud"],
  ["• 1 - 2 cebollas", "Cebollas · 1 ud"],
  ["1 - 200 g de arroz", "Arroz · 200 g"],
  ["1. 200 g de arroz", "Arroz · 200 g"],
  ["200 G DE QUINOA", "Quinoa · 200 g"],
  // La cantidad detrás.
  ["Quinoa: 200 g", "Quinoa · 200 g"],
  ["Levadura química: 1 sobre", "Sobre de levadura química · 1 ud"],
  ["Queso crema, 1 tarrina", "Tarrina de queso crema · 1 ud"],
  ["Cebolla: 1 grande", "Cebollas · 1 ud"],
  ["Ajos, 1 cabeza", "Cabeza de ajos · 1 ud"],
  // Si no se sabe qué es lo de detrás, en su fila: lo de delante no se puede perder.
  ["Levadura fresca: 1 pastilla", "Levadura fresca | Pastilla · 1 ud"],
]);

seccion("Las cucharas y las tazas, en mililitros");
lineas([
  ["2 cucharadas de aceite", "Aceite · 30 ml"],
  ["3 cucharadas soperas de aceite", "Aceite · 45 ml"],
  ["una cucharada y media de miel", "Miel · 22.5 ml"],
  ["1/2 cucharadita de comino", "Comino · 2.5 ml"],
  ["1 cdta. de pimentón dulce", "Pimentón dulce · 5 ml"],
  ["2 cucharadas de postre de miel", "Miel · 20 ml"],
  // «De café» es la cuchara si detrás viene otra cosa.
  ["una cucharadita de café de canela", "Canela · 5 ml"],
  ["1 cucharada de café de canela", "Canela · 5 ml"],
  ["1 cucharada de café pimentón", "Pimentón · 5 ml"],
  ["una cucharadita de café", "Café · 5 ml"],
  ["1 cucharada de café soluble", "Café soluble · 15 ml"],
  ["2 cs de tomate frito", "Tomate frito · 30 ml"],
  ["1 taza de arroz", "Arroz · 250 ml"],
  ["medio vaso de vino blanco", "Vino blanco · 100 ml"],
  ["1 vasito de vino blanco", "Vino blanco · 100 ml"],
  ["2 cucharadas de aceite y 1 de vinagre", "Aceite · 30 ml | Vinagre · 15 ml"],
  // Si además dice lo que pesa, eso.
  ["1 taza (120 g) de quinoa", "Quinoa · 120 g"],
]);
{
  const cucharas = [1.25, 5, 7.5, 15, 22.5, 45].map(spoonsLabel).join(" | ");
  check(
    "y al cocinar se vuelven a decir en cucharas",
    cucharas ===
      "¼ cucharadita | 1 cucharadita | ½ cucharada | 1 cucharada | 1½ cucharadas | 3 cucharadas",
    cucharas,
  );
  check("solo si salen justas", [20, 100, 250].every((ml) => !spoonsLabel(ml)));
}

seccion("Lo que se cuenta a trozos va sin unidad, para no descontar dos ajos por dos dientes");
lineas([
  ["2 dientes de ajo", "Dientes de ajo · 2"],
  ["2 dientes ajo", "Dientes de ajo · 2"],
  ["- Ajo, 2 dientes", "Dientes de ajo · 2"],
  ["Azafrán: unas hebras", "Hebras de azafrán"],
  ["4 lonchas de jamón cocido", "Lonchas de jamón cocido · 4"],
  ["1 hoja de laurel", "Hoja de laurel · 1"],
  ["3 de harina", "Harina · 3"],
]);

seccion("Sin cantidad, si nadie la mide");
lineas([
  ["Una pizca de sal", "Sal"],
  ["Sal: 1 pizca", "Sal"],
  ["Sal al gusto", "Sal"],
  ["Sal al gusto y pimienta", "Sal | Pimienta"],
  ["Sal c/s", "Sal"],
  ["Un chorrito de aceite", "Aceite"],
  ["Un buen puñado de perejil", "Perejil"],
  // Sin su «de».
  ["1 chorro vino blanco", "Vino blanco"],
  ["una pizca orégano", "Orégano"],
  ["Abundante perejil picado", "Perejil"],
  ["", ""],
  ["—", ""],
]);

// ---------------------------------------------------------------------------
seccion("Lo que se cuenta del ingrediente no es su nombre");
// ---------------------------------------------------------------------------
lineas([
  ["2 cebollas grandes picadas", "Cebollas · 2 ud"],
  ["1/2 cebolla, picada muy fina", "Cebollas · 0.5 ud"],
  ["3 patatas medianas, peladas y cortadas en rodajas finas", "Patatas · 3 ud"],
  ["1 pimiento rojo cortado en tiras", "Pimiento rojo · 1 ud"],
  ["2 pechugas de pollo sin piel", "Pechugas de pollo · 2 ud"],
  ["3 huevos L", "Huevos · 3 ud"],
  ["Mantequilla a temperatura ambiente", "Mantequilla"],
  ["Mantequilla o margarina", "Mantequilla"],
  ["Aceite para freír", "Aceite"],
  ["Huevo para pintar", "Huevos"],
  ["100 g de queso (a poder ser curado)", "Queso · 100 g"],
  // De la fruta, lo que se compra.
  ["El zumo de medio limón", "Limones · 0.5 ud"],
  ["Ralladura de 1 limón", "Limones · 1 ud"],
  ["1 limón, el zumo", "Limones · 1 ud"],
  // Lo que pesan, dicho aparte, no cambia cuántos son.
  ["2 muslos de pollo, unos 450 g", "Muslos de pollo · 2 ud"],
  ["1 lata de tomate de 400 g", "Lata de tomate · 1 ud"],
  // Lo que se comenta detrás de dos puntos, de una coma o entre rayas.
  ["180 ml de nata: la distinguirás por su color", "Nata · 180 ml"],
  ["200 g de fresas —pesadas ya limpias—", "Fresas · 200 g"],
  ["1 pimiento verde, que esté bien terso", "Pimiento verde · 1 ud"],
  // De dos que valen, la primera, pero la cantidad es de las dos.
  ["Aceite de oliva o de girasol 125 ml", "Aceite de oliva · 125 ml"],
]);

seccion("Y lo que sí lo es se queda");
lineas([
  ["100 g de queso rallado", "Queso rallado · 100 g"],
  ["300 g de ternera picada", "Ternera picada · 300 g"],
  ["400 g de tomate triturado", "Tomate triturado · 400 g"],
  ["200 ml de nata para montar", "Nata para montar · 200 ml"],
  ["Pan rallado", "Pan rallado"],
  ["Café molido", "Café molido"],
  ["Queso fresco", "Queso fresco"],
  ["Garbanzos cocidos", "Garbanzos cocidos"],
  ["2 latas de atún", "Latas de atún · 2 ud"],
]);

seccion("Varios en una línea");
lineas([
  ["Sal de mar y pimienta", "Sal de mar | Pimienta"],
  ["Sal, pimienta y nuez moscada", "Sal | Pimienta | Nuez moscada"],
  ["4 huevos, 3 patatas y 1 cebolla", "Huevos · 4 ud | Patatas · 3 ud | Cebollas · 1 ud"],
  ["Para la masa: 200 g de harina, 100 g de mantequilla", "Harina · 200 g | Mantequilla · 100 g"],
  ["Relleno: 3 huevos y nata", "Huevos · 3 ud | Nata"],
  ["1 kg de verdura: puerro, nabo y apio", "Puerro | Nabo | Apio"],
  // Lo que va delante de la lista no es ninguno.
  ["Para hacerlo necesitas 200 g de garbanzos y 1 cebolla", "Garbanzos · 200 g | Cebollas · 1 ud"],
  // Ese punto no acaba nada.
  ["1 lubina de aprox. 400 g, 2 patatas y 1 cebolla", "Lubina · 1 ud | Patatas · 2 ud | Cebollas · 1 ud"],
]);

seccion("Opcional");
lineas([
  ["Perejil fresco picado (opcional)", "Perejil fresco ?"],
  ["Opcional: 1 guindilla", "Guindilla · 1 ud ?"],
  ["Opcionales: piparras, anchoas", "Piparras ? | Anchoas ?"],
  // Lo dice de uno, no de todos.
  ["Sal, 100 ml de vino tinto (opcional), laurel", "Sal | Vino tinto · 100 ml ? | Laurel"],
  ["1 cebolla; 1 guindilla (opcional)", "Cebollas · 1 ud | Guindilla · 1 ud ?"],
  // Lo es ese poco más, no el azúcar.
  ["100 g de azúcar (y más para cubrir, opcionalmente)", "Azúcar · 100 g"],
]);

// ---------------------------------------------------------------------------
seccion("Se reconoce lo que ya tiene el hogar");
// ---------------------------------------------------------------------------
{
  const enlaza = (linea: string) => {
    const [ingrediente] = readIngredientLine(linea, CATALOGO);
    return CATALOGO.find((p) => p.id === ingrediente.productId)?.name ?? "nada";
  };
  const casos: [linea: string, producto: string][] = [
    ["2 cebollas grandes picadas", "Cebollas"],
    ["2 dientes de ajo", "Ajos"],
    ["2 yemas de huevo", "Huevos"],
    ["4 lonchas de jamón cocido", "Jamón cocido"],
    ["200 g de champiñón laminado", "Champiñón laminado"],
    ["1 brócoli marciano", "nada"],
    // Un bote de tomate no son tomates.
    ["1 bote de tomate", "nada"],
  ];
  for (const [linea, esperado] of casos) {
    check(`«${linea}» es ${esperado}`, enlaza(linea) === esperado, enlaza(linea));
  }
}
// El pollo se lleva por gramos y los huevos se cuentan: cada uno, con lo suyo.
lineas([
  ["4 pechugas de pollo (1.200 g)", "Pechugas de pollo · 1200 g"],
  ["3 huevos (180 g)", "Huevos · 3 ud"],
]);

seccion("Lo que se quita o se convierte se enseña");
{
  const ponia = (linea: string) =>
    readIngredientLine(linea, CATALOGO)
      .map(({ source }) => source ?? "–")
      .join(" | ");
  const casos: [linea: string, esperado: string][] = [
    ["2 cebollas grandes picadas", "2 cebollas grandes picadas"],
    ["2-3 zanahorias", "2-3 zanahorias"],
    ["1 taza de arroz", "1 taza de arroz"],
    ["El zumo de medio limón", "El zumo de medio limón"],
    ["- 1 taza (200 g) de arroz", "1 taza (200 g) de arroz"],
    ["2 cebollas y 3 zanahorias grandes", "– | 3 zanahorias grandes"],
    // Aquí no se ha perdido nada.
    ["250 g de harina", "–"],
    ["1.500 g de patatas", "–"],
    ["1/2 cebolla", "–"],
    ["- 2 cebollas", "–"],
    ["Sal al gusto", "–"],
    ["Perejil (opcional)", "–"],
  ];
  for (const [linea, esperado] of casos) {
    check(`«${linea}» → ${esperado}`, ponia(linea) === esperado, ponia(linea));
  }
}

// ---------------------------------------------------------------------------
seccion("Una receta entera");
// ---------------------------------------------------------------------------
{
  /** «Título (raciones)», los ingredientes y los pasos. */
  const lee = (texto: string) => {
    const { title, servings, ingredients, steps } = readRecipeText(texto, CATALOGO);
    return [
      `${title ?? "–"} (${servings ?? "?"})`,
      ingredients.map(dicho).join(" | "),
      steps.join(" | "),
    ];
  };
  const recetas: [que: string, texto: string, ...esperado: [string, string, string]][] = [
    [
      "con sus rótulos",
      `Lentejas con verduras

Ingredientes (4 personas)
- 300 g de lentejas
- 2 zanahorias grandes
- 1 diente de ajo
- Sal

Preparación
1. Pica la verdura y sofríela 10 minutos.
2. Añade las lentejas y cubre de agua.`,
      "Lentejas con verduras (4)",
      "Lentejas · 300 g | Zanahorias · 2 ud | Diente de ajo · 1 | Sal",
      "Pica la verdura y sofríela 10 minutos. | Añade las lentejas y cubre de agua.",
    ],
    [
      "en mayúsculas",
      `LENTEJAS DE MI MADRE
INGREDIENTES (6 PERSONAS)
- 500 G DE LENTEJAS
- 2 ZANAHORIAS
ELABORACIÓN
1.- Poner las lentejas en remojo.
2.- Cocer todo 40 minutos.`,
      "Lentejas de mi madre (6)",
      "Lentejas · 500 g | Zanahorias · 2 ud",
      "Poner las lentejas en remojo. | Cocer todo 40 minutos.",
    ],
    [
      "de un tirón, en un mensaje",
      "Tortilla de patatas. Ingredientes para 4: 4 huevos, 3 patatas, 1 cebolla, aceite y sal. Preparación: pelar las patatas y cortarlas en rodajas. Freírlas con la cebolla. Batir los huevos, mezclar y cuajar.",
      "Tortilla de patatas (4)",
      "Huevos · 4 ud | Patatas · 3 ud | Cebollas · 1 ud | Aceite | Sal",
      "Pelar las patatas y cortarlas en rodajas. | Freírlas con la cebolla. | Batir los huevos, mezclar y cuajar.",
    ],
    [
      "sin rótulos, con el título aparte",
      `Tortilla de patatas

4 huevos
3 patatas medianas
Aceite y sal

Pelar y cortar las patatas. Freírlas.
Batir los huevos, mezclar y cuajar.`,
      "Tortilla de patatas (?)",
      "Huevos · 4 ud | Patatas · 3 ud | Aceite | Sal",
      "Pelar y cortar las patatas. Freírlas. | Batir los huevos, mezclar y cuajar.",
    ],
    [
      "los pasos detrás de la lista, en la misma línea",
      "Bizcocho de yogur:\n1 yogur de limón, 3 huevos, 2 medidas de azúcar, 1 sobre de levadura. Se mezcla todo y al horno 35 min a 180",
      "Bizcocho de yogur (?)",
      "Yogur de limón · 1 ud | Huevos · 3 ud | Medidas de azúcar · 2 | Sobre de levadura · 1 ud",
      "Se mezcla todo y al horno 35 min a 180",
    ],
    [
      "con la ficha de una web",
      `Croquetas
Tiempo: 1 hora
Dificultad: media
Raciones: 4
Ingredientes: 1 l de leche, 100 g de mantequilla, 100 g de harina, nuez moscada y sal
Pasos:
Paso 1: Funde la mantequilla
Paso 2: Añade la harina y dora`,
      "Croquetas (4)",
      "Leche · 1 l | Mantequilla · 100 g | Harina · 100 g | Nuez moscada | Sal",
      "Funde la mantequilla | Añade la harina y dora",
    ],
    [
      // «Preparación: 10 min» es un dato, no dónde empiezan los pasos.
      "con minutos que parecen un rótulo",
      `Gazpacho

Ingredientes
1 kg de tomates maduros
1/2 pepino
El zumo de 1 limón
La ralladura de 1 limón

Preparación: 10 min

Trocea los tomates
Tritura todo y cuela`,
      "Gazpacho (?)",
      "Tomates · 1 kg | Pepinos · 0.5 ud | Limones · 1 ud",
      "Trocea los tomates | Tritura todo y cuela",
    ],
    [
      // La harina de cada parte se queda como está, que los pasos hablan de las dos. La
      // sal, que no dice cuánta, no hace falta dos veces.
      "por partes",
      `Para la masa:
250 g de harina
3 huevos
sal
Para la crema:
50 g de harina
sal`,
      "– (?)",
      "Harina · 250 g | Huevos · 3 ud | Sal | Harina · 50 g",
      "",
    ],
    [
      "con la cantidad en la línea de debajo",
      "Harina\n250 g\nHuevos\n3\nLeche\n1/2 litro\nSal\nal gusto",
      "– (?)",
      "Harina · 250 g | Huevos · 3 ud | Leche · 0.5 l | Sal",
      "",
    ],
    [
      "con la cantidad en la línea de encima",
      "250 g\nHarina\n3\nHuevos\n1/2 litro\nLeche\nSal\n1 pizca\nNuez moscada",
      "– (?)",
      "Harina · 250 g | Huevos · 3 ud | Leche · 0.5 l | Sal | Nuez moscada",
      "",
    ],
    [
      "con sus notas y sus fotos",
      `Ingredientes:
2 huevos
Elaboración:
Bate los huevos.
Foto: la cocina de casa
Para la salsa:
Reduce el vino.
Trucos:
Usa huevos frescos.
Valores nutricionales
Calorías 200 kcal`,
      "– (?)",
      "Huevos · 2 ud",
      "Bate los huevos. | Para la salsa: Reduce el vino. | Trucos: Usa huevos frescos.",
    ],
    [
      "un paso que empieza por «Los ingredientes» no es un rótulo",
      `Galletas de avena

Ingredientes
200 g de avena
2 plátanos

Preparación: 15 minutos
Los ingredientes secos se mezclan en un bol.
Dar forma a las galletas y al horno.`,
      "Galletas de avena (?)",
      "Avena · 200 g | Plátanos · 2 ud",
      "Los ingredientes secos se mezclan en un bol. | Dar forma a las galletas y al horno.",
    ],
    [
      "de un tirón, con puntos y sin el espacio de detrás",
      `Bizcocho de yogur
Ingredientes
3 huevos. 1 yogur. 250 g de harina. Sal al gusto.
Paso a paso: cómo hacer bizcocho de yogur
Mezcla todo hasta que quede fino.Vierte la masa en un molde.
Hornea 35 minutos.`,
      "Bizcocho de yogur (?)",
      "Huevos · 3 ud | Yogures · 1 ud | Harina · 250 g | Sal",
      "Mezcla todo hasta que quede fino. Vierte la masa en un molde. | Hornea 35 minutos.",
    ],
    [
      "los minutos y los gramos no son raciones",
      `Crema de calabaza
Personas 10 min
Por ración: 47 g de hidratos
Ingredientes
500 g de calabaza
1 puerro
Preparación
Cuece la calabaza y el puerro.
Tritura.`,
      "Crema de calabaza (?)",
      "Calabaza · 500 g | Puerro · 1 ud",
      "Cuece la calabaza y el puerro. | Tritura.",
    ],
  ];
  for (const [que, texto, ...esperado] of recetas) {
    const sale = lee(texto);
    check(que, sale.join("\n") === esperado.join("\n"), sale);
  }
}
{
  // El navegador lo cortaba por el carácter 500, y pegado con la receta no se podía guardar.
  const frase = "Remueve sin parar y añade el caldo poco a poco. ";
  const largo = frase.repeat(25).trim();
  const partes = splitLongStep(largo);
  check(
    "un paso que no cabe se parte entre frases, sin perder ninguna",
    partes.length > 1 &&
      partes.every((p) => p.length <= MAX_RECIPE_STEP_LENGTH && p.endsWith(".")) &&
      partes.join(" ") === largo,
    partes.map((p) => p.length),
  );
  const { steps } = readRecipeText(
    `Ingredientes:\n1 l de caldo\nPasos:\nPocha la cebolla.\n${largo}\nSirve.`,
    CATALOGO,
  );
  check(
    "y también dentro de una receta",
    steps.join(" ") === `Pocha la cebolla. ${largo} Sirve.` &&
      steps.every((paso) => paso.length <= MAX_RECIPE_STEP_LENGTH),
    steps.map((paso) => paso.length),
  );
}

// ---------------------------------------------------------------------------
seccion("Dónde cae lo pegado");
// ---------------------------------------------------------------------------
const VACIO: RecipeDraft = {
  name: "",
  description: "",
  servings: "2",
  minutes: "",
  asksServings: false,
  rows: [{ key: 0, name: "", quantity: "", unit: "none", optional: false, productId: null }],
  steps: [{ key: 0, text: "" }],
};
const fila = (key: number, name: string, quantity = "") => ({
  ...VACIO.rows[0],
  key,
  name,
  quantity,
});
/** Una con lo suyo, y una fila en blanco en medio. */
const EMPEZADA: RecipeDraft = {
  ...VACIO,
  name: "Mis lentejas",
  servings: "3",
  asksServings: false,
  rows: [fila(0, "Pollo", "500"), fila(1, ""), fila(2, "Sal")],
  steps: [
    { key: 0, text: "Guisa." },
    { key: 1, text: "Sirve." },
  ],
};

function pega(
  borrador: RecipeDraft,
  destino: Omit<PasteTarget, "rest"> & { rest?: string },
  texto: string,
) {
  let clave = 100;
  const sale = pasteRecipe(borrador, { rest: "", ...destino }, texto, CATALOGO, () => clave++);
  if (!sale) return "como siempre";
  return [
    `${sale.name || "–"} (${sale.servings}${sale.asksServings ? "?" : ""})`,
    sale.rows
      .map(({ name, quantity, unit }) =>
        [name || "–", [quantity, unit === "none" ? "" : unit].filter(Boolean).join(" ")]
          .filter(Boolean)
          .join(" · "),
      )
      .join(" | "),
    sale.steps.map(({ text }) => text || "–").join(" | "),
    sale.message
      ? [sale.message.title, ...sale.message.notes].join(" · ")
      : "sin aviso",
  ].join("\n");
}

const LISTA = "2 cebollas\n3 zanahorias";
const RECETA = "Tortilla\nIngredientes (4 personas):\n4 huevos\nSal\nPasos:\nBate.\nCuaja.";
const nombre = { field: "name" as const };
const ingrediente = (key = 0, rest = "") => ({ field: "ingredient" as const, key, rest });
const paso = (key = 0, rest = "") => ({ field: "step" as const, key, rest });

{
  const casos: [
    que: string,
    borrador: RecipeDraft,
    destino: Omit<PasteTarget, "rest"> & { rest?: string },
    texto: string,
    ...esperado: string[],
  ][] = [
    [
      "una lista en un ingrediente: uno por línea, y pregunta para cuántos es",
      VACIO,
      ingrediente(),
      LISTA,
      "– (2?)",
      "Cebollas · 2 ud | Zanahorias · 3 ud",
      "–",
      "2 ingredientes pegados · No dice para cuántas raciones es.",
    ],
    ...[nombre, ingrediente(), paso()].map(
      (destino): (typeof casos)[number] => [
        `la receta entera en ${destino.field}: cada cosa a su sitio`,
        VACIO,
        destino,
        RECETA,
        "Tortilla (4)",
        "Huevos · 4 ud | Sal",
        "Bate. | Cuaja.",
        "2 ingredientes y 2 pasos pegados",
      ],
    ),
    [
      "en una fila escrita, detrás de ella; y las raciones son las que había",
      EMPEZADA,
      ingrediente(0, "Pollo"),
      LISTA,
      "Mis lentejas (3)",
      "Pollo · 500 | Cebollas · 2 ud | Zanahorias · 3 ud | – | Sal",
      "Guisa. | Sirve.",
      "2 ingredientes pegados",
    ],
    [
      "en una fila en blanco, desde ella",
      EMPEZADA,
      ingrediente(1),
      LISTA,
      "Mis lentejas (3)",
      "Pollo · 500 | Cebollas · 2 ud | Zanahorias · 3 ud | Sal",
      "Guisa. | Sirve.",
      "2 ingredientes pegados",
    ],
    [
      "con el nombre de la fila seleccionado, en su lugar",
      EMPEZADA,
      ingrediente(0, ""),
      LISTA,
      "Mis lentejas (3)",
      "Cebollas · 2 ud | Zanahorias · 3 ud | – | Sal",
      "Guisa. | Sirve.",
      "2 ingredientes pegados",
    ],
    [
      "una receta en un paso no toca los ingredientes ya puestos, y lo dice",
      EMPEZADA,
      paso(0, "Guisa."),
      RECETA,
      "Mis lentejas (3)",
      "Pollo · 500 | – | Sal",
      "Guisa. | Bate. | Cuaja. | Sirve.",
      "2 pasos pegados · Tus ingredientes se quedan como estaban.",
    ],
    [
      "ni en un ingrediente los pasos",
      EMPEZADA,
      ingrediente(1),
      RECETA,
      "Mis lentejas (3)",
      "Pollo · 500 | Huevos · 4 ud | Sal | Sal",
      "Guisa. | Sirve.",
      "2 ingredientes pegados · Tus pasos se quedan como estaban.",
    ],
    [
      "un ingrediente con su cantidad rellena la fila, sin aviso",
      VACIO,
      ingrediente(),
      "250 g de harina",
      "– (2)",
      "Harina · 250 g",
      "–",
      "sin aviso",
    ],
    [
      "el nombre y la lista debajo, en el nombre",
      VACIO,
      nombre,
      "Tortitas\n200 g de harina\n2 huevos",
      "Tortitas (2?)",
      "Harina · 200 g | Huevos · 2 ud",
      "–",
      "2 ingredientes pegados · No dice para cuántas raciones es.",
    ],
    [
      "y si ya tenía nombre, no se pierde la primera línea",
      { ...VACIO, name: "Desayuno" },
      { ...nombre, rest: "Desayuno" },
      "Tortitas\n200 g de harina\n2 huevos",
      "Desayuno (2?)",
      "Tortitas | Harina · 200 g | Huevos · 2 ud",
      "–",
      "3 ingredientes pegados · No dice para cuántas raciones es.",
    ],
    [
      // Tomando «Harina» por el nombre, cada cantidad pasaba al ingrediente siguiente.
      "la cantidad debajo de cada uno, en el nombre: no hay nombre",
      VACIO,
      nombre,
      "Harina\n250 g\nHuevos\n3",
      "– (2?)",
      "Harina · 250 g | Huevos · 3 ud",
      "–",
      "2 ingredientes pegados · No dice para cuántas raciones es.",
    ],
    // Lo que se pega como en cualquier campo.
    ["un ingrediente sin cantidad: se busca", VACIO, ingrediente(), "Tomates", "como siempre"],
    [
      "un ingrediente detrás de algo escrito",
      EMPEZADA,
      ingrediente(0, "Pollo"),
      "250 g de harina",
      "como siempre",
    ],
    [
      "unos pasos sueltos, que van uno por línea",
      VACIO,
      paso(),
      "Bate 2 huevos.\nCuaja.",
      "como siempre",
    ],
    [
      "un nombre con comas",
      VACIO,
      nombre,
      "Arroz con pollo, verduras y huevo",
      "como siempre",
    ],
    [
      "un nombre en dos líneas",
      VACIO,
      nombre,
      "Arroz con pollo\nde mi abuela",
      "como siempre",
    ],
    [
      "una receta en el nombre, con todo ya escrito",
      EMPEZADA,
      { ...nombre, rest: "Mis lentejas" },
      RECETA,
      "como siempre",
    ],
  ];
  for (const [que, borrador, destino, texto, ...esperado] of casos) {
    const sale = pega(borrador, destino, texto);
    check(que, sale === esperado.join("\n"), sale);
  }
}
{
  const unos = (cuantos: number, cosa: string) =>
    Array.from({ length: cuantos }, (_, i) => `${i + 1} g de ${cosa} ${"x".repeat((i % 60) + 1)}`).join("\n");
  const lleno = pega(EMPEZADA, ingrediente(1), unos(60, "cosa")).split("\n");
  check(
    `no pasan de ${MAX_RECIPE_INGREDIENTS} ingredientes, contando los que había, y lo dice`,
    lleno[1].split(" | ").length === MAX_RECIPE_INGREDIENTS &&
      lleno[3] === "48 ingredientes pegados · No caben más de 50 ingredientes.",
    [lleno[1].split(" | ").length, lleno[3]],
  );
  const pasos = Array.from({ length: 40 }, (_, i) => `Haz la cosa ${i + 1}.`).join("\n");
  const muchos = pega(VACIO, paso(), `Ingredientes:\n2 huevos\nPasos:\n${pasos}`).split("\n");
  check(
    `ni de ${MAX_RECIPE_STEPS} pasos`,
    muchos[2].split(" | ").length === MAX_RECIPE_STEPS &&
      muchos[3].includes("No caben más de 30 pasos."),
    [muchos[2].split(" | ").length, muchos[3]],
  );
}
{
  // Sin esto el foco se cae al pegar, y React repinta un campo encima de otro.
  let clave = 100;
  const sale = pasteRecipe(EMPEZADA, ingrediente(1), LISTA, CATALOGO, () => clave++);
  const claves = sale?.rows.map(({ key }) => key) ?? [];
  check(
    "cada fila con su clave, y la de donde se pega sigue siendo la suya",
    claves.length === new Set(claves).size && claves[1] === 1,
    claves,
  );
}

if (fallos > 0) {
  console.error(`\n${fallos} comprobaciones han fallado.`);
  process.exit(1);
}
console.log("\nTodo correcto.");
