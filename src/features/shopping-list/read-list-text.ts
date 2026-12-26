import { guessAisle } from "@/features/categories/guess-aisle";
import { normalizeName, numberVariants } from "@/lib/normalize";
import {
  CONTAINER,
  isAmount,
  parseAmount,
  type ParsedItem,
} from "@/lib/parse-quantity";
import { guessProductIcon } from "@/lib/product-icons/guess";
import { LIST_TITLE } from "./list-text";
import type { CatalogProduct } from "./queries";
import { readListEntry } from "./quick-add";

/**
 * Lee varias cosas de una vez: «leche, pan y huevos» escrito en el campo, o la lista
 * que te han mandado por WhatsApp.
 *
 * Quien la escribió no pensaba en una app, así que hay que adivinar, y los dos fallos
 * no cuestan lo mismo: si «leche y pan» se queda en una línea, en el súper se lee
 * igual; si «croquetas de jamón y queso» se parte, se compra un queso de más. Por eso
 * una «y» suelta solo separa cuando lo de delante ya es un producto sin ella. Lo fija
 * `check:lista`.
 */

/** Lo que va entre comas. No separan la de «1,5 kg» ni las de un paréntesis. */
const CHUNK = /(?:\([^()]*\)|\d,(?=\d)|[^,;])+/g;

/** También en catalán y en gallego. */
const AND = /\s(?:y|e|i|&|\+)\s/i;

/** Tras la coma se sigue hablando de lo mismo: «leche, sin lactosa», «queso, si hay». */
const SAME_THING =
  /^(?:sin|con|de|del|para|en|al?|o|que|pero|si|no|mejor|tipo|marca)\s/i;

/** «Compra leche», «no queda pan», «y huevos»: lo que va delante de la cosa. */
const LEAD_IN =
  /^(?:hola|porfa|por favor|puedes|hay que|tambi[eé]n|m[aá]s|ah|y|e|(?:nos |me )?(?:hacen? falta|faltan?)|necesit(?:o|amos)|compr(?:a|ar)|tra(?:e|er)|coger?|no (?:hay|quedan?)|se han? acabado|acu[eé]rdate del?|no te olvides del?)(?:[\s,!]+|$)/i;

const ARTICLE = /^(?:el|la|los|las|un poco de|algo de)\s/i;

/** Lo que pone WhatsApp delante de un mensaje copiado: la hora y quién lo dice. */
const SENDER =
  /^\[?[\d:/.,\sapm]*\d:\d\d[\d:/.,\sapm]*(?:\]|\s-)\s[^:]+:\s/i;

/** La viñeta, el número o la casilla de una lista, y el dibujo que la sigue. */
export const BULLET =
  /^(?:(?:[-–—•·*+●○■□▢◦‣✓☐]|\[[ x]?\]|\d{1,2}\s?[.)-](?!\d)|\d\ufe0f?\u20e3)\s*)+/i;
const LEADING = /^[\p{Extended_Pictographic}\p{Emoji_Modifier}\ufe0f\s¿¡]+/u;

/** Lo que sobra detrás: un punto, un corazón, un «porfa», la «y» de seguir escribiendo. */
const TRAILING =
  /(?:[\p{Extended_Pictographic}\p{Emoji_Modifier}\ufe0f\s.,;:!?…]|\s(?:y|porf[ai]|por favor|gracias))+$/iu;

/** Con lo que un nombre dice de qué es algo. */
const OF = /^(?:de|del|con|al?|en|para|sabor)$/;

/** ¿Suena a algo que se compra? Lo sabe el diccionario de los dibujos y los pasillos. */
const soundsLikeProduct = (text: string) =>
  guessProductIcon(text) !== null || guessAisle(text) !== null;

/** Lo que se sabe de un nombre con el catálogo del hogar y ese diccionario. */
function vocabulary(catalog: CatalogProduct[]) {
  const names = catalog.map((p) => ` ${p.normalizedName} `);
  // Los dos primeros no tienen ningún producto en un hogar recién creado.
  const aisles = ["Otros", "Mascotas", ...catalog.map((p) => p.categoryName ?? "")]
    .map(normalizeName);

  /** Un producto o el principio de uno: «aceite de oliva», por el virgen extra. */
  const startsProduct = (name: string) => {
    const variants = numberVariants(normalizeName(name));
    return names.some((n) => variants.some((v) => n.startsWith(` ${v} `)));
  };
  const isWord = (word: string) =>
    soundsLikeProduct(word) || startsProduct(word);
  const isProduct = (name: string) =>
    startsProduct(name) || (!name.includes(" ") && soundsLikeProduct(name));
  /** «Una bolsa de naranjas» suena a naranjas. */
  const wordsOf = (name: string) =>
    normalizeName(name).replace(CONTAINER, "").split(" ");

  return {
    isProduct,
    /** «Leche desnatada» y «barra de pan»; «desnatada» y «La Casera», no. */
    startsLikeOne: (name: string) => isWord(wordsOf(name)[0]),
    /**
     * Uno al que no le falta nada: «leche desnatada» sí, pero «pizza jamón» puede
     * seguir con «y queso», y «zumo de piña», con «y coco».
     */
    isComplete: (name: string) => {
      const [first, ...rest] = wordsOf(name);
      return (
        isProduct([first, ...rest].join(" ")) ||
        (isWord(first) && !rest.some((word) => OF.test(word) || isWord(word)))
      );
    },
    /** «Canónigos y rúcula», si en casa los tienes de Florette. También a medio escribir. */
    isPartOfName: (name: string) => {
      const wanted = ` ${normalizeName(name)}`;
      return names.some((n) => n.includes(wanted));
    },
    isAisle: (name: string) =>
      numberVariants(normalizeName(name)).some((v) => aisles.includes(v)),
  };
}

/**
 * «Enviar» (`list-text.ts`) escribe la cantidad de dos maneras: «Huevos, 2 packs = 20
 * ud», «Peras, 3 ud ≈ 600 g». Se queda la que vale en cualquier casa: del pack, lo que
 * trae, que aquí puede ser de otro tamaño.
 */
function withoutEquivalence(line: string): string {
  const match = /^(.+, )(?:(\S+ ud) [=≈] .+|\S+ packs? = (.+))$/.exec(line);
  return match ? match[1] + (match[2] ?? match[3]) : line;
}

/** Lo escrito en una línea, cosa por cosa. */
export function splitEntries(
  text: string,
  catalog: CatalogProduct[],
): string[] {
  const { isProduct, startsLikeOne, isComplete, isPartOfName, isAisle } =
    vocabulary(catalog);
  const nameOf = (piece: string) => readListEntry(piece, catalog).name;

  const clean = (piece: string): string => {
    let name = piece.replace(LEADING, "").replace(TRAILING, "");
    while (LEAD_IN.test(name)) name = name.replace(LEAD_IN, "");
    const bare = name.replace(ARTICLE, "");
    // «La leche» es leche, pero «La Casera» se llama así.
    return startsLikeOne(bare) ? bare : name;
  };

  /** @param closes Es el final de una enumeración, y ahí la «y» suele separar. */
  const splitAnd = (piece: string, closes: boolean): string[] => {
    const and = AND.exec(piece);
    if (!and || isPartOfName(nameOf(piece))) return [piece];
    const before = piece.slice(0, and.index);
    const after = clean(piece.slice(and.index + and[0].length));
    // «Bolsas de 30 y 50 litros», «agua con gas y sin gas».
    if (parseAmount(after) || SAME_THING.test(after)) return [piece];
    const first = nameOf(clean(before));
    const next = nameOf(after);
    // «… y 2 aguas»: lo que trae su cantidad delante es otra cosa.
    const isCounted = !after.startsWith(next);
    // «Leche entera y desnatada»: una palabra que sola no es ningún producto.
    const isTrait =
      first.includes(" ") && !next.includes(" ") && !startsLikeOne(next);
    const separates =
      isCounted || ((closes || isComplete(first)) && !isTrait);
    return separates ? [before, ...splitAnd(after, false)] : [piece];
  };

  const line = withoutEquivalence(
    text
      .replace(/\p{Cf}/gu, "")
      .replace(/\s+/g, " ")
      .trim()
      .replace(SENDER, "")
      .replace(BULLET, ""),
  );
  if (!/[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(line)) return [];
  if (isPartOfName(line)) return [line];

  // «Para la cena: pan, jamón», «Fruta: peras y uvas».
  const [, title, rest] = /^([^:,;]+): (.+)$/.exec(line) ?? [];
  const hasTitle =
    rest && !isAmount(rest) && (!isProduct(title) || isAisle(title));

  const pieces: string[] = [];
  for (const chunk of (hasTitle ? rest : line).match(CHUNK) ?? []) {
    const piece = chunk.trim();
    const previous = pieces.at(-1);
    if (previous && isAmount(piece)) {
      pieces[pieces.length - 1] = `${previous}, ${piece}`;
    } else if (previous && SAME_THING.test(piece) && !LEAD_IN.test(piece)) {
      pieces[pieces.length - 1] = `${previous} ${piece}`;
    } else if (piece) {
      pieces.push(piece);
    }
  }
  const entries = pieces
    .flatMap((piece, i) => splitAnd(piece, i > 0 && i === pieces.length - 1))
    .map(clean)
    .filter(Boolean);
  // «Hola» o un emoji solos también se pueden apuntar.
  return entries.length > 0 ? entries : [line];
}

/** Una de las cosas pegadas. */
export type PastedEntry = ParsedItem & {
  /** Puede que no haya que comprarla: un saludo, un recado, algo ya tachado. */
  doubtful: boolean;
};

/** Lo que no es ninguna cosa: «Fruta:», «Lista de la compra» o el «Ana, [fecha]» de Telegram. */
const HEADING =
  /:$|, \[[\d/.:, ]+\]$|^\P{L}*(?:lista(?!\p{L})[^:,]*|(?:la )?compra)$/iu;

const GREETING =
  /^(?:hola|buen[oa]s|(?:muchas )?gracias|besos|un beso|ok|vale)(?!\p{L})/iu;

/** A partir de cuántas palabras lo que no suena a producto es una frase. */
const SENTENCE_WORDS = 5;

/** Las cosas que se leen de una vez: una compra grande son sesenta. */
export const MAX_PASTED = 100;

/** Lo que cabe en un campo donde se escriben varias: unas cuarenta con sus comas. */
export const MAX_TYPED = 500;

/** Lo pegado, cosa por cosa. Los títulos no salen. */
export function readPastedList(
  text: string,
  catalog: CatalogProduct[],
): { entries: PastedEntry[]; isCut: boolean } {
  const { isProduct, isAisle } = vocabulary(catalog);
  const unknown = (name: string) => !isProduct(name) && !soundsLikeProduct(name);

  const lines = text
    .replace(/\p{Cf}/gu, "")
    .split(/[\r\n]+/)
    .map((line) =>
      line
        .replace(SENDER, "")
        .trim()
        // ~Tachado~, *negrita* y _cursiva_: WhatsApp los copia con sus signos.
        .replace(/^(\P{L}*)~(.+)~$/u, "$1[x] $2")
        .replace(/(^|\s)([*_])(\S(?:.*?\S)?)\2/g, "$1$3"),
    )
    .filter((line) => /[\p{L}\p{N}]/u.test(line));
  const bulleted = lines.some((line) => BULLET.test(line));
  const hasAisles = bulleted || lines.includes(LIST_TITLE);

  const entries: PastedEntry[] = [];
  for (const line of lines) {
    if (entries.length > MAX_PASTED) break;
    const isItem = BULLET.test(line);
    const isTitle =
      HEADING.test(line) ||
      (hasAisles && !isItem && isAisle(line.replace(LEADING, "")));
    if (isTitle) continue;

    const done = /^\P{L}*(?:\[x\]|☑)/iu.test(line);
    const greets = GREETING.test(line) && unknown(line);
    for (const piece of greets ? [line] : splitEntries(line, catalog)) {
      const amount = parseAmount(piece);
      const previous = entries.at(-1);
      if (amount && previous?.quantity === null) {
        previous.quantity = amount.quantity;
        previous.unit = amount.unit;
        continue;
      }
      const entry = readListEntry(piece, catalog);
      const isNote =
        GREETING.test(piece) ||
        (!isItem &&
          (bulleted || piece.split(" ").length >= SENTENCE_WORDS));
      entries.push({
        ...entry,
        doubtful: done || (isNote && unknown(entry.name)),
      });
    }
  }
  return {
    entries: entries.slice(0, MAX_PASTED),
    isCut: entries.length > MAX_PASTED,
  };
}
