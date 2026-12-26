import { guessAisle } from "@/features/categories/guess-aisle";
import type { CatalogProduct } from "@/features/shopping-list/queries";
import { findInCatalog, readListEntry } from "@/features/shopping-list/quick-add";
import { BULLET, splitEntries } from "@/features/shopping-list/read-list-text";
import { normalizeName, numberVariants } from "@/lib/normalize";
import {
  parseAmount,
  parseQuantityFromText,
  THOUSANDS,
} from "@/lib/parse-quantity";
import { guessProductIcon } from "@/lib/product-icons/guess";
import type { UnitType } from "@/lib/supabase/types";
import { formatQuantityValue, unitFamily } from "@/lib/units";
import { sanitizeQuantity, trimIngredientName } from "./ai-draft";
import { TABLESPOON_ML, TEASPOON_ML } from "./spoons";

/**
 * Lee un ingrediente como se escribe en una receta: «2 cebollas grandes picadas», «1/2
 * cucharadita de comino», «el zumo de un limón».
 *
 * El nombre es con lo que la app lo busca en la despensa, así que de «2 cebollas grandes
 * picadas» tiene que quedar «Cebollas». Medido el 26-dic-2026 con los catálogos de las
 * ocho casas: de 60 formas de escribir un ingrediente, 34 dejaban de reconocerse en
 * alguna. Lo que se quita o se convierte no se pierde de vista: la línea original viaja
 * en `source` y el formulario la enseña.
 *
 * Lo que se quita es una lista cerrada, y en la duda se deja: «Perejil fresco» se busca
 * peor, pero se lee bien; «Queso» donde ponía «queso rallado» es otra cosa. Lo fija
 * `npm run check:receta-pegada`.
 */

export type PastedIngredient = {
  name: string;
  quantity: number | null;
  unit: UnitType | null;
  optional: boolean;
  productId: string | null;
  /** La línea como venía, si al leerla se ha quitado o convertido algo. */
  source: string | null;
};

const GLYPHS: Record<string, number> = {
  "½": 1 / 2,
  "¼": 1 / 4,
  "¾": 3 / 4,
  "⅓": 1 / 3,
  "⅔": 2 / 3,
  "⅛": 1 / 8,
};

const WORDS: Record<string, number> = {
  "un par de": 2,
  "tres cuartos de": 3 / 4,
  "un cuarto de": 1 / 4,
  "cuarto de": 1 / 4,
  un: 1,
  uno: 1,
  una: 1,
  dos: 2,
  tres: 3,
  cuatro: 4,
  cinco: 5,
  seis: 6,
  siete: 7,
  ocho: 8,
  nueve: 9,
  diez: 10,
  doce: 12,
  medio: 1 / 2,
  media: 1 / 2,
};

const GLYPH = `[${Object.keys(GLYPHS).join("")}]`;
const RATIO = "\\d\\s?/\\s?\\d";
/** «2», «1,5», «1/2», «1 y 1/2», «2½», «media», «una y media». */
export const NUMBER =
  `(?:${RATIO}|${GLYPH}` +
  `|\\d+(?:[.,]\\d+)?(?:\\s?${GLYPH}|\\s(?:y\\s)?${RATIO}|\\sy\\s(?:${GLYPH}|medi[oa]))?` +
  `|(?:${Object.keys(WORDS).join("|")})(?:\\sy\\smedi[oa])?(?=\\s))`;

/**
 * «Una cucharada de café» es café; «una cucharada de café de canela», una cucharilla de
 * canela. También sin el «de»: «1 cucharada de café pimentón».
 */
const COFFEE_SPOON =
  " (?:de )?(?:caf[eé]|t[eé]|moka)(?=\\s(?!soluble|molid|instant|descaf|liofil|expr|en |con |sin |muy |recién |negro|verde|solo|fuerte|fr[ií]|y |o )\\p{L})";

/** Lo que vale cada medida de cocina. Nadie compra una taza de arroz. */
const MEASURES: [pattern: string, amount: number, unit: UnitType][] = [
  ["cucharad(?:it)?as? de postre", 10, "ml"],
  [`cucharad(?:it)?as?${COFFEE_SPOON}`, TEASPOON_ML, "ml"],
  [
    "(?:cuchar(?:ad)?as?|cdas?\\.?|cs|c\\.\\s?s\\.)(?:\\s\\(?(?:soperas?|rasas?|colmadas?|generosas?|grandes?)\\)?)*",
    TABLESPOON_ML,
    "ml",
  ],
  [
    `(?:cucharaditas?|cucharillas?|cdi?tas?\\.?)(?:\\s(?:rasas?|colmadas?|generosas?)|${COFFEE_SPOON})*`,
    TEASPOON_ML,
    "ml",
  ],
  ["tazas?", 250, "ml"],
  ["vasos?", 200, "ml"],
  ["(?:tac|vas)it[oa]s?", 100, "ml"],
  ["dl|decilitros?", 100, "ml"],
  ["cl|centilitros?", 10, "ml"],
  ["cc|cm3", 1, "ml"],
  ["(?:libras?|lbs?)\\.?", 454, "g"],
  ["oz\\.?", 28, "g"],
];
const MEASURE = MEASURES.map(([pattern]) => pattern).join("|");

/** Las de siempre, que ya entiende `parse-quantity.ts`. */
const UNIT_WORD = "k?gr?s?|kilos?|(?:kilo)?gramos?|m?l|(?:mili)?litros?";

export const re = (source: string, flags = "giu") => new RegExp(source, flags);

const AMOUNT = re(
  `(?<![\\p{L}\\d.,/])(${NUMBER})` +
    `(?:(?:\\s?[-–—]\\s?|\\s(?:a|o|ó|u)\\s)(${NUMBER}))?` +
    `(?:\\s?(?:de\\s)?(${MEASURE})(?!\\p{L})(\\sy\\s(?:medi[oa]|${GLYPH}|1/2)(?!\\p{L}))?)?`,
);

export function valueOf(number: string): number {
  const text = number.toLowerCase().trim();
  if (text in WORDS) return WORDS[text];
  return text
    .replace(/\s?\/\s?/, "/")
    .split(/\sy\s|\s|(?=[½¼¾⅓⅔⅛])/)
    .filter(Boolean)
    .reduce((total, piece) => {
      const [over, under] = piece.split("/").map((n) => Number(n.replace(",", ".")));
      return total + (WORDS[piece] ?? GLYPHS[piece] ?? (under ? over / under : over));
    }, 0);
}

/** «300 g de arroz», «Una cebolla», «Huevos 3», «Crema de queso, 200 g». */
const MEASURED = re(
  `^\\P{L}*(?:\\d|[½¼¾⅓⅔]|${NUMBER})|\\d\\s?(?:k?gr?s?|m?l|cl|uds?|unidades)?\\.?$`,
  "iu",
);
export const isMeasured = (text: string) => MEASURED.test(text);

/** «Para hacerlo necesitas 4 huevos, 200 g de…»: lo que va delante de la lista. */
const LEAD = re(
  `^[^\\d,;:]*(?:necesit\\p{L}+|hacen? falta|har[aá]n? falta):?\\s(?=${NUMBER})`,
  "iu",
);
/** «3 huevos. 1 yogur. Sal al gusto»: donde acaba uno, si van con puntos. */
export const ENTRY_END =
  /(?<=\.)\s+(?=\p{Lu})|(?<=\p{L}{3}(?<!aprox)\.)\s+(?=\d)/u;
/** Cuántos ingredientes con su cantidad hay en una línea. */
export const entriesIn = (text: string) =>
  text
    .replace(LEAD, "")
    .split(re(`[,;]\\s|\\sy\\s|${ENTRY_END.source}`, "u"))
    .filter(isMeasured).length;

/** «2-3 patatas» son dos; «1 - 200 g de arroz» es el primero de una lista numerada. */
const isRange = (low: number, high: number) => high > low && high <= low * 4;

/** Un tercio de taza son 83 ml, no 83,33. */
const measured = (amount: number) =>
  amount % 0.25 === 0 ? amount : Math.round(amount);

/**
 * Las cantidades, como las entiende `parse-quantity.ts`: «media cebolla» → «0,5 cebolla»,
 * «2 cucharadas de aceite» → «30 ml de aceite», «2 o 3 patatas» → «2 patatas».
 */
export function withPlainAmounts(text: string): string {
  return text
    .replace(ROUGHLY, "")
    .replace(THOUSANDS, "$1$2")
    .replace(
      AMOUNT,
      (
        match,
        low: string,
        high: string | undefined,
        measure: string | undefined,
        half: string | undefined,
        start: number,
        whole: string,
      ) => {
        const value = valueOf(low) + (half ? 1 / 2 : 0);
        if (high && !isRange(value, valueOf(high))) return match;
        if (!measure) {
          // «Un» y «dos» ya se entienden donde son una cantidad. A mitad de frase no lo
          // son, ni «medio» tampoco: «café molido a medio grueso».
          const isWord = /^\p{L}/u.test(low);
          const starts = /(?:^|[,:]\s|\sy\s)$/.test(whole.slice(0, start));
          if (isWord && !(starts && value !== 1)) return high ? low : match;
          return /^[\d.,]+$/.test(low) ? low : formatQuantityValue(value);
        }
        // Con algo detrás, que es como se sabe si «de café» dice qué cuchara es.
        const [, amount, unit] = MEASURES.find(([pattern]) =>
          re(`^(?:${pattern})(?!\\p{L})`, "iu").test(`${measure} x`),
        )!;
        return `${formatQuantityValue(measured(value * amount))} ${unit}`;
      },
    )
    .replace(re(`(\\d) de (?=(?:${UNIT_WORD})(?!\\p{L}))`), "$1 ");
}

/** Trozos de lo que se compra: contarlos no es contar envases. */
export const PART =
  "dientes?|lonch(?:a|ita)s?|rebanad(?:a|ita)s?|hoj(?:a|ita)s?|ram(?:a|ita)s?|rajas?|ramilletes?|rodaj(?:a|ita)s?|filet(?:e|ito)s?|lomos?|medall(?:ón|ones)|supremas?|onzas?|hebras?|briznas?|tallos?|gajos?|troz(?:o|os)|trocitos?|láminas?|tir(?:a|ita)s?|tac(?:o|os)|taquitos?|cubitos?|cuñas?|granos?|nidos?|cop(?:a|ita)s?|cubos?|medidas?";
const IS_PART = re(`^(?:${PART})(?:\\sde\\s|$)`, "iu");

/** «2 dientes ajo», sin su «de». Solo con las palabras que no son también un producto. */
const PART_WITHOUT_DE = re(
  `^(${NUMBER}\\s(?:dientes?|hojas?|ram(?:a|ita)s?|rebanadas?|lonchas?|rodajas?|tallos?))\\s(?!.*(?<!\\p{L})del?\\s)(?=\\p{L})`,
  "iu",
);

/** El apartado de una receta: la masa, el relleno. */
export const SECTION =
  "para [^,:]{0,60}|(?:(?:el|la)\\s)?(?:masa|relleno|salsa|cobertura|decoraci[oó]n|ali[nñ]o|marinad[ao]|guarnici[oó]n|base|glaseado|rebozado|empanado|montaje|terminado)";
/** «Levadura: 1 cubo», pero no «Relleno: 3 huevos» ni «Verduras: 1 puerro, 2 nabos». */
const LABEL = re(`^(?!(?:${SECTION}):)([^\\d,:]+):\\s(?=${NUMBER}[^,]*$)`, "iu");

/** «180 ml de nata: podrás distinguirla por…», pero no «1 kg de verdura: puerro, nabo…». */
const COLON_NOTE = re(`^(\\P{L}*${NUMBER}[^:]*):\\s([^,;]+).*$`, "iu");

/** Lo que se cuenta entero, o casi: «1 cabeza de ajos», «2 yemas de huevo». */
const PIECE =
  "yemas?|claras?|manoj(?:o|ito)s?|cabezas?|bol(?:a|sa)s?|mallas?|bandejas?|racimos?|vainas?|planchas?|raíz|raíces";
const SOME = "un[oa]s|vari[oa]s|algun[oa]s";

/** «Ajo, 2 dientes» → «2 dientes de ajo». */
const PART_LAST = re(
  `^(.+?)[,:]?\\s((?:${NUMBER}|${SOME})\\s(?:${PART}|${PIECE}))$`,
  "iu",
);

/** Lo que se le saca a una fruta. */
const FROM_FRUIT = "zumo|jugo|ralladura|rayadura|piel|cáscara|corteza";

/** «El zumo de medio limón» es medio limón, que es lo que se compra. */
export const WHOLE_FRUIT = re(
  `^(?:(?:el|la|una?)\\s)?(?:${FROM_FRUIT})(?:\\sy\\s(?:(?:el|la)\\s)?(?:${FROM_FRUIT}))?\\sde\\s(?=${NUMBER}\\s)`,
  "iu",
);

/** De qué es: «dientes de ajo», «zumo de limón», «yemas de huevo», «manojo de acelgas». */
const PIECE_OF = re(`^(?:${PART}|${PIECE}|${FROM_FRUIT})\\sde\\s(.+)$`, "iu");

/** «2 latas de 400 g de tomate», «4 rodajas de merluza de 200 g cada una». */
const EACH = re(
  `\\sde\\s(\\d[\\d.,]*\\s?(?:${UNIT_WORD}))(?:\\s(?:cada un[oa]|c/u))?(?=\\sde\\s|,|$)`,
  "iu",
);

/** «2 muslos de pollo, unos 450 g»: lo que pesan, como si fuera entre paréntesis. */
const WEIGHT_LAST = re(`(?<=^\\d.*),\\s(\\d[\\d.,]*\\s?(?:${UNIT_WORD}))$`, "iu");

/** Una cantidad que nadie mide. */
const VAGUE_NOUN =
  "pizcas?|pellizcos?|pu[ñn]ad(?:o|ito)s?|chorr(?:o|ito|eón|eoncito)s?|poc[oa]s?|poqu?it[oa]s?|toques?|got(?:a|ita)s?|hil(?:o|ito)|pelín|cantidad (?:suficiente|necesaria)|nuez(?= de (?:mantequilla|margarina|manteca))";
const TO_TASTE = "al? (?:tu |vuestro )?gusto|c/[sn]|la (?:necesaria|que admita)|lo que admita";
/** Hasta aquí llega: «sal al gusto y pimienta». */
const ENDS = "(?=,|$|\\sy\\s)";
const VAGUE = [
  re(
    `(?<=^|,\\s|\\sy\\s)(?:(?:${NUMBER}|${SOME})\\s)?(?:(?:buen|gran|pequeñ|generos)\\p{L}*\\s)?(?:${VAGUE_NOUN}|cm|centímetros?)(?:\\s(?:generos|pequeñ|grand)\\p{L}*)?\\s(?:más\\s)?del?\\s`,
  ),
  // «Una pizca orégano», «1 chorro vino blanco».
  re(`(?<=^|,\\s|\\sy\\s)(?:${NUMBER}|${SOME})\\s(?:${VAGUE_NOUN})\\s(?=\\p{L})`),
  re(
    `(?:^|,?\\s)(?:${TO_TASTE}|a ojo|(?:(?:${NUMBER}|${SOME})\\s)?(?:${VAGUE_NOUN}))${ENDS}`,
  ),
  re(`(?<=^|,\\s|\\sy\\s)(?:${SOME}|un[oa]s cuant[oa]s|abundantes?)\\s(?=\\p{L})`),
];
/** ¿No dice más que «al gusto» o «una pizca»? */
export const isUnmeasured = (text: string) =>
  VAGUE.reduce((rest, vague) => tidy(rest.replace(vague, " ")), text) === "";

/** Decir que no hay cantidad es lo mismo que no ponerla: ahí no se pierde nada. */
const NO_AMOUNT = re(
  `^cantidad (?:suficiente|necesaria) de\\s|,?\\s(?:${TO_TASTE}|cantidad (?:suficiente|necesaria))${ENDS}`,
);
/** «Unos 200 g», «200 g aprox.»: la cantidad se queda. */
const ROUGHLY =
  /(?<=^|\s)(?:un[oa]s (?=\d)|alrededor de |cerca de |casi |aproximadamente|aprox\.?|más o menos|~\s?)/giu;

const HOW =
  "(?:(?:muy|bien|ya|recién|finamente|ligeramente|previamente|un poco|toscamente)\\s)*";
const SHAPE =
  "(?:dad|cub|tac|troz|cuadrad|bast[oó]n|dadit|cubit|taquit|trocit|cuadradit|bastoncit)(?:o|e)?s|rodaj(?:a|ita)s|julianas?|brunoise|tir(?:a|ita)s|láminas|cuartos|gajos|aros|medias lunas|mitades|rebanadas";
const SHAPED = `(?:en|a)\\s(?:la\\s)?(?:${SHAPE})(?:\\s(?:muy\\s)?(?:fin|grues|pequeñ|grand|median|delgad|chic)\\p{L}*)*`;
const MINCED_MEAT =
  "(?:carne|ternera|cerdo|pollo|pavo|vacuno|vaca|cordero|buey|añojo|res|mixta)";
/** La carne picada se compra así. */
const DONE =
  `(?<!${MINCED_MEAT}\\s)picad|` +
  "cortad|trocead|pelad|laminad|filetead|lavad|escurrid|desmenuzad|machacad|majad|triturad(?<!tomates?\\striturad)|batid|derretid|fundid|tamizad|exprimid|deshuesad|despepitad|desvenad|cuartead|partid|abiert|descongelad|remojad|escaldad|chafad|aplastad|salpimentad|enjuagad|tornead|freíd|(?<=reci[eé]n\\s)molid";

/** Hasta la coma, que no es la de «1,5». */
const REST = "(?:\\d,(?=\\d)|[^,])*";

/** Lo que se dice de un ingrediente sin que cambie qué es. */
const NOTES = [
  // Cómo se prepara: «picada fina», «pelados y en dados».
  re(
    `(?:,|,?\\s(?:y|e))?\\s${HOW}(?:${DONE})[oa]s?(?!\\p{L})(?:\\s(?:muy\\s)?(?:fin(?:amente|[oa]s?|it[oa]s?)|grues[oa]s?|menud[oa]s?|pequeñ[oa]s?|a mano|a cuchillo|(?:por|a) la mitad|${SHAPED}))*`,
  ),
  re(`(?:,|,?\\s(?:y|e))?\\s${SHAPED}`),
  // Cómo es: el tamaño, lo maduro que está.
  re(
    `(?:,|,?\\s(?:y|e))?\\s(?:(?:muy|bien|no|poco|de|tamaño)\\s)*(?:grand(?:es?|ecit[oa]s?)|median[oa]s?|pequeñ(?:it)?[oa]s?|hermos[oa]s?|gordit[oa]s?|chic[oa]s?|madur[oa]s?)(?!\\p{L})(?:\\spero \\p{L}+)?`,
  ),
  /\s(?:de )?(?:tamaño|talla) (?:xl|l|m|s)(?!\p{L})/giu,
  /(?<=huevos?.*)\s(?:xl|l|m)(?!\p{L})/giu,
  // Cómo tiene que estar: a temperatura ambiente, muy fría.
  /,?\s(?:a temperatura ambiente|(?:a|en|al) punto (?:de )?pomada|del tiempo|(?:(?:muy|bien) )?(?:fr[ií][oa]s?|calientes?|tibi[oa]s?|templad[oa]s?|hirviendo)|(?:muy|bien) fresc[oa]s?)(?!\p{L})/giu,
  // Para qué: «para decorar», «para la salsa». «Nata para montar» es un producto.
  re(
    `(?<=\\S),?\\s(?:para (?:(?:decor|adorn|espolvore|serv|acompañ|emplat|engras|pint|reboz|empan|enharin|sofre|salte|dor|fre|aliñ|aderez|salpiment|termin|espes|rellen|coc|herv)[aeií]r|(?:el|la|los|las|tu|mi|cada|una?) )|untar (?:el|la) )${REST}`,
  ),
  /,?\ssin (?:(?:la|el|los|las) )?(?:piel(?:es)?|semillas?|pepitas?|huesos?|espinas?|cortezas?|cáscaras?|corazón|tallos?|nervios?|vísceras|cabezas?|hebras?|brotes?|germen|rabo|venas?)(?: (?:ni|y|o) (?:sin )?\p{L}+)*/giu,
  re(
    `,?\\scon (?:(?:sus?|el|las?|los|una?|tod[oa]) ${REST}|(?:piel|hueso|cáscara|espinas)(?!\\p{L})(?:\\sy\\s(?:piel|hueso|espinas)(?!\\p{L}))?)`,
  ),
  /\s(?:de (?:(?:muy )?buena |la mejor |gran |primera )?calidad|de (?:la zona|la huerta|temporada|tu (?:gusto|preferencia|elección))|(?:caser|ecológic|artesan)(?:[oa]s?|al|ales))(?!\p{L})/giu,
  // Lo que comenta quien la escribió.
  re(
    `,?\\s(?:a (?:poder ser|ser posible)|prefer(?:ible|ente)mente|mejor|por ejemplo|p\\. ?ej\\.?|si (?:es|son|puede|se|los?|las?|te|quer|quier|no|hay|tienes)|que (?:est|se|sea|no)|ver(?:ás|éis) que|yo (?:us|he|pus|le|lo))${REST}`,
  ),
  re(`,\\sque\\s${REST}`),
  re(
    `\\s(?:\\+|y|más) (?:cantidad suficiente|un poco|algo|extra|otro poco)(?: más)?(?: para${REST})?(?=,|$)`,
  ),
  // Qué se le saca a la fruta: «1 limón, el zumo», «… y el zumo de medio».
  re(
    `(?:(?<=(?:limón|limones|naranjas?|limas?|mandarinas?|pomelos?)),?|\\sy)(?:\\s(?:y\\s)?(?:(?:el|la|su)\\s)?(?:${FROM_FRUIT})(?:\\sde\\s(?:otr[oa]|${NUMBER}|medi[oa]))?)+$`,
  ),
  // De dos que valen, la primera: «aceite de oliva o de girasol 125 ml» son 125 ml.
  re(`(?<=^\\D*)\\s(?:o|ó|u|o bien) ${REST}?(?=\\s\\d[\\d.,]*\\s?(?:${UNIT_WORD})$)`),
  re(`\\s(?:o|ó|u|o bien) ${REST}`),
];

/** Lo que sigue a una coma y dice cómo va lo de delante: «queso, rallado». */
const COMMA_TRAIT =
  /,\s((?:\p{L}+[ai]d|frit|limpi|fresc|crud|sec|tiern|enter|suelt)[oa]s?)(?=,|$)/giu;

export const tidy = (text: string) =>
  text
    .replace(/\s+/g, " ")
    .replace(/\s(?=[,.;:)])/g, "")
    .replace(/,(?:\s?,)+/g, ",")
    .replace(/^[\s,;.:]+|[\s,;.:–—-]+$/g, "");

const soundsLikeProduct = (text: string) =>
  guessProductIcon(text) !== null || guessAisle(text) !== null;

const withoutNotes = (text: string) =>
  [...VAGUE, ...NOTES]
    .reduce((rest, note) => tidy(rest.replace(note, " ")), text)
    .replace(COMMA_TRAIT, (match, word: string) =>
      soundsLikeProduct(word) ? match : ` ${word}`,
    );

/** Vale para reconocerlo, pero no se le quita del nombre si no se reconoce. */
const SOFT = /\s(?:fresc[oa]s?|natural(?:es)?|enter[oa]s?|seleccionad[oa]s?)(?!\p{L})/giu;

function productFor(
  name: string,
  catalog: CatalogProduct[],
): { product: CatalogProduct | undefined; isWhole: boolean } {
  const find = (text: string) =>
    findInCatalog(text, catalog) ?? findInCatalog(text.replace(SOFT, ""), catalog);
  const whole = find(name);
  if (whole) return { product: whole, isWhole: true };
  const inside = PIECE_OF.exec(name)?.[1];
  // «Una lata de atún» es el atún que ya tienes, pero «un bote de tomate» no son tomates.
  const product = inside
    ? find(inside)
    : findInCatalog(readListEntry(name, catalog).name, catalog);
  return { product, isWhole: false };
}

const OPTIONAL = /(?<!\p{L})opcional(?:es|mente)?(?!\p{L})/iu;
/** «Opcionales: piparras y morcilla» son todos; «sal, vino (opcional)», solo el vino. */
function isOptional(line: string, name: string, isAlone: boolean): boolean {
  // «Azúcar (y más para cubrir, opcional)»: lo es ese más.
  const text = line.replace(/\((?:y )?(?:un poco |algo )?más [^()]*\)/giu, " ");
  if (!OPTIONAL.test(text)) return false;
  if (isAlone || /^\P{L}*opcional/iu.test(text)) return true;
  return text
    .split(/[,;](?![^(]*\))/)
    .some((entry) => OPTIONAL.test(entry) && normalizeName(entry).includes(normalizeName(name)));
}

type Amount = { quantity: number | null; unit: UnitType | null };

/**
 * Entre lo que dice la línea y lo que dice su paréntesis, «1 taza (200 g)», «1 pechuga
 * (300 g)»: lo que se pesó gana a lo que se midió a ojo y, si no, lo que esté en la misma
 * medida que el producto de la despensa.
 */
function pickAmount(
  said: Amount,
  weighed: Amount | null,
  isMeasured: boolean,
  product: CatalogProduct | undefined,
): Amount {
  if (!weighed) return said;
  if (said.quantity === null || isMeasured) return weighed;
  if (!product) return said;
  const family = unitFamily(product.defaultUnit);
  const fits = ({ unit }: Amount) => unitFamily(unit ?? "ud") === family;
  return !fits(said) && fits(weighed) ? weighed : said;
}

export const capitalize = (name: string) => name.charAt(0).toUpperCase() + name.slice(1);
export const uncapitalize = (name: string) => name.charAt(0).toLowerCase() + name.slice(1);

/** Casi siempre es un ingrediente; «sal y pimienta» son dos, y una línea en blanco, cero. */
export function readIngredientLine(
  line: string,
  catalog: CatalogProduct[],
): PastedIngredient[] {
  const raw = line
    .replace(/\p{Cf}/gu, "")
    .replace(/\.{3,}|…/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    // «1 - 2 cebollas» no empieza por el número de una lista.
    .replace(AMOUNT, (match, low: string, high?: string) =>
      high && isRange(valueOf(low), valueOf(high)) ? match.replace(/\s?[-–—]\s?/, "-") : match,
    )
    .replace(BULLET, "");
  if (!/\p{L}/u.test(raw)) return [];

  const asides: string[] = [];
  let text = /\p{Ll}/u.test(raw) ? raw : raw.toLowerCase();
  while (/\([^()]*\)/.test(text)) {
    text = text.replace(/\s?\(([^()]*)\)/g, (_, aside: string) => {
      asides.push(aside);
      return " ";
    });
  }
  text = tidy(
    text
      .replace(LEAD, "")
      // «200 g de huevos —el peso es sin cáscara—».
      .replace(/\s[—–](?=\p{L})[^—–]*(?:[—–]|$)/gu, " ")
      .replace(/[,-]?\s?opcional(?:es|mente)?(?!\p{L})/giu, " "),
  )
    .replace(LABEL, "$1, ")
    .replace(COLON_NOTE, (match, measured: string, note: string) =>
      soundsLikeProduct(note) ? match : measured,
    );
  const said = tidy(text.replace(NO_AMOUNT, " "));

  text = text
    .replace(PART_LAST, (_, name: string, part: string) => `${part} de ${uncapitalize(name)}`)
    .replace(PART_WITHOUT_DE, "$1 de ")
    .replace(WHOLE_FRUIT, "")
    // «2 cucharadas de aceite y 1 de vinagre».
    .replace(
      re(`(${NUMBER}\\s?(${MEASURE}|${UNIT_WORD})\\sde\\s[^,]+?\\s(?:y|,)\\s)(${NUMBER})\\sde\\s`),
      "$1$3 $2 de ",
    )
    .replace(re(`^(?=(?:${MEASURE})\\s(?:de|y)\\s)`, "iu"), "1 ");
  const isMeasured = re(`(?<!\\p{L})(?:${MEASURE})(?!\\p{L})`, "iu").test(text);
  text = tidy(withPlainAmounts(text));
  const each = parseAmount(EACH.exec(text)?.[1] ?? "");
  text = tidy(text.replace(EACH, " ")).replace(WEIGHT_LAST, (_, weight: string) => {
    asides.push(weight);
    return "";
  });

  // El que ya tienes con ese nombre, aunque lleve un «picada»: «Champiñón laminado».
  const pieces = findInCatalog(parseQuantityFromText(text).name, catalog)
    ? [text]
    : splitEntries(
        // «Sal de mar y pimienta»: que la primera no se conozca no las hace una.
        withoutNotes(text).replace(/^(sal(?!\p{L})[^,]*?) y (?=pimienta)/iu, "$1, "),
        catalog,
      );

  const aside = asides.map((note) => parseAmount(tidy(withPlainAmounts(note)))).find(Boolean);
  const weighed = ({ quantity }: Amount): Amount | null => {
    if (!isAlone) return null;
    if (!each?.quantity) return aside ?? null;
    return { quantity: each.quantity * (quantity ?? 1), unit: each.unit };
  };

  // Lo que ponía de cada uno. Un paréntesis no se sabe de cuál es: entonces, la línea.
  const originals = splitEntries(said, catalog);
  const isPaired =
    originals.length === pieces.length &&
    asides.every((note) => /^\s*opcional\s*$/iu.test(note));
  const isAlone = pieces.length === 1;

  return pieces.flatMap((piece, i) => {
    const parsed = parseQuantityFromText(piece);
    const { product, isWhole } = productFor(parsed.name, catalog);
    const { quantity, unit } = pickAmount(parsed, weighed(parsed), isMeasured, product);
    const amount = quantity === null ? null : sanitizeQuantity(quantity);
    const name = trimIngredientName(
      isWhole && product ? product.name : capitalize(parsed.name),
    );
    if (!/\p{L}/u.test(name)) return [];
    const isKept =
      isPaired &&
      piece === plainCounts(originals[i]) &&
      (!isWhole || numberVariants(normalizeName(parsed.name)).includes(normalizeName(name)));
    // Dos dientes no son dos ajos, ni «3 de harina» tres paquetes: van sin unidad, y así
    // no se descuentan ni se cobran.
    const isLoose =
      (unit === null || unit === "ud") &&
      (IS_PART.test(name) || (unit === null && /^\d+ de /.test(piece)));
    return {
      name,
      quantity: amount,
      unit: amount === null || isLoose ? null : (unit ?? "ud"),
      optional: isOptional(raw, parsed.name, isAlone),
      productId: product?.id ?? null,
      source: isKept ? null : isPaired && !isAlone ? originals[i] : raw,
    };
  });
}

/** Los números de una línea sin medidas ni intervalos: ahí no se pierde nada. */
const plainCounts = (text: string) =>
  text
    .replace(THOUSANDS, "$1$2")
    .replace(re(`(?<![\\p{L}\\d.,/-])(?:${RATIO}|${GLYPH}|medi[oa](?=\\s))`), (n) =>
      formatQuantityValue(valueOf(n)),
    );
