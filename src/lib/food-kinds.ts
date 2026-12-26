/**
 * Qué es un alimento, hasta donde lo dice su nombre (puro, sin I/O): que las gambas son
 * marisco, que los macarrones llevan gluten y que la mantequilla de cacahuete no lleva
 * leche. Lo usa `recipes/avoided.ts` para comprobar un plato contra lo que se evita en
 * casa y para decir qué alérgenos lleva. Lo fija `npm run check:evita`.
 *
 * No es un control de alergias ni puede serlo: en el nombre no salen las trazas ni la
 * composición de un producto envasado. Donde un nombre tiene dos lecturas se toma la que
 * avisa —la carne picada cuenta como cerdo porque casi siempre es mezcla—, que un aviso
 * de más se lee y se descarta.
 */
import { normalizeName } from "@/lib/normalize";

export type FoodKind =
  | "meat"
  | "poultry"
  | "chicken"
  | "pork"
  | "beef"
  | "lamb"
  | "coldCuts"
  | "offal"
  | "liver"
  | "gelatin"
  | "fish"
  | "oilyFish"
  | "crustacean"
  | "mollusc"
  | "egg"
  | "milk"
  | "lactose"
  | "cheese"
  | "gluten"
  | "pasta"
  | "soy"
  | "peanut"
  | "nuts"
  | "sesame"
  | "mustard"
  | "celery"
  | "lupin"
  | "sulphites"
  | "legume"
  | "honey"
  | "mushroom"
  | "spicy"
  | "alcohol"
  | "citrus"
  | "berry";

export type FoodReading = {
  kinds: ReadonlySet<FoodKind>;
  /**
   * De qué es un surtido que no dice cuáles: en unos «frutos secos» puede haber nueces, y
   * en un «preparado para paella», gambas.
   */
  mixed: ReadonlySet<FoodKind>;
  /** Lo que solo se supone por el corte: una hamburguesa que no dice de qué es. */
  guessed: ReadonlySet<FoodKind>;
  /** El diccionario sabe qué es, aunque no sea de ninguna de estas clases. */
  known: boolean;
  /** El nombre sin lo que dice que no lleva («sin cebolla») ni para qué es. */
  words: string;
};

type Rule = readonly [
  names: string,
  kinds: readonly FoodKind[],
  /**
   * `mixed`: es un surtido, de todo eso o solo de las clases que se dan. `cut`: es un corte
   * o una forma de venderlo, y solo dice de qué es si no lo dice nadie más («Lubina en
   * filetes»).
   */
  how?: "mixed" | "cut" | readonly FoodKind[],
];

const CHICKEN: FoodKind[] = ["meat", "poultry", "chicken"];
const POULTRY: FoodKind[] = ["meat", "poultry"];
const PORK: FoodKind[] = ["meat", "pork"];
const CURED_PORK: FoodKind[] = ["meat", "pork", "coldCuts"];
const BEEF: FoodKind[] = ["meat", "beef"];
const MINCED: FoodKind[] = ["meat", "pork", "beef"];
const OILY: FoodKind[] = ["fish", "oilyFish"];
const DAIRY: FoodKind[] = ["milk", "lactose"];
const CHEESE: FoodKind[] = ["milk", "lactose", "cheese"];

/** Un animal detrás del «de»: el chorizo de pavo no es de cerdo. */
const OF_AN_ANIMAL =
  " de (?=(la |el )?(pollo|pavo|pato|cerdo|cebo|bellota|ternera|vacuno|vaca|buey|anojo|cordero|conejo|merluza|salmon|atun|bonito|bacalao|pescado|emperador|lubina|dorada|trucha|rape|mero|sardina|caballa|sepia|choco|calamar|pulpo|langostino|gamba|marisco|lenguado|panga|perca|fletan|corvina)s?\\b)";

/** Y una planta: la hamburguesa de lentejas no es de carne, ni el paté de aceitunas. */
const OF_A_PLANT =
  " de (?=(lentejas?|garbanzos?|alubias?|judias|soja|tofu|seitan|tempeh|heura|setas?|champinon(es)?|portobello|berenjenas?|calabacin(es)?|calabaza|quinoa|avena|coliflor|brocoli|verduras?|remolacha|zanahorias?|espinacas?|aceitunas?|olivas?|pimientos?|tomates?|mango|aguacates?|pepinos?|algas?|frutas?|sandia|melon|pina|mani|nueces|almendras?)\\b)";

/**
 * De arriba abajo, y lo que reconoce una línea ya no lo miran las siguientes: por eso van
 * primero las que desmienten a otra. Los nombres vienen normalizados, así que sin tildes
 * y con la eñe hecha ene.
 */
const RULES: readonly Rule[] = [
  // Lo que parece y no es.
  [
    "nuez moscada|levadura de cerveza|corazon(es)? de buey|pico de gallo|yemas? de esparragos?|trigo sarraceno|alforfon|vinagres? de \\w+( \\w+)?|crema de vinagre|manteca de cacao|pasta de (tomate|curry|azucar|ajo|dientes|aceitunas?|olivas?|pimientos?)|judias? verdes?|vainas?|huevos? de pascua|gallina blanca",
    [],
  ],
  [
    "(especias?|condimentos?|sazonador(es)?|adobo|hierbas) de (la )?(carnes?|pollos?|pescados?|paellas?|barbacoa)",
    [],
  ],
  [
    "(pan(es)?|panecillos?) de (hamburguesas?|perritos?|hot dogs?|kebabs?|bocadillos?|sandwich)",
    ["gluten"],
  ],
  // Lo vegetal con nombre de carne o de lácteo: lo que lleva es lo que va detrás.
  [
    `(hamburguesas?|albondigas?|filetes?|escalopes?|lomos?|tacos|salchichas?|chorizos?|nuggets?|bolonesa|picadillo|pate|foie|carpaccio|tartar|ceviche|sushi|maki)${OF_A_PLANT}`,
    [],
  ],
  [
    "(leches?|bebidas?|batidos?|cremas?|mantequillas?|harinas?|pan(es)?|pastas?|natas?|quesos?|yogur(es)?|yogurts?|copos)( de)? (?=(soja|almendras?|avellanas?|anacardos?|cacahuetes?|pistachos?|nueces|sesamo|garbanzos?|lentejas?|guisantes?|coco|arroz|maiz|castanas?|avena|altramuz|altramuces|frutos secos)\\b)",
    [],
  ],
  [
    "(fideos?|noodles|tortitas?|tortillas?|tacos?|obleas?|papel|galletas?|masa) de (?=(arroz|maiz|lentejas?|garbanzos?|soja)\\b)|(espaguetis?|fideos?|tallarines|placas) de calabacin|harina de (yuca|mandioca|tapioca|quinoa|mijo|teff|patata)|fideos? de konjac|nachos|totopos|gofio de maiz",
    [],
  ],
  ["quesos? (de (vaca|cabra|oveja|bufala)|ibericos?)", CHEESE],
  ["(leches?|yogur(es)?|yogurts?|mantequillas?|natas?) de (vaca|cabra|oveja|bufala)", DAIRY],
  // Marisco, antes que las carnes: el buey de mar no es vacuno.
  ["salsas? de ostras", ["mollusc", "soy", "gluten"]],
  [
    "mariscos?|(preparados?|surtidos?|fumet) (de|para) (la )?(paellas?|fideua|mariscos?|arroces)|frutos? del? mar|salpicon",
    ["crustacean", "mollusc"],
    "mixed",
  ],
  [
    "surimi|(palitos?|patas?|muslitos?|bocas?) de (cangrejo|mar|surimi)",
    ["fish", "crustacean", "egg", "gluten"],
  ],
  [
    "gambas?|gambon(es)?|langostinos?|camaron(es)?|quisquillas?|cigalas?|cangrejos?|necoras?|buey(es)? de mar|centoll[oa]s?|bogavantes?|langostas?|percebes?|carabineros?|crustaceos?",
    ["crustacean"],
  ],
  [
    "mejillon(es)?|almejas?|berberechos?|navajas?|vieiras?|zamburinas?|ostras?|calamar(es)?|sepias?|pulpos?|pulpitos?|chipiron(es)?|potas?|puntillitas?|rabas|caracoles|bigaros|coquinas?|chirlas?|moluscos?|(?<=^|\\b(de|con|y) )chocos?",
    ["mollusc"],
  ],
  // Embutidos y fiambres de otro animal, y cortes que lo dicen.
  [
    `(jamon(es)?|chorizos?|salchichon(es)?|fiambres?|embutidos?|mortadela|salchichas?|lonchas|butifarras?)( cocid[oa]s?)?${OF_AN_ANIMAL}`,
    ["coldCuts"],
  ],
  [`(chuleton(es)?|ventrescas?|varitas?)${OF_AN_ANIMAL}`, []],
  [
    "pates? de (?=(atun|bonito|salmon|bacalao|anchoas?|sardinas?|cabracho|centollo|cangrejo|mejillon(es)?|mariscos?|pescado)\\b)",
    [],
  ],
  // Aves.
  ["pollos?|gallinas?|picanton(es)?|pulardas?|jamoncitos?", CHICKEN],
  ["pavos?|patos?|codorniz|codornices|perdiz|perdices|faisan|avestruz|aves?", POULTRY],
  ["alitas?|pechugas?|contramuslos?|muslos?|muslitos?", CHICKEN, "cut"],
  ["nuggets?|fingers(?! de queso)", [...CHICKEN, "gluten"]],
  // Casquería, que lleva también su carne.
  ["foie( gras)?|higados?|higaditos?|pates?", ["meat", "offal", "liver"]],
  ["callos|rinones|mollejas|sesos|criadillas", ["meat", "offal"]],
  // Vacuno.
  [
    "terneras?|vacunos?|vacas?|buey(es)?|anojos?|novillos?|toros?|entrecots?|entrecotte|chuleton(es)?|rosbif|roast beef|cecina|ossobuco|morcillo|steak|bistecs?|churrascos?|res",
    BEEF,
  ],
  ["corderos?|lechazo|ternasco|cabrito|choto", ["meat", "lamb"]],
  ["paletillas?", ["meat", "lamb"], "cut"],
  // Cerdo. Un lomo, unas costillas o un solomillo que no dicen de qué son, de cerdo.
  [
    "chorizos?|chistorras?|txistorras?|salchichon(es)?|fuets?|salamis?|mortadelas?|morcillas?|butifarras?|longanizas?|sobrasadas?|lomo embuchado|jamon(es)?|york|lacon|cabeza de jabali|pepperoni|chopped",
    CURED_PORK,
  ],
  [
    "cerdos?|cochinillo|bacon|beicon|pancetas?|tocinos?|tocineta|torreznos?|papada|codillos?|manitas|iberic[oa]s?|manteca|chicharrones|guanciale|carbonara",
    PORK,
  ],
  ["embutidos?|fiambres?|salchichas?|frankfurts?", CURED_PORK, "cut"],
  ["lomos?|solomillos?|costillas?|costillares?|chuletas?|chuleteros?", PORK, "cut"],
  ["conejos?|liebre|jabali|venado|ciervo|corzo|potro|caza|kebab|gyros", ["meat"]],
  ["bolonesa", MINCED],
  ["(carnes? |preparado de carne )?picad[oa]s?( mixtas?)?|hamburguesas?|albondigas?|carrilleras?|carrilladas?", MINCED, "cut"],
  ["carnes?|filetes?|escalopes?|carpaccio|estofados?", BEEF, "cut"],
  ["gelatinas?|cola de pescado|gominolas?", ["gelatin"]],
  // Pescado.
  [
    "salmon(es)?|salmonetes?|atun(es)?|bonitos?|sardinas?|sardinillas?|boqueron(es)?|anchoas?|caballas?|truchas?|jurel(es)?|chicharros?|melvas?|arenques?|palometas?|emperador|pez espada|anguilas?|ventrescas?|mojama|pescados? azul(es)?",
    OILY,
  ],
  ["pescados?", OILY, "mixed"],
  [
    "merluzas?|pescadillas?|bacalaos?|bacaladillas?|lubinas?|rapes?|lenguados?|meros?|rodaballos?|percas?|pangas?|tilapias?|fletan|halibut|besugos?|cazon|congrio|abadejo|corvinas?|cabrachos?|gulas?|angulas?|huevas|caviar|sushi|sashimi|ceviche|brandada|dashi|varitas?|(?<=^|\\b(de|con|y|la|el|al) )(doradas?|gallos?|rosadas?|rayas?)",
    ["fish"],
  ],
  // Huevo.
  [
    "huevos?|yemas?|claras?|mayonesas?|mahonesas?|alioli|ali oli|merengues?|ensaladillas?|salsas? (tartara|rosa|holandesa|bearnesa)|tortillas? (?=(de|con|francesa|espanola|paisana|jugosa)\\b(?! (trigo|harina)))",
    ["egg"],
  ],
  ["salsas? cesar", ["egg", "fish", "milk", "lactose", "cheese"]],
  ["flan(es)?|natillas?|crema (catalana|pastelera)|tiramisu", ["egg", "milk", "lactose"]],
  // Leche.
  [
    "quesos?|quesitos?|quesadillas?|mozzarella|parmesano|parmigiano|grana padano|pecorino|emmental|emmenthal|gouda|cheddar|brie|camembert|feta|burrata|roquefort|gorgonzola|manchego|havarti|edam|provolone|gruyere|halloumi|requeson|ricotta|mascarpone",
    CHEESE,
  ],
  ["chocolate (con leche|blanco)", DAIRY],
  [
    "leches?|lacteos?|yogur(es)?|yogurts?|yogourt|kefir|cuajadas?|natas?|mantequillas?|skyr|quark|helados?|batidos?|dulce de leche|crema (agria|fresca|de leche)|petit suisse|actimel|danonino|danacol|activia",
    DAIRY,
  ],
  ["bechamel|besamel|croquetas?|pizzas?", ["milk", "lactose", "gluten"]],
  // Salsas que llevan más de una cosa.
  ["pesto", ["nuts", "milk", "lactose", "cheese"], ["nuts"]],
  ["salsas? (de soja|teriyaki|hoisin)|teriyaki", ["soy", "gluten"]],
  ["(nocilla|nutella|gianduja|crema de cacao)( con avellanas)?", ["nuts", "milk", "lactose", "soy"]],
  ["romesco|ajoblanco", ["nuts", "gluten"]],
  // Gluten.
  [
    "pastas?|macarron(es)?|espaguetis?|spaghettis?|tallarin(es)?|fideos?|fideua|lasanas?|canelon(es)?|ravioli(s|es)?|raviolis?|tortellinis?|tortelloni|penne|fusilli|espirales|helices|lacitos|plumas|noquis?|gnocchi|noodles|ramen|udon|fettuccine|linguine|tagliatelle|pappardelle|rigatoni",
    ["gluten", "pasta"],
  ],
  [
    "pan(es)?|panecillos?|barras? de pan|baguettes?|chapatas?|pitas?|molletes?|bollos?|bolleria|brioches?|focaccia|tostadas?|biscotes?|picatostes|regana|reganas|colines|bagels?|naan|harinas?|trigo|semolas?|cuscus|couscous|bulgur|espelta|centeno|cebada|malta|kamut|seitan|salvado|avena|muesli|granola|cereales?|copos|galletas?|bizcochos?|magdalenas?|cruasan(es)?|croissants?|hojaldres?|masas?|obleas?|empanad[oa]s?|empanadillas?|rebozad[oa]s?|tempura|gyozas?|wonton|churros?|donuts?|gofres?|crepes?|crep|tortillas|tortitas?|wraps?|fajitas?|sandwich(es)?|bocadillos?|salmorejo|roscon(es)?|torrijas?|panko|couscus|gluten",
    ["gluten"],
  ],
  ["tortilla", ["egg"]],
  ["cervezas?", ["gluten", "alcohol"]],
  // Frutos secos y semillas.
  ["frutos? secos?|frutos? de cascara", ["nuts", "peanut"], "mixed"],
  [
    "nuez|nueces|almendras?|almendrad[oa]s?|avellanas?|anacardos?|pistachos?|pinon(es)?|macadamias?|pecanas?|mazapan(es)?|praline",
    ["nuts"],
  ],
  ["turron(es)?|polvoron(es)?|mantecados?", ["nuts", "honey", "egg"]],
  ["cacahuetes?|cacahuates?|mani", ["peanut"]],
  ["hummus|humus", ["legume", "sesame"]],
  ["sesamo|ajonjoli|tahini?|tahin|halva", ["sesame"]],
  ["mostazas?", ["mustard"]],
  ["apios?|apionabo", ["celery"]],
  // Legumbres.
  ["altramuz|altramuces", ["lupin", "legume"]],
  ["sojas?|tofu|tempeh|edamame|miso|tamari|natto", ["soy", "legume"]],
  ["legumbres?", ["legume"], "mixed"],
  [
    "lentejas?|garbanzos?|alubias?|judion(es)?|judias?|habas?|habitas?|guisantes?|frijol(es)?|fabes?|fabada|pochas|falafel",
    ["legume"],
  ],
  // Lo demás.
  ["miel(es)?", ["honey"]],
  ["setas?|hongos?", ["mushroom"], "mixed"],
  [
    "champinon(es)?|boletus|shii?tak?e|portobello|niscalos?|trufas?|rebozuelos?|senderuelas?",
    ["mushroom"],
  ],
  [
    "picantes?|guindillas?|cayenas?|chiles?|jalapenos?|tabasco|sriracha|wasabi|harissa|kimchi|gochujang|chipotle|bravas?|mojo picon",
    ["spicy"],
  ],
  ["vinos?|cavas?|champan|champagne|sidras?|jerez|oporto|vermut", ["alcohol", "sulphites"]],
  ["brandy|conac|ron|whisky|licor(es)?|sake|vodka|ginebra|tequila", ["alcohol"]],
  ["orejones|pasas|ciruelas pasas", ["sulphites"]],
  ["naranjas?|limon(es)?|limas?|mandarinas?|clementinas?|pomelos?", ["citrus"]],
  ["fresas?|freson(es)?|frambuesas?|arandanos?|moras?|grosellas?", ["berry"]],
  // Ni es de ninguna clase ni tiene dibujo, que es de donde salen los demás conocidos.
  [
    "menta|hierbabuena|anis|vainilla|maicena|tapioca|yuca|cardos?|borrajas?|algas?|nori|wakame|pak choi|germinados|chia|lino|siropes?|cebollinos?|ajetes?|tamarindo|maracuya|fruta de la pasion|eneldo|estragon|cardamomo|colorante",
    [],
  ],
];

const COMPILED = RULES.map(([names, kinds, how]) => ({
  names: new RegExp(`\\b(?:${names})\\b`, "g"),
  kinds,
  mixed: how === "mixed" ? kinds : Array.isArray(how) ? how : [],
  isCut: how === "cut",
}));

/** Lo que ya dice de qué animal es, para que un corte no lo cambie. */
const ANIMALS: readonly FoodKind[] = ["meat", "fish", "crustacean", "mollusc"];

/**
 * Lo que un «sin» quita del nombre, y lo que se le quita al alimento. La leche sin lactosa
 * sigue siendo leche: a quien no puede con la proteína no le vale.
 */
const WITHOUT: readonly [said: RegExp, kinds: readonly FoodKind[]][] = [
  [/gluten|trigo/, ["gluten"]],
  [/lactosa/, ["lactose"]],
  [/leche|lacteos?/, ["milk", "lactose", "cheese"]],
  [/huevos?/, ["egg"]],
  [/alcohol/, ["alcohol"]],
  [/carne/, ["meat", "poultry", "chicken", "pork", "beef", "lamb"]],
  [/frutos secos/, ["nuts", "peanut"]],
];

const FLESH: readonly FoodKind[] = [
  "meat",
  "poultry",
  "chicken",
  "pork",
  "beef",
  "lamb",
  "coldCuts",
  "offal",
  "liver",
  "gelatin",
  "fish",
  "oilyFish",
  "crustacean",
  "mollusc",
];

/** Lo que no come quien es vegetariano: la carne y el pescado, y lo que sale de ellos. */
export const NOT_VEGETARIAN = FLESH;
/** Y lo que tampoco si es vegano. */
export const NOT_VEGAN: readonly FoodKind[] = [
  ...FLESH,
  "egg",
  "milk",
  "honey",
];

/** El chorizo vegano, la hamburguesa vegetal: de la palabra a lo que ya no llevan. */
const REPLACED: readonly [said: RegExp, kinds: readonly FoodKind[]][] = [
  [/\bvegan[oa]s?\b|\bvegetal(es)?\b/, [...NOT_VEGAN, "lactose", "cheese"]],
  [/\bvegetarian[oa]s?\b|\bveggies?\b/, FLESH],
];

const WITHOUT_PART = /\bsin ([a-z ]+?)(?= con\b| de\b|[^a-z ]|$)/g;

/**
 * Para qué sirve no es qué lleva: el tomate para carne. Salvo en un preparado, que es lo
 * que hay dentro.
 */
const MEANT_FOR =
  /(?<!\b(?:preparados?|surtidos?|fumet|mezcla) )\bpara (?:(?:la|el|los|las|hacer) )?[a-z]+/g;

function read(name: string): FoodReading {
  let left = normalizeName(name);
  const kinds = new Set<FoodKind>();
  const mixed = new Set<FoodKind>();
  const guessed = new Set<FoodKind>();
  let known = false;

  const removed = new Set<FoodKind>();
  left = left.replace(WITHOUT_PART, (_, what: string) => {
    for (const [said, gone] of WITHOUT) {
      if (said.test(what)) gone.forEach((kind) => removed.add(kind));
    }
    return " ";
  });
  left = left.replace(MEANT_FOR, " / ");
  const words = left;
  for (const [said, gone] of REPLACED) {
    if (said.test(left)) gone.forEach((kind) => removed.add(kind));
  }

  // Los cortes van al final, cuando ya se sabe si algo dice de qué animal son.
  const cuts: (readonly FoodKind[])[] = [];
  for (const rule of COMPILED) {
    left = left.replace(rule.names, () => {
      known = true;
      if (rule.isCut) {
        cuts.push(rule.kinds);
      } else {
        rule.kinds.forEach((kind) => kinds.add(kind));
        rule.mixed.forEach((kind) => mixed.add(kind));
      }
      // Un separador, para que las palabras de los lados no se junten en otra.
      return " / ";
    });
  }
  if (!ANIMALS.some((kind) => kinds.has(kind))) {
    for (const kind of cuts.flat()) {
      kinds.add(kind);
      guessed.add(kind);
    }
  }
  for (const kind of removed) {
    kinds.delete(kind);
    mixed.delete(kind);
    guessed.delete(kind);
  }
  return { kinds, mixed, guessed, known, words };
}

/** Los nombres se repiten de una receta a otra, y cada uno cuesta cincuenta miradas. */
const cache = new Map<string, FoodReading>();
const CACHE_MAX = 2000;

/** Qué lleva un alimento según su nombre. Vale también para el nombre de un plato. */
export function readFood(name: string): FoodReading {
  const cached = cache.get(name);
  if (cached) return cached;
  const reading = read(name);
  if (cache.size >= CACHE_MAX) cache.clear();
  cache.set(name, reading);
  return reading;
}
