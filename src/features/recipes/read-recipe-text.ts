import type { CatalogProduct } from "@/features/shopping-list/queries";
import { isAmount } from "@/lib/parse-quantity";
import { cleanStepText } from "./ai-draft";
import { MAX_RECIPE_STEP_LENGTH } from "./limits";
import {
  capitalize,
  entriesIn,
  ENTRY_END,
  isUnmeasured,
  NUMBER,
  PART,
  re,
  readIngredientLine,
  SECTION,
  tidy,
  uncapitalize,
  valueOf,
  WHOLE_FRUIT,
  withPlainAmounts,
  type PastedIngredient,
} from "./read-ingredient-line";

/**
 * Lee una receta copiada de una web, de un mensaje o de unas notas: solo la lista de
 * ingredientes, o entera, con su título, sus raciones y su preparación. Lo fija
 * `npm run check:receta-pegada`.
 *
 * De la lista en adelante no se tira nada que no sea un rótulo, un pie de foto o un dato
 * de la ficha («Dificultad: fácil»): va a los ingredientes o a los pasos. Una línea en el
 * sitio equivocado se ve al revisar; una que desaparece, no.
 */

export type PastedRecipe = {
  /** ¿Dice dónde empiezan los ingredientes? */
  isLabelled: boolean;
  title: string | null;
  /** Para cuántos son las cantidades, si lo dice. */
  servings: number | null;
  ingredients: PastedIngredient[];
  steps: string[];
};

/** Las partes de una receta, tal como venían escritas. */
export type RecipeParts = {
  title: string | null;
  servings: number | null;
  ingredients: string[];
  steps: string[];
};

const INGREDIENTS = "(?:los )?ingredientes";
const STEPS =
  "(?:preparaci[oó]n|elaboraci[oó]n|(?:la receta,? |el )?paso a paso|procedimiento|instrucciones|m[eé]todo|realizaci[oó]n|pasos|(?:modo|forma|manera) de (?:prepar|hac|elabor|cocin)\\p{L}*|c[oó]mo (?:se )?(?:prepar|hac|elabor|cocin)\\p{L}*(?! que ))";
/** Lo que una web pone alrededor y no es ni un ingrediente ni un paso. */
const OTHERS =
  "(?:utensilios|al[eé]rgenos|(?:informaci[oó]n|valor(?:es)?|tabla) nutricional(?:es)?|introducci[oó]n|libro (?:de procedencia|recomendado)|comentarios|etiquetas)";

type Part = "intro" | "ingredients" | "steps" | "others";
/** «Los ingredientes secos se mezclan en un bol» no es ningún rótulo. */
const NOT_A_HEADING =
  "(?!(?: \\p{L}+){0,2} (?:se|deben|tienen|han|van|son|est[aá]n) [^:]*$)";
const HEADINGS: [Part, RegExp][] = [
  ["ingredients", re(`^\\P{L}*${INGREDIENTS}(?!\\p{L})${NOT_A_HEADING}(.*)$`, "iu")],
  ["steps", re(`^\\P{L}*${STEPS}(?!\\p{L})(.*)$`, "iu")],
  ["others", re(`^\\P{L}*${OTHERS}(?!\\p{L})(.*)$`, "iu")],
];

/** El rótulo dentro de un mensaje de un tirón: «… y sal. Preparación: pelar las…». */
const INLINE_HEADING = re(
  `([.,;:!)–—-]*) (?=(?:${INGREDIENTS}|${STEPS})(?: [^.:\\n]{0,40})?:)`,
);

const PEOPLE =
  "(?:personas?|comensales|raci[oó]n(?:es)?|rac\\.|porci[oó]n(?:es)?|pax)";
const SERVINGS = re(
  `(?:(?:para|rinde|de) )?(?:un[oa]s )?(${NUMBER})(?:\\s?(?:[-–—/]|a|o)\\s?${NUMBER})?\\s?${PEOPLE}(?!\\p{L})` +
    // «Preparación: 15 minutos» también acaba en «ración».
    // «Raciones: 4», pero no «personas 10 min» ni «por ración: 47 g».
    `|(?<!\\p{L})${PEOPLE}\\s?:?\\s?(\\d+)(?![\\d.,]*\\s?(?:\\d|%|['’]|(?:m|min|mins|minutos?|h|horas?|g|gr|kg|ml|kcal|cal)(?!\\p{L})))(?:\\s?[-–—]\\s?\\d+)?` +
    "|(?<=ingredientes.*)para (\\d+)(?=\\s*(?:[):.]|$))",
  "iu",
);

const MINUTES = "\\d+\\s*(?:m|min|mins|minutos?|['’])(?!\\p{L})";
const DURATION = `(?:\\d+:\\d\\d(?::\\d\\d)?|\\d+\\s*(?:h|horas?)(?!\\p{L})(?:\\s*(?:y\\s)?${MINUTES})?|${MINUTES})`;
const LEVEL = "(?:muy )?(?:f[aá]cil|dif[ií]cil|baj[oa]|medi[oa]|alt[oa])(?!\\p{L})";
/** La ficha de la receta, que no es nada que se cocine. */
const FACT =
  "(?:tiempo|duraci[oó]n|dificultad|coste|calor[ií]as|cocci[oó]n|cocinado|horneado|reposo|total)";
/** «Preparación» es un dato con sus minutos al lado y, sin ellos, el rótulo de los pasos. */
const TIMED = "(?:preparaci[oó]n|elaboraci[oó]n)";
/** «Tiempo: 40 min», «Dificultad: fácil», «35 minutos». */
export const IS_FACT = re(
  `^\\P{L}*(?:${FACT}(?!\\p{L})[^:\\d]{0,30}:?\\s*(?:${DURATION}|${LEVEL})?|${TIMED}:?\\s*${DURATION}|${DURATION}|${LEVEL})\\P{L}*$`,
  "iu",
);
/** Delante de los pasos basta con cómo empieza: «Tiempo de horno: una hora larga». */
const STARTS_AS_FACT = re(`^\\P{L}*${FACT}(?!\\p{L})[^:]{0,30}:`, "iu");
/** Muchas webs ponen el dato en una línea y su valor en la siguiente. */
const SPLIT_FACT = re(
  `^([^\\p{L}\\n]*(?:${FACT}[^:\\d\\n]{0,30}|${PEOPLE})):?\\n(${DURATION}|${LEVEL}|\\d+)$|^([^\\p{L}\\n]*${TIMED}):?\\n(${DURATION})$`,
  "gimu",
);

/** «Para la masa», «Topping:»: el apartado en su línea, que no es ningún ingrediente. */
const SUBHEADING = re(`^\\P{L}*(?:[^\\d,:]+:|${SECTION})$`, "iu");

const VERB =
  "(?:pel|cort|pi[cq]u?|troce|lav|escurr|bat|mezcl|añad|agreg|incorpor|(?:pre)?cali?ent|horne|h[ei]e?rv|coc|cocin|cuec|cocem|sofr[ií]?|fr[eií]|dor|salte|rehog|sirv|serv|dej|retir|remuev|remov|reserv|prepar|tap|cubr|vi?ert|ech|introdu[cz]c?|sa[cq]u?|met|amas|estir|rellen|decor|espolvore|salpim[ei]e?nt|sazon|aliñ|tritur|licu|derr[ei]i?t|fund|engras|unt|mont|enfr[ií]|repos|congel|colo[cq]u?|dis[ou]e?lv|integr|limpi|marin|adob|as|part|rall|exprim|emplat|empan|reboz|form|volt[eé]|bañ|tu?[eo]st|hidrat|remoj|roc|comi?en[zc]|empi?e[zc]|hac|ha[gz]|pon|pong|elabor)";
/**
 * Una frase que cuenta qué hacer: «Pelamos las patatas», «En una sartén…». Es como se
 * sabe que han empezado los pasos cuando la receta no lo dice. Al verbo en imperativo le
 * pide lo que sigue, que «Mezcla de especias» y «Tapa de ternera» son ingredientes.
 */
const INSTRUCTION = re(
  `^\\P{L}*(?:${VERB}(?:[aeií]r|[aeí]mos|imos|[aei]remos)(?:l[aeo]s?|se)?(?!\\p{L})` +
    `|${VERB}(?:[aei]d|[ae]s?|[ae]n|o|)(?:l[aeo]s?)?(?:,| (?:el|las?|los|una?|unos|unas|en|con|al?|tod[oa]s?|bien|durante|hasta|muy|aparte|primero|y|sobre|por|cada|que|\\d+)(?!\\p{L}))` +
    "|(?:se|dar(?:l[ae]s?)?|damos|dal[ae]s?|cuando|mientras|a continuaci[oó]n|despu[eé]s|luego|primero|una vez|por [uú]ltimo|finalmente|ahora|entonces|para (?:ello|empezar|comenzar|terminar|acabar|finalizar)|en \\p{L}+ lugar|en (?:una?|el|la|otr[oa])|con (?:el|la|ayuda)|tras|los ingredientes(?: \\p{L}+)? se),? )",
  "iu",
);
/** Sin cantidad delante, un trozo tan largo no es un ingrediente. */
const SENTENCE_WORDS = 12;
const SENTENCE_END = /(?<=[.!])\s+(?=\p{Lu}|\d+[.)]\s)/u;

export function isInstruction(line: string): boolean {
  if (INSTRUCTION.test(line)) return true;
  if (/^\P{L}*\d/u.test(line)) return false;
  const chunks = line.replace(/\([^()]*\)/g, " ").split(/[,;:]/);
  return chunks.some((chunk) => tidy(chunk).split(" ").length >= SENTENCE_WORDS);
}

/** ¿Hay alguna frase que diga qué hacer? Que sea larga aquí no basta. */
export const tellsWhatToDo = (text: string) =>
  text.split(SENTENCE_END).some((sentence) => INSTRUCTION.test(sentence));

/** «… y 1 sobre de levadura. Se mezcla todo y al horno»: la lista y los pasos. */
function splitAtInstruction(line: string): string[] {
  const sentences = line.split(SENTENCE_END);
  const start = sentences.findIndex(isInstruction);
  return start > 0
    ? [sentences.slice(0, start).join(" "), sentences.slice(start).join(" ")]
    : [line];
}

export function linesOf(text: string): string[] {
  return text
    .replace(/\p{Cf}/gu, "")
    .replace(INLINE_HEADING, (match, stop: string, at: number, whole: string) => {
      // «Mezcla todos los ingredientes: …» no es ningún rótulo, ni «Tiempo de Preparación:».
      const isHeading =
        stop ||
        (/^\p{Lu}/u.test(whole.slice(at + 1)) &&
          !/(?:^|\s)\p{Ll}{1,3}$/u.test(whole.slice(0, at)));
      return isHeading ? "\n" : match;
    })
    .split(/[\r\n]+/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => /[\p{L}\p{N}]/u.test(line))
    .join("\n")
    .replace(SPLIT_FACT, (_, fact, value, timed, minutes) =>
      `${fact ?? timed}: ${value ?? minutes}`.replace(/\s+/g, " "),
    )
    .split("\n");
}

/** El apartado que abre una línea y lo que trae detrás: «Ingredientes: 4 huevos y sal». */
export function headingOf(line: string): { part: Part; content: string } | null {
  for (const [part, heading] of HEADINGS) {
    const rest = heading.exec(line)?.[1].replace(SERVINGS, " ").trim();
    if (rest === undefined) continue;
    const [, label, after] = /^([^:]*):(.*)$/.exec(rest) ?? ["", rest, ""];
    // «Preparación Pelamos las patatas…», que ha perdido el salto de línea.
    const isContent =
      /^\P{L}*\d/u.test(label) || (part === "steps" && isInstruction(label));
    const content = (isContent ? rest : after).trim();
    // «Paso a paso: cómo preparar arroz con leche» es todo rótulo.
    return { part, content: HEADING_AGAIN.test(content) ? "" : content };
  }
  return null;
}
const HEADING_AGAIN = re(`^\\P{L}*${STEPS}(?!\\p{L})[^.]{0,80}$`, "iu");

/** De lo que casi nunca se dice cuánto: «sal», «huevo para pintar». */
const SELDOM_MEASURED = /^(?:sal|pimienta|aceite)(?!\p{L})| para \p{L}+r$/iu;

/** «250 g», «2 dientes», «al gusto»: la cantidad, sin decir de qué. */
const isBareAmount = (line: string) =>
  isUnmeasured(line) ||
  isAmount(withPlainAmounts(line)) ||
  re(`^${NUMBER}\\s(?:${PART}|sobres?)$`, "iu").test(line);

/** Hay webs que ponen la cantidad en una línea y el ingrediente en otra. */
function joinAmounts(lines: string[]): string[] {
  const read = lines.map((line) => ({
    text: isUnmeasured(line) ? "" : line,
    isBare: isBareAmount(line),
  }));

  // Dos nombres seguidos: uno va sin cantidad, y desde ahí la página puede ponerlas al
  // revés que antes (la masa de una manera y el relleno de otra).
  const runs: (typeof read)[] = [];
  read.forEach((line, i) => {
    if (i === 0 || (!line.isBare && !read[i - 1].isBare)) runs.push([]);
    runs.at(-1)!.push(line);
  });
  return runs.flatMap((run) => {
    const [first, last] = [run[0], run[run.length - 1]];
    // Con un nombre en cada punta le falta a uno de los dos, y puede ser cualquiera.
    const goesFirst =
      !last.isBare &&
      (read[0].isBare ||
        (SELDOM_MEASURED.test(first.text) && !SELDOM_MEASURED.test(last.text)));
    const joined: string[] = [];
    run.forEach(({ text, isBare }, i) => {
      const previous = joined.at(-1);
      const completes =
        i > 0 && run[i - 1].isBare === goesFirst && isBare !== goesFirst;
      if (previous === undefined || !completes) joined.push(text);
      // «1 lámina» y «Hojaldre» son una lámina de hojaldre.
      else if (goesFirst && /\p{L}/u.test(previous) && !/^de /i.test(text)) {
        joined[joined.length - 1] = `${previous} de ${uncapitalize(text)}`;
      } else joined[joined.length - 1] = `${previous} ${text}`;
    });
    return joined;
  });
}

/**
 * Sin lo que sale dos veces sin decir más: la sal de la masa y la del relleno, o el zumo
 * y la ralladura del mismo limón. Lo que lleva cantidad no se suma: 100 g de harina para
 * la masa y 20 para la crema son dos datos, y los pasos hablan de cada uno.
 */
function withoutRepeats(ingredients: PastedIngredient[]): PastedIngredient[] {
  const kept: PastedIngredient[] = [];
  const isFruit = ({ source }: PastedIngredient) => WHOLE_FRUIT.test(source ?? "");
  for (const ingredient of ingredients) {
    const twin = kept.find(({ name }) => name === ingredient.name);
    if (twin && twin.quantity === null && ingredient.quantity === null) continue;
    if (twin && isFruit(twin) && isFruit(ingredient)) {
      twin.quantity = Math.max(twin.quantity ?? 0, ingredient.quantity ?? 0);
      twin.source = `${twin.source}; ${ingredient.source}`;
      continue;
    }
    kept.push({ ...ingredient });
  }
  return kept;
}

/** «1», «Paso 1»: el número en su propia línea. */
const STEP_NUMBER = /^\P{L}*(?:paso )?\d{1,2}\P{L}*$/iu;
/** «Sirve los crepes | Hogarmania», «Foto: Ana»: el pie de una foto. */
export const CAPTION = /^(?:[^.|]+ \| [^.|]+|fotos?:.*)$/i;
const TIPS = /^(?:notas?|consejos?|trucos?)(?: y (?:consejos|trucos))?$/i;

/** El que no se podría guardar de largo, en varios, sin partir ninguna frase. */
export function splitLongStep(step: string): string[] {
  if (step.length <= MAX_RECIPE_STEP_LENGTH) return [step];
  const parts: string[] = [];
  for (const sentence of step.split(SENTENCE_END)) {
    const whole = parts.length > 0 ? `${parts[parts.length - 1]} ${sentence}` : "";
    if (whole && whole.length <= MAX_RECIPE_STEP_LENGTH) parts[parts.length - 1] = whole;
    else parts.push(sentence);
  }
  return parts;
}

function readSteps(lines: string[]): string[] {
  const steps: string[] = [];
  // Si el número va aparte, el paso es todo lo que hay hasta el siguiente.
  let isNumbered = lines.filter((line) => STEP_NUMBER.test(line)).length > 1;
  let isNew = true;
  // «Para la masa:» va con el paso que lo sigue.
  let label = "";
  for (const line of lines) {
    if (CAPTION.test(line)) continue;
    if (STEP_NUMBER.test(line)) {
      isNew = true;
      continue;
    }
    // «… hasta que esté lista.Coloca la masa»: hay webs que se comen el espacio.
    const step = cleanStepText(line.replace(/(?<=\p{Ll}{2}[.!?])(?=\p{Lu}[\p{Ll}\s])/gu, " "));
    if (!step) continue;
    if (TIPS.test(step)) isNumbered = false;
    if (TIPS.test(step) || /^[^.]{1,60}:$/.test(step)) {
      label += `${step.replace(/:$/, "")}: `;
      continue;
    }
    const last = steps.at(-1);
    const whole = `${last}${/[.:!?]$/.test(last ?? "") ? "" : "."} ${step}`;
    if (last && isNumbered && !isNew && !label && whole.length <= MAX_RECIPE_STEP_LENGTH) {
      steps[steps.length - 1] = whole;
    } else {
      steps.push(label + step);
    }
    label = "";
    isNew = false;
  }
  if (label) steps.push(label.trim());
  // De un tirón, cada frase es un paso.
  const all = steps.length === 1 ? steps[0].split(SENTENCE_END).map(cleanStepText) : steps;
  return all.flatMap(splitLongStep).map(capitalize);
}

export function servingsIn(line: string): number | null {
  const match = SERVINGS.exec(line);
  const servings = match && Math.floor(valueOf(match[1] ?? match[2] ?? match[3]));
  return servings && servings <= 99 ? servings : null;
}
const withoutServings = (line: string) =>
  tidy(line.replace(SERVINGS, " ").replace(/\(\s*\)/g, " "));
export const isOnlyServings = (line: string) => !/\p{L}/u.test(withoutServings(line));

/** «Receta de tortilla de patatas para 4 personas» → «Tortilla de patatas». */
function readTitle(line: string | null): string | null {
  const text = (line ?? "").replace(/^\P{L}*(?:receta (?:de|para) )?/iu, "");
  const title = withoutServings(/\p{Ll}/u.test(text) ? text : text.toLowerCase());
  // Más largo, o acabado en punto, es el principio de un artículo.
  if (!title || title.length > 100 || text.endsWith(".")) return null;
  return capitalize(title);
}

/**
 * ¿Es un título la primera línea, si nada dice dónde empieza la lista? Lo es si acaba en
 * dos puntos, si dice para cuántos o si está separada de lo demás, que va seguido.
 */
function startsWithTitle(text: string, first: string): boolean {
  const isApart = /^\s*[^\d\n,]+\n\s*\n[^\n]+\n[^\n]/.test(text.replace(/\r/g, ""));
  const isLabel = /^(?!para )[^\d,]+:$/i.test(first);
  return (isApart || isLabel || servingsIn(first) !== null) && !isOnlyServings(first);
}

/** Y si se pega donde va el nombre, basta con que no parezca parte de la lista. */
const couldBeName = (first: string, second = "") =>
  !re(`[\\d½¼¾⅓⅔]|^\\P{L}*${NUMBER}`, "iu").test(first) &&
  !SUBHEADING.test(first) &&
  !SELDOM_MEASURED.test(first) &&
  // «Harina» y, debajo, «250 g».
  !isBareAmount(second);

/** Una línea con una cantidad delante: ya es la lista, y no el índice de la página. */
const isMeasured = (line: string) => /^\P{L}*[\d½¼¾⅓⅔]/u.test(line);

/** @param isInName Se ha pegado en el campo del nombre, que estaba vacío. */
export function readRecipeText(
  text: string,
  catalog: CatalogProduct[],
  isInName = false,
): PastedRecipe {
  const all = linesOf(text);
  const headings = all
    .filter((line) => !IS_FACT.test(line))
    .map((line) => headingOf(line)?.part);
  const hasIngredients = headings.includes("ingredients");
  // «Cómo hacer gazpacho» antes de los ingredientes es el título.
  const hasSteps = headings.lastIndexOf("steps") > headings.indexOf("ingredients");
  const lines = hasSteps ? all : all.flatMap(splitAtInstruction);
  const found: Record<Part, string[]> = {
    intro: [],
    ingredients: [],
    steps: [],
    others: [],
  };
  const hasTitle =
    startsWithTitle(text, all[0]) || (isInName && couldBeName(all[0], all[1]));
  let part: Part = hasIngredients || hasTitle ? "intro" : "ingredients";
  let servings: number | null = null;

  for (const line of lines) {
    const isFact =
      IS_FACT.test(line) || (part !== "steps" && STARTS_AS_FACT.test(line));
    if (isFact) continue;

    const heading = headingOf(line);
    if (heading) {
      part = heading.part;
      if (part === "ingredients" && !found.ingredients.some(isMeasured)) {
        found.ingredients = [];
        found.steps = [];
      }
      servings ??= servingsIn(line);
      if (/[\p{L}\p{N}]/u.test(heading.content)) found[part].push(heading.content);
      continue;
    }
    if (part === "intro" || (part === "ingredients" && isOnlyServings(line))) {
      servings ??= servingsIn(line);
    }
    if (part === "ingredients") {
      if (isOnlyServings(line) && servingsIn(line) !== null) continue;
      if (!hasSteps && isInstruction(line)) part = "steps";
    }
    found[part].push(line);
    if (part === "intro" && !hasIngredients) part = "ingredients";
  }

  const parts = {
    title: found.intro[0] ?? null,
    servings,
    ingredients: found.ingredients,
    steps: found.steps,
  };
  return { ...readRecipeParts(parts, catalog), isLabelled: hasIngredients };
}

/** Lo mismo, si ya se sabe qué es cada línea. */
export function readRecipeParts(
  { title, servings, ingredients, steps }: RecipeParts,
  catalog: CatalogProduct[],
): PastedRecipe {
  return {
    isLabelled: true,
    title: readTitle(title),
    servings,
    ingredients: withoutRepeats(
      joinAmounts(ingredients.filter((line) => !SUBHEADING.test(line)))
        .flatMap((line) => (entriesIn(line) > 2 ? line.split(ENTRY_END) : [line]))
        .flatMap((line) => readIngredientLine(line, catalog)),
    ),
    steps: readSteps(steps),
  };
}
