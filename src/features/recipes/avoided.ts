/**
 * Lo que no se come en una casa, y si un plato lo lleva (puro, sin I/O). Sale de la dieta
 * y de lo escrito en «Evitar ingredientes», que es texto libre: «nada de marisco», «mi
 * hija es alérgica a las nueces», «carne, menos pollo». Con esto se revisan los platos que
 * propone la IA (`menus/unfit-dishes.ts`), se eligen los que propone la app y se avisa en
 * la ficha de cada uno. Lo fija `npm run check:evita`.
 *
 * Solo mira nombres (`lib/food-kinds.ts`), así que no es un control de alergias, y las
 * pantallas lo dicen. Lo que no se puede ver en un nombre, como «poca sal» o «nada frito»,
 * se queda en `unclear`: se le pide a la IA, y la app lo dice en vez de callárselo.
 */
import { isAssumedBasic } from "@/features/menus/ingredient-match";
import type { DietStyle } from "@/features/menus/queries";
import {
  NOT_VEGAN,
  NOT_VEGETARIAN,
  readFood,
  type FoodKind,
  type FoodReading,
} from "@/lib/food-kinds";
import { nameList } from "@/lib/name-list";
import { normalizeName } from "@/lib/normalize";
import { guessProductIcon } from "@/lib/product-icons/guess";
import { productWords, sameWord } from "@/lib/product-words";
import { uncapitalize } from "./read-ingredient-line";

/** Una cosa que se evita: una familia («marisco») o algo con nombre propio («cilantro»). */
type Item = {
  kinds: readonly FoodKind[];
  /** Las palabras que lo nombran, o `null` si es la familia entera. */
  words: readonly string[] | null;
  /** Lo que sí se come de ella: «carne, menos pollo». */
  except: Item[];
};

export type Avoided = {
  /** La dieta de la casa, si es alguna. */
  diet: { style: Exclude<DietStyle, "omnivore">; kinds: readonly FoodKind[] } | null;
  items: readonly Item[];
  /** Lo escrito que no se puede comprobar, tal como se escribió. */
  unclear: readonly string[];
};

/** Lo que hace falta de un plato para saber si se puede comer. */
export type DishContents = {
  name: string;
  ingredients: readonly { name: string; optional?: boolean }[];
};

const DIETS: Record<Exclude<DietStyle, "omnivore">, readonly FoodKind[]> = {
  vegetarian: NOT_VEGETARIAN,
  vegan: NOT_VEGAN,
  gluten_free: ["gluten"],
};

/**
 * Lo que se dice por familias. Tiene que ser todo lo que se dice: «carne de cerdo» no es
 * toda la carne, ni «queso azul» todo el queso.
 */
const FAMILIES = (
  [
    ["carnes?|(productos? )?carnicos?", ["meat"]],
    ["carnes? rojas?", ["beef", "pork", "lamb"]],
    ["aves?( de corral)?|carnes? (blancas?|de aves?)", ["poultry", "chicken"]],
    ["(carnes? de )?pollos?", ["chicken"]],
    ["(carnes? de |productos? del? )?(cerdos?|puercos?|porcinos?)", ["pork"]],
    ["(carnes? de )?(terneras?|vacunos?|vacas?|res|reses|buey|bueyes)", ["beef"]],
    ["(carnes? de )?corderos?", ["lamb"]],
    ["embutidos?|fiambres?|charcuteria|carnes? procesadas?", ["coldCuts"]],
    ["casquerias?|visceras?|despojos", ["offal"]],
    ["higados?|higaditos", ["liver"]],
    ["pescados?", ["fish"]],
    ["pescados? azul(es)?", ["oilyFish"]],
    ["mariscos?|frutos? del? mar", ["crustacean", "mollusc"]],
    ["crustaceos?", ["crustacean"]],
    ["moluscos?|cefalopodos?|bivalvos?", ["mollusc"]],
    ["huevos?|ovoproductos?|proteinas? del? huevo", ["egg"]],
    [
      "(productos? )?lacteos?|leches?( de vaca)?|derivados? (lacteos?|de la leche)|proteinas? de( la)? leche( de vaca)?|a?plv|caseina",
      ["milk"],
    ],
    ["lactosa", ["lactose"]],
    ["quesos?", ["cheese"]],
    ["gluten( free)?|trigo|harinas?|celiac[oa]s?|celiaquia", ["gluten"]],
    ["pastas?", ["pasta"]],
    ["sojas?", ["soy"]],
    ["cacahuetes?|cacahuates?|mani", ["peanut"]],
    ["frutos? secos?|frutos? de cascara", ["nuts", "peanut"]],
    ["sesamo|ajonjoli", ["sesame"]],
    ["mostazas?", ["mustard"]],
    ["apios?", ["celery"]],
    ["altramuz|altramuces", ["lupin"]],
    ["sulfitos?", ["sulphites"]],
    ["legumbres?", ["legume"]],
    ["miel(es)?", ["honey"]],
    ["setas?|hongos?", ["mushroom"]],
    ["picantes?|pique|pica", ["spicy"]],
    ["alcohol(es)?|bebidas? alcoholicas?", ["alcohol"]],
    ["citricos?", ["citrus"]],
    ["frutos? rojos?|frutas? del bosque", ["berry"]],
    ["gelatinas?", ["gelatin"]],
    ["(ovolacto)?vegetarian[oa]s?|dieta vegetariana", NOT_VEGETARIAN],
    ["pesc[aeo](vege)?tarian[oa]s?", ["meat", "gelatin"]],
    ["vegan[oa]s?|dieta vegana|(productos? de )?origen animal", NOT_VEGAN],
    ["halal", ["pork", "alcohol"]],
  ] as const
).map(([names, kinds]) => ({ said: new RegExp(`^(?:${names})$`), kinds }));

const SEPARATORS =
  /[,;:.\n()•·/|]+|\b(?:pero )?(?:adem[aá]s|tambi[eé]n|as[ií] como)\b/i;
const EXCEPT =
  /^(.*?)\b(excepto|salvo|menos|quitando|a excepci[oó]n de|pero|aunque)\b(.*)$/i;

/** Lo que se dice detrás: «el pescado no me gusta», «el ajo me sienta mal». */
const AFTER_FOOD =
  /(?: |^)(?:no (?:me|nos|le|les) (?:gustan?|sientan? bien)|(?:me|nos|le|les) (?:sientan?|caen?|dan?|repiten?)\b.*|ni verl[oa]s?|por favor|gracias|en general|en absoluto|si es posible|de ningun tipo|siempre|nunca|nada|fuera|prohibid[oa]s?|si|no)$/;
/** Lo que se dice delante, con quien lo dice: «mi hija es alérgica a». */
const UP_TO_FOOD =
  /^(?:.*\b)?(?:alergic[oa]s?|alergias?|intolerantes?|intolerancias?|sensibles?|fobia|asco|mania|no|nada|nunca|jamas|tampoco|ni|sin|evit\w+|odi\w+|detest\w+|quit\w+|soy|somos|es|son|eres|estoy|estamos) +/;
const BEFORE_FOOD =
  /^(?:y|e|o|u|si|a|al|de|del|con|que|el|la|los|las|lo|un|una|unos|unas|me|nos|le|les|se|gustan?|comer|comemos|como|comen?|puedo|pueden?|podemos|tomar|tomo|toman?|tomamos|queremos|quiero|quieren?|intentamos|intento|soporto|soportamos|probar|ver|hay|tengo|tenemos|tienen?|poner|pongas?|meter|metas?|usar|uses?|lleven?|tengan?|contengan?|cosas?|platos?|comidas?|alimentos?|ingredientes?|recetas?|cualquier|algo|tod[oa]s?|tipos?|ningun[oa]?|ningun)(?: +|$)/;
const LOOSE_ADJECTIVE = /(?<=[a-z]) (?:fresc[oa]s?|variad[oa]s?|tostad[oa]s?|congelad[oa]s?|estrict[oa]s?)$/;

/** «No», «ninguna alergia», «nada especial»: no hay nada que evitar. */
const NOTHING =
  /^(?:|nada|ningun[oa]?|alergias?|intolerancias?|especial|por ahora|momento|(?:sus )?derivados)$/;
/** Cuánto, cómo o cuándo: nada de eso está en el nombre de un ingrediente. */
const NOT_IN_A_NAME =
  /\b(?:poc[oa]s?|much[oa]s?|demasiad[oa]s?|exceso|baj[oa]s? en|crud[oa]s?|(?<!tomates? |patatas? )frit[oa]s?|frituras?|rebozad[oa]s?|hech[oa]s?|por la|en (?:la|las|el)|para|entre semana|lunes|martes|miercoles|jueves|viernes|sabados?|domingos?)\b/;
const VAGUE =
  /^(?:grasas?.*|dulces?|(?:ultra)?procesad[oa]s?|hidratos.*|carbohidratos|calorias|frutas?|verduras?|hortalizas?|especias?|conservas?|salsas?|guisos?|sopas?)$/;

/** Lo que se come, sin lo que se dice alrededor. */
function foodIn(term: string): string {
  let food = normalizeName(term).replace(/[^a-z0-9 ]+/g, " ").replace(/ +/g, " ").trim();
  food = food.replace(AFTER_FOOD, "").replace(UP_TO_FOOD, "");
  for (;;) {
    const shorter = food
      .replace(BEFORE_FOOD, "")
      .replace(AFTER_FOOD, "")
      .replace(LOOSE_ADJECTIVE, "");
    if (shorter === food) return food;
    food = shorter;
  }
}

/** ¿Sabe la app qué es? Lo dice el diccionario de clases o el de los dibujos. */
function isKnownFood(name: string): boolean {
  return (
    readFood(name).known ||
    isAssumedBasic(normalizeName(name)) ||
    guessProductIcon(name) !== null
  );
}

/** Lee lo que hay entre dos comas. Lo que no se puede comprobar va a `unclear`. */
function readTerms(text: string, unclear: string[]): Item[] {
  return text.split(/ +(?:y|e|o|u|ni) +/i).flatMap((term): Item[] => {
    const food = foodIn(term);
    if (NOTHING.test(food)) return [];
    const asWritten = term.replace(/^[\s-]+|\s+$/g, "");
    // «En la cena, nada de carne» no es «nada de carne».
    if (NOT_IN_A_NAME.test(normalizeName(term))) {
      unclear.push(asWritten);
      return [];
    }

    const family = FAMILIES.find((f) => f.said.test(food));
    if (family) return [{ kinds: family.kinds, words: null, except: [] }];

    if (VAGUE.test(food) || isAssumedBasic(food)) {
      unclear.push(asWritten);
      return [];
    }
    // Lo que no se conoce se busca igual, por si una receta lo llama así.
    if (!isKnownFood(food)) unclear.push(asWritten);
    return [
      { kinds: [...readFood(food).kinds], words: productWords(food), except: [] },
    ];
  });
}

export function readAvoided(prefs: {
  dietStyle: DietStyle;
  avoidText: string | null;
}): Avoided {
  const { dietStyle: style } = prefs;
  const items: Item[] = [];
  const unclear: string[] = [];
  let before: Item[] = [];
  for (const clause of (prefs.avoidText ?? "").split(SEPARATORS)) {
    if (!clause.trim()) continue;
    const [, said, how, rest] = EXCEPT.exec(clause) ?? [null, clause, "", ""];
    const found = readTerms(said, unclear);
    items.push(...found);
    // «No comemos carne, salvo pollo»: la excepción es de lo que va delante de la coma.
    if (found.length > 0) before = found;
    if (!rest) continue;
    const spared = readFood(rest).kinds;
    if (
      how.toLowerCase() === "menos" &&
      !before.some((item) => item.kinds.some((kind) => spared.has(kind)))
    ) {
      // «Menos sal» no quita nada de lo anterior: es poca sal.
      unclear.push(clause.trim());
      continue;
    }
    before.forEach((item) => item.except.push(...readTerms(rest, [])));
  }
  return {
    diet: style === "omnivore" ? null : { style, kinds: DIETS[style] },
    items,
    unclear: [...new Set(unclear)],
  };
}

const singular = (word: string) => word.replace(/ces$/, "z");

/** Los animales, para que «menos pollo» no perdone también el jamón que va con él. */
const ANIMALS: readonly FoodKind[] = ["chicken", "pork", "beef", "lamb"];

function carries(food: FoodReading, item: Item): boolean {
  const { words } = item;
  let found: boolean;
  if (words === null) {
    found = item.kinds.some((kind) => food.kinds.has(kind));
  } else {
    const inName = productWords(food.words);
    const named = words.every((word) =>
      inName.some((other) => sameWord(singular(word), singular(other))),
    );
    found = named
      ? // La nuez moscada no es una nuez, ni el vinagre de vino, vino.
        item.kinds.length === 0 ||
        item.kinds.some((kind) => food.kinds.has(kind))
      : // Un surtido puede llevarlo: las nueces, en unos «frutos secos».
        item.kinds.length > 0 && item.kinds.every((kind) => food.mixed.has(kind));
  }
  if (!found || !item.except.some((e) => carries(food, e))) return found;
  const allowed = new Set(item.except.flatMap((e) => e.kinds));
  return ANIMALS.some((kind) => food.kinds.has(kind) && !allowed.has(kind));
}

/** Por qué un plato no va con lo que se come en casa. */
export type Clash = {
  /** La dieta con la que no va, o `null` si es por algo de lo escrito. */
  diet: Exclude<DietStyle, "omnivore"> | null;
  /** Los ingredientes que lo dicen. Ninguno, si solo lo dice el nombre del plato. */
  names: string[];
  /** Cómo se llaman cuando no lo llevan, si es algo que se vende sin ello. */
  without: string | null;
};

const SOLD_WITHOUT = ["sin gluten", "sin lactosa"];

/** ¿Se evita algo? Si no, vale cualquier plato. */
export function avoidsAnything({ diet, items }: Avoided): boolean {
  return diet !== null || items.length > 0;
}

/**
 * Lo que tiene un plato que no se come en casa, o `null`. No mira lo opcional, que se deja
 * fuera y ya está, ni la sal, el aceite y demás.
 *
 * El nombre del plato cuenta también, que en «Arroz con gambas» la IA puede olvidarse de
 * apuntar las gambas. Pero con los ingredientes delante solo se le cree la carne y el
 * pescado que nombra: unas croquetas pueden ser sin leche y una hamburguesa, de lentejas.
 */
export function whatClashes(dish: DishContents, avoided: Avoided): Clash | null {
  const foods = dish.ingredients
    .filter((i) => !i.optional && !isAssumedBasic(normalizeName(i.name)))
    .map((i) => ({ name: i.name, food: readFood(i.name) }));
  const named = readFood(dish.name);
  const believed: FoodReading =
    dish.ingredients.length === 0
      ? named
      : {
          ...named,
          kinds: new Set(
            NOT_VEGETARIAN.filter(
              (kind) => named.kinds.has(kind) && !named.guessed.has(kind),
            ),
          ),
        };

  const look = (diet: Clash["diet"], items: readonly Item[]): Clash | null => {
    const has = (food: FoodReading) => items.some((item) => carries(food, item));
    const names = foods.filter((f) => has(f.food)).map((f) => f.name);
    if (names.length === 0 && !has(believed)) return null;
    const without = SOLD_WITHOUT.find((how) =>
      names.every((name) => !has(readFood(`${name} ${how}`))),
    );
    return {
      diet,
      names: [...new Set(names)],
      without: (names.length > 0 && without) || null,
    };
  };

  const { diet, items } = avoided;
  return (
    (diet &&
      look(diet.style, [{ kinds: diet.kinds, words: null, except: [] }])) ??
    look(null, items)
  );
}

const CLASH_TEXT = {
  vegetarian: "No es vegetariano: lleva",
  vegan: "No es vegano: lleva",
  gluten_free: "Lleva gluten:",
};

/** Lo mismo, dicho: «Lleva algo que evitas: gambas congeladas.» */
export function clashText({ diet, names }: Clash): string {
  if (names.length === 0) return "Por el nombre, lleva algo que evitas.";
  const start = diet ? CLASH_TEXT[diet] : "Lleva algo que evitas:";
  return `${start} ${nameList(names.map(uncapitalize), Infinity)}.`;
}

/** Lo que se dice de un plato que no se puede comer en casa, o `null` si se puede. */
export function clashIn(dish: DishContents, avoided: Avoided): string | null {
  const clash = whatClashes(dish, avoided);
  return clash && clashText(clash);
}

/**
 * Cómo se quita el aviso si en casa ya se usa sin gluten o sin lactosa, que es lo normal
 * en una receta propia: quien la escribe pone «macarrones» y ya sabe cuáles son.
 */
export function clashTip({ names, without }: Clash): string | null {
  return (
    without &&
    `Si lo usas ${without}, ponlo en el nombre del ingrediente, como «${uncapitalize(names[0])} ${without}», y dejaremos de avisarte.`
  );
}

/** Lo que se le ha pedido a la IA y nadie puede mirar luego en los ingredientes. */
export function unclearNote({ unclear }: Avoided): string | null {
  if (unclear.length === 0) return null;
  const said = nameList(unclear.map((term) => `«${uncapitalize(term)}»`), Infinity);
  return `Se lo pedimos a la IA, pero no podemos comprobarlo: ${said}.`;
}

/** Los catorce que hay que declarar en la Unión Europea, en el orden en que se dan. */
const ALLERGENS: readonly [FoodKind, string][] = [
  ["gluten", "gluten"],
  ["crustacean", "crustáceos"],
  ["egg", "huevo"],
  ["fish", "pescado"],
  ["peanut", "cacahuetes"],
  ["soy", "soja"],
  ["milk", "leche"],
  ["nuts", "frutos de cáscara"],
  ["celery", "apio"],
  ["mustard", "mostaza"],
  ["sesame", "sésamo"],
  ["sulphites", "sulfitos"],
  ["lupin", "altramuces"],
  ["mollusc", "moluscos"],
];

/** Los alérgenos que se ven en los nombres de los ingredientes, los opcionales también. */
export function allergensIn(
  ingredients: readonly { name: string }[],
): string[] {
  const foods = ingredients.map((i) => readFood(i.name));
  return ALLERGENS.filter(([kind]) => foods.some((f) => f.kinds.has(kind))).map(
    ([, name]) => name,
  );
}

/**
 * ¿Se sabe qué es todo lo que lleva? Es lo que hace falta para que la app lo elija por su
 * cuenta en una casa que evita algo: de lo que no conoce no puede decir que no lo lleve.
 */
export function isAllKnown(dish: DishContents): boolean {
  return (
    dish.ingredients.length > 0 &&
    dish.ingredients.every((i) => isKnownFood(i.name))
  );
}
