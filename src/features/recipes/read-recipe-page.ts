import { closest, readHtml, type Element, type Line } from "@/lib/html-lines";
import { entriesIn, isMeasured, re } from "./read-ingredient-line";
import {
  CAPTION,
  headingOf,
  IS_FACT,
  isInstruction,
  isOnlyServings,
  linesOf,
  servingsIn,
  tellsWhatToDo,
  type RecipeParts,
} from "./read-recipe-text";

/**
 * Saca la receta de una página web, sin IA. Mira en dos sitios: los datos que muchas webs
 * dejan escritos para los buscadores (schema.org) y lo que se lee en la página, donde casi
 * todas hacen lo mismo: un rótulo «Ingredientes» con su lista y otro con los pasos.
 *
 * Medido el 26-dic-2026 con 171 páginas de 93 webs: se leyeron 143, y de esas solo 81
 * traían los datos. Las demás, en su mayoría, eran portadas, vídeos o artículos.
 *
 * Aquí se decide qué líneas son de la receta. Qué dice cada una lo lee
 * `read-recipe-text.ts`, como si se hubieran copiado y pegado. Lo fija
 * `npm run check:receta-enlace`.
 */

export type RecipePage = RecipeParts & { minutes: number | null };

const set = (names: string) => new Set(names.split(" "));
const LISTS = set("ul ol");
const ASIDES = set("aside footer form nav");

const listOf = (line: Line) => closest(line.parent, LISTS);
const asideOf = (line: Line) => closest(line.parent, ASIDES);

/** Los que contienen a un elemento, de dentro afuera. */
function ancestors(element: Element): Element[] {
  const all: Element[] = [];
  for (let e: Element | null = element; e && all.length < 200; e = e.parent) all.push(e);
  return all;
}
/** Lo más pequeño de la página que contiene a los dos. */
function boxOf(a: Element, b: Element): Element | null {
  const above = new Set(ancestors(a));
  return ancestors(b).find((element) => above.has(element)) ?? null;
}
const isInside = (element: Element | null, box: Element | null) =>
  element !== null && box !== null && ancestors(element).includes(box);

/** Las etiquetas entre una línea y su caja: los párrafos de una lista las comparten. */
function pathIn(line: Line, box: Element | null): string {
  const tags: string[] = [];
  for (const element of ancestors(line.parent)) {
    if (element === box) break;
    tags.push(element.tag);
  }
  return tags.join(" ");
}

/** Más largo, lo que empieza por «Ingredientes» o «Cómo hacer» es una frase. */
const MAX_HEADING_LENGTH = 120;
/** De un enlace: «Cómo hacer un brownie», que es otra receta. */
const isLink = (line: Line) => line.linked >= 0.6;

const isShort = (line: Line) =>
  line.heading > 0 || line.text.length <= MAX_HEADING_LENGTH;

function partOf(line: Line) {
  const heading = headingOf(line.text);
  if (!heading || isLink(line) || IS_FACT.test(line.text)) return null;
  return isShort(line) || heading.content ? heading.part : null;
}

/** «Ingredientes para el relleno», que siguen siendo de la misma receta. */
const isSection = ({ text }: Line) =>
  /^\P{L}*(?:los )?ingredientes (?:de|del|para) (?!hacer )/iu.test(text) &&
  servingsIn(text) === null;

/** Lo que una web mete en medio de una receta. */
const PROMO =
  /^\P{L}*(?:te (?:puede|podr[ií]a) (?:interesar|gustar)|si te ha gustado|(?:lee|vea|ver|mira|descubre|no te pierdas)\s.*(?:tambi[eé]n|m[aá]s)|tambi[eé]n te|m[aá]s (?:recetas|informaci[oó]n)|s[ií]gue(?:nos)?(?!\p{L})|suscr[ií]b|compart|publicidad|seguir leyendo|si tienes (?:dudas|sugerencias)|en \p{L}+ \||añade .*google|.*enlaces.* afiliad|puedes (?:encontrar|comprar) .*ingredientes)/iu;
/** Los títulos de lo que viene después de la receta. */
const AFTERWORD =
  /^\P{L}*(?:consejos?|trucos?|notas?|variaciones|variantes|(?:c[oó]mo|para) (?:servir|conservar|acompañar|guardar)|conservaci[oó]n|preguntas|comentarios|valor|informaci[oó]n|con qu[eé]|por qu[eé]|qu[eé]|origen|historia|beneficios|propiedades|otr[ao]s|m[aá]s|recetas|temas|al[eé]rgenos)(?!\p{L})/iu;

const isUsable = ({ text }: { text: string }) => !PROMO.test(text) && !CAPTION.test(text);
const isLabel = ({ heading, text }: Line) =>
  heading > 0 || /^(?!\P{L}*\d)[^.]{1,80}:$/u.test(text);
/** «1: Hacer la masa» → «Hacer la masa:», que irá con el paso que lo sigue. */
const asLabel = (text: string) =>
  `${text.replace(/^\P{L}*(?:paso )?\d{1,2}\s?[:.)–-]+\s*/iu, "").replace(/[\s:.]+$/, "")}:`;

/** Aquí se acaba la receta: lo que sigue es de la página. */
const isOver = ({ text }: Line) =>
  text.length <= 40 &&
  /^\P{L}*(?:\d+ )?(?:etiquetas|comentarios|archivado en|temas)(?!\p{L})/iu.test(text);

const MONTH =
  "(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)";
/** Tienen un número y no son una cantidad: «18 junio, 2026», «Para 16 unidades». */
const NOT_AN_AMOUNT = re(
  `\\d(?: de)? ${MONTH}(?!\\p{L})|(?<!\\p{L})${MONTH} \\d|^\\P{L}*(?:para|salen|rinde) \\d`,
  "iu",
);

/** Cuántos ingredientes con su cantidad hay en una línea. */
function measuredIn(line: Line): number {
  const { text } = line;
  if (NOT_AN_AMOUNT.test(text) || IS_FACT.test(text) || isOnlyServings(text)) return 0;
  // Un enlace tan largo es el titular de otra página.
  if (isLink(line) && text.length > 60) return 0;
  const entries = entriesIn(text);
  if (entries > 1) return entries;
  return text.length <= 200 && isMeasured(text) ? 1 : 0;
}

/** «1 Fuerza y gluten», «2 Harinas»… «6 Trucos»: el índice del artículo. */
function isIndex(lines: string[]): boolean {
  let last = 0;
  for (const text of lines) {
    const number = Number(/^(\d+)(?:\.\d+)*[.)]?\s+\p{L}/u.exec(text)?.[1]);
    if (number !== last && number !== last + 1) return false;
    last = number;
  }
  return last > 4;
}

/** Hasta dónde puede quedar la lista de su rótulo: en medio cabe una foto o una frase. */
const MAX_GAP = 12;

type Found = { ingredients: string[]; from: number; to: number; count: number };

/** La lista que hay detrás de un rótulo, hasta donde empieza otra cosa. */
function ingredientsFrom(lines: Line[], at: number): Found | null {
  const heading = lines[at];
  // «Ingredientes: 4 huevos…», o «Para hacerlo necesitas 4 huevos, 200 g de…».
  const isWhole = /\d/.test(heading.text) && entriesIn(heading.text) > 1;
  const inline = headingOf(heading.text)?.content ?? (isWhole ? heading.text : "");
  const nothing: Found | null =
    entriesIn(inline) > 1
      ? { ingredients: [inline], from: at, to: at + 1, count: entriesIn(inline) }
      : null;

  let first = at + 1;
  while (first < lines.length && measuredIn(lines[first]) === 0) {
    if (first - at > MAX_GAP || partOf(lines[first]) === "steps") return nothing;
    first += 1;
  }
  if (first >= lines.length) return nothing;

  const box = boxOf(heading.parent, lines[first].parent);
  const list = listOf(lines[first]);
  const isList = list !== null && isInside(list, box);
  const path = pathIn(lines[first], box);
  // Los de delante sin cantidad: «Sal».
  let from = first;
  for (let i = first - 1; i > at; i--) {
    const isSame = isList ? isInside(lines[i].parent, list) : pathIn(lines[i], box) === path;
    if (isSame && !isLabel(lines[i]) && lines[i].text.length <= 60) from = i;
  }

  // De un tirón, lo que la sigue sin ninguna cantidad ya es otra cosa.
  const isRun = entriesIn(lines[first].text) > 2;

  const found: string[] = [];
  let count = 0;
  let sentences = 0;
  let labels: string[] = [];
  let current = list;
  let to = first + 1;
  for (let i = from; i < lines.length; i++) {
    const line = lines[i];
    if (!isInside(line.parent, box)) break;
    if (!isUsable(line)) continue;
    const part = partOf(line);
    if (part === "steps" || part === "others" || AFTERWORD.test(line.text)) break;
    if (part === "ingredients" && found.length > 0) {
      // O son los de otra parte, o los mismos otra vez.
      if (line.heading > 0 && !isSection(line)) break;
      // «Ingredientes para la bechamel: 50 g de harina».
      const inSameLine = headingOf(line.text)?.content;
      if (inSameLine) {
        found.push(inSameLine);
        count += measuredIn({ ...line, text: inSameLine });
        to = i + 1;
      } else {
        labels.push(asLabel(line.text));
      }
      continue;
    }
    if (isLabel(line)) {
      if (line.heading > 0 && isInstruction(line.text)) break;
      labels.push(asLabel(line.text));
      continue;
    }
    if (isList) {
      const own = listOf(line);
      if (own === null) {
        labels = [];
        continue;
      }
      if (own !== current && !isInside(own, current) && !isInside(current, own)) {
        // Otra lista: la del relleno, la de los pasos o la de «Más recetas».
        if (isInstruction(line.text)) break;
        if (labels.length === 0 && measuredIn(line) === 0) continue;
      }
      current = own;
      // «Se puede añadir una nuez de mantequilla».
      if (measuredIn(line) === 0 && tellsWhatToDo(line.text)) {
        sentences += 1;
        continue;
      }
    } else if (pathIn(line, box) !== path) {
      labels = [];
      continue;
    } else if (isInstruction(line.text) || (line.text.length > 160 && entriesIn(line.text) < 2)) {
      break;
    } else if (isRun && !/^[^:]{1,40}:/.test(line.text) && measuredIn(line) === 0) {
      continue;
    }
    found.push(...labels, line.text);
    count += measuredIn(line);
    labels = [];
    to = i + 1;
  }
  if (sentences > found.length || isIndex(found)) return nothing;
  return { ingredients: [inline, ...found].filter(Boolean), from: at, to, count };
}

/** Rótulos que se miran, como mucho: cada uno puede recorrer la página entera. */
const MAX_CANDIDATES = 40;

function findIngredients(lines: Line[]): Found | null {
  let left = MAX_CANDIDATES;
  // Una frase que habla de ellos solo cuenta si no hay ningún rótulo.
  for (const isLabelled of [true, false]) {
    const all: Found[] = [];
    for (let i = 0; i < lines.length && left > 0; i++) {
      const isCandidate = isLabelled
        ? partOf(lines[i]) === "ingredients"
        : /ingredientes|necesit/i.test(lines[i].text) && !isLink(lines[i]);
      if (!isCandidate) continue;
      left -= 1;
      const found = ingredientsFrom(lines, i);
      if (!found) continue;
      // Con un rótulo basta una cantidad: «½ kg de fabes», «Compango», «Aceite y sal».
      const isEnough = found.count > (isLabelled && found.ingredients.length > 2 ? 0 : 1);
      if (!isEnough) continue;
      // De dos rótulos para la misma lista, el más cercano, si no se deja nada fuera.
      if (all.at(-1)?.to === found.to) {
        if (found.count < all[all.length - 1].count) continue;
        all.pop();
      }
      all.push(found);
    }
    // Si trae varias recetas, la primera, que es la del título. Una lista mucho más corta
    // que la que viene después es otra cosa.
    const most = Math.max(...all.map(({ count }) => count));
    const first = all.find(({ count }) => count * 2 > most);
    if (first) return first;
  }
  return null;
}

const isNumbered = (text: string) => /^\P{L}*(?:\d|paso \d)/iu.test(text);
/** Un rótulo de los pasos que solo dice que lo son. */
const JUST_STEPS =
  /^\P{L}*(?:preparaci[oó]n|elaboraci[oó]n|instrucciones|pasos|m[eé]todo|procedimiento|(?:la receta,? |el )?paso a paso|instructions?|directions?|method|steps?)(?:\s?\([^)]*\))?\P{L}*$/iu;
/** «Cómo conseguir una textura cremosa», en su línea y encima de su paso. */
const looksLikeLabel = ({ text }: Line, next: Line | undefined) =>
  text.length <= 60 &&
  /^[\p{L}¿].*[^.:;!?…)]$/u.test(text) &&
  !isInstruction(text) &&
  !isNumbered(text) &&
  (next?.text.length ?? 0) > 2 * text.length;

/** Lo que cuenta qué hacer, detrás de un rótulo o desde la primera frase que lo hace. */
function stepsFrom(lines: Line[], at: number, hasHeading: boolean): string[] {
  const heading = lines[at];
  const inline = hasHeading ? (headingOf(heading.text)?.content ?? "") : "";
  const isStep = (line: Line) =>
    isUsable(line) &&
    !isLink(line) &&
    !isLabel(line) &&
    !IS_FACT.test(line.text) &&
    (isInstruction(line.text) || line.text.length >= 40);

  let first = hasHeading ? at + 1 : at;
  while (first < lines.length && !isStep(lines[first])) {
    if (first - at > MAX_GAP) return inline ? [inline] : [];
    first += 1;
  }
  if (first >= lines.length) return inline ? [inline] : [];

  const aside = asideOf(lines[first]);
  const list = listOf(lines[first]);
  // Sin nada delante, su caja es la lista en la que está o la que comparte con lo siguiente.
  const box =
    first > at
      ? boxOf(heading.parent, lines[first].parent)
      : (list ?? boxOf(lines[first].parent, (lines[first + 1] ?? lines[first]).parent));
  const isList = list !== null && isInside(list, box);
  const path = pathIn(lines[first], box);

  const found: string[] = [];
  let labels: string[] = [];
  let current = list;
  for (let i = hasHeading ? at + 1 : at; i < lines.length; i++) {
    const line = lines[i];
    if (!isInside(line.parent, box)) break;
    if (asideOf(line) !== aside || !isUsable(line) || isLink(line)) continue;
    if (IS_FACT.test(line.text)) continue;
    const part = partOf(line);
    if (part === "others" || (part === "ingredients" && found.length > 0)) break;
    if (isLabel(line)) {
      if (JUST_STEPS.test(line.text)) continue;
      const goesOn = part === "steps" || isInstruction(line.text) || isNumbered(line.text);
      const isBelow = heading.heading > 0 && line.heading > heading.heading;
      if (AFTERWORD.test(line.text) && line.heading > 0) break;
      if (line.heading > 0 && !goesOn && !isBelow && found.length > 0) break;
      labels.push(asLabel(line.text));
      continue;
    }
    const own = listOf(line);
    if (isList) {
      if (own === null) {
        labels = [];
        continue;
      }
      if (own !== current && !isInside(own, current) && !isInside(current, own)) {
        if (labels.length === 0 && !isInstruction(line.text)) continue;
      }
      current = own;
    } else if (pathIn(line, box) !== path && !(own !== null && isInstruction(line.text))) {
      labels = [];
      continue;
    }
    if (looksLikeLabel(line, lines[i + 1])) {
      labels.push(asLabel(line.text));
      continue;
    }
    if (!isList && !hasHeading && !isInstruction(line.text) && !isNumbered(line.text)) break;
    found.push(...labels, line.text);
    labels = [];
  }
  return [inline, ...found].filter(Boolean);
}

function findSteps(lines: Line[], ingredients: Found): string[] {
  const isHeading = (i: number) => partOf(lines[i]) === "steps";
  // Hasta la receta siguiente, si es que trae otra.
  const next = lines.findIndex(
    (line, i) =>
      i >= ingredients.to &&
      (isOver(line) || (partOf(line) === "ingredients" && ingredientsFrom(lines, i) !== null)),
  );
  const end = next < 0 ? lines.length : next;
  const areSteps = (steps: string[]) => steps.filter(tellsWhatToDo).length * 2 > steps.length;
  for (let i = ingredients.to; i < end; i++) {
    if (!isHeading(i)) continue;
    const steps = stepsFrom(lines, i, true);
    if (steps.length > 0) return steps;
  }
  for (let i = ingredients.to; i < Math.min(end, ingredients.to + MAX_GAP); i++) {
    const { text } = lines[i];
    if (!tellsWhatToDo(text) && !/^\P{L}*1[.)ºª]/u.test(text)) continue;
    // La entradilla de una lista de pasos, si no es el rótulo de los primeros.
    const after = lines[i + 1];
    const isLead = !listOf(lines[i]) && !isLabel(lines[i]);
    if (isLead && after && listOf(after) && tellsWhatToDo(after.text)) continue;
    const steps = stepsFrom(lines, i, false);
    if (areSteps(steps)) return steps;
  }
  // Hay artículos que lo cuentan primero y acaban con la ficha.
  for (let i = 0; i < ingredients.from; i++) {
    if (!isHeading(i)) continue;
    const steps = stepsFrom(lines, i, true);
    // «Cómo hacer fabada» también es el título, y detrás va la entradilla.
    if (areSteps(steps)) return steps;
  }
  return [];
}

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const listed = (value: unknown): unknown[] =>
  value === undefined || value === null ? [] : [value].flat();

/** Los textos de los datos también pueden traer HTML, o Markdown. */
const textLines = (value: unknown): string[] =>
  typeof value === "string" || typeof value === "number"
    ? readHtml(String(value).replace(/\n/g, "<br>").replace(/\*\*/g, "")).lines.map(
        // «Batir los huevosPonemos los huevos en un bol»: el título del paso y su texto.
        ({ text }) => text.replace(/(?<=\p{Ll}{3})(?=\p{Lu}\p{Ll}{2})/gu, " "),
      )
    : [];

function stepLines(value: unknown): string[] {
  return listed(value).flatMap((step) => {
    if (!isObject(step)) return textLines(step);
    if (step.itemListElement) {
      const [name = ""] = textLines(step.name);
      const isTitled = name && !JUST_STEPS.test(name);
      return [...(isTitled ? [asLabel(name)] : []), ...stepLines(step.itemListElement)];
    }
    return textLines(step.text ?? step.name);
  });
}

/** Hasta «## Con qué acompañar la tortilla»: algunas webs meten ahí el artículo entero. */
function withoutAfterword(steps: string[]): string[] {
  const isTitle = (step: string) => /^#+\s/.test(step);
  const end = steps.findIndex((step) => isTitle(step) && AFTERWORD.test(step));
  return (end < 0 ? steps : steps.slice(0, end))
    .filter((text) => isUsable({ text }))
    .map((step) => (isTitle(step) ? asLabel(step.replace(/^#+\s+/, "")) : step));
}

function readJson(text: string): unknown {
  // Hay webs que dejan saltos de línea a medio texto: si falla, se prueba sin ellos.
  for (const attempt of [text, text.replace(/[\u0000-\u001f]+/g, " ")]) {
    try {
      return JSON.parse(attempt);
    } catch {}
  }
  return null;
}

/** «PT1H30M», «P0DT1H15M». */
function minutesIn(value: unknown): number {
  const [, days, hours, minutes] =
    /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?.*)?$/i.exec(String(value ?? "")) ?? [];
  return Number(days ?? 0) * 1440 + Number(hours ?? 0) * 60 + Number(minutes ?? 0);
}

/** «4», «4 personas», «4 servings»; «45 croquetas» no dice para cuántos es. */
function yieldIn(value: unknown): number | null {
  for (const text of listed(value).flatMap(textLines)) {
    const said = servingsIn(text);
    // El «1» lo ponen muchas sin mirar.
    if (said !== null && said > 1) return said;
    const number = /^[^\p{L}\d]*(\d+)(?:\s?[-–a]\s?\d+)?\s*(?:servings?|people|persons?|dinn?ers?)?\P{L}*$/iu.exec(text);
    // Y a secas, 40 no son raciones.
    if (number && Number(number[1]) > 1 && Number(number[1]) <= 12) return Number(number[1]);
  }
  return null;
}

/** La receta que viene en los datos, si hay alguna. */
function readData(blocks: string[]): RecipePage | null {
  const recipes: Json[] = [];
  let left = 20_000;
  const look = (value: unknown, depth: number) => {
    if (left-- <= 0 || depth > 12) return;
    if (Array.isArray(value)) value.forEach((item) => look(item, depth + 1));
    else if (isObject(value)) {
      const types = listed(value["@type"]).map(String);
      if (types.some((type) => /(?:^|\/)Recipe$/i.test(type))) recipes.push(value);
      Object.values(value).forEach((item) => look(item, depth + 1));
    }
  };
  blocks.forEach((block) => look(readJson(block), 0));
  return (
    recipes
      .map((recipe) => ({
        title: textLines(recipe.name)[0] ?? null,
        servings: yieldIn(recipe.recipeYield),
        ingredients: listed(recipe.recipeIngredient ?? recipe.ingredients)
          .flatMap(textLines)
          .map((line) => line.replace(/^(?:null|undefined)\s+/i, "")),
        steps: withoutAfterword(stepLines(recipe.recipeInstructions)),
        minutes:
          minutesIn(recipe.totalTime) ||
          minutesIn(recipe.prepTime) + minutesIn(recipe.cookTime) ||
          null,
      }))
      .sort((a, b) => b.ingredients.length - a.ingredients.length)[0] ?? null
  );
}

/** Cómo empieza lo que habla de la receta y no de qué plato es. */
const ABOUT = re(
  "^[^\\p{L}\\d]*(?:(?:(?:la|una?|mi|nuestra|su|tu|el|dos|tres|cuatro|cinco|\\d+)\\s)?(?:\\p{L}+\\s){0,2}?(?:recetas?|platos?|trucos?|paso a paso|versi(?:[oó]n|ones)|soluci[oó]n|secretos?|claves?|maneras?|formas?|gu[ií]a|postres?|entrantes?|aperitivos?|cl[aá]sicos?)" +
    "|un[oa] de l[oa]s|(?:el|la|los|las) m[aá]s|s[uú]per|muy|r[aá]pid[oa]s?|f[aá]cil(?:es)?|sencill[oa]s?|caser[oa]s?|jugos[oa]s?|crujientes?|irresistibles?|delicios[oa]s?|perfect[oa]s?|ideal(?:es)?" +
    "|h[aá]g\\p{L}+|h[aá]z(?:l[oa]s?)?|se (?:prepara|hace)n?|c[oó]mo|qu[eé]|as[ií]|con|en|para (?:triunf|disfrut|chup|sorprend|acompañ)\\p{L}*)(?!\\p{L})",
  "iu",
);
/** «Receta original», «Una receta para golosos», que no dicen de qué. */
const JUST_ABOUT =
  /^(?:(?:la|una?|mi|nuestra|el) )?(?:recetas?|cl[aá]sicos?|paso a paso)(?: (?:y|muy|m[aá]s|original|tradicional|cl[aá]sica|definitiva|exprés|saludable|ligera|(?:f[aá]cil|r[aá]pid|caser|sencill|perfect|irresistibl|delicios)\p{L}*)| (?:para|en) (?!hacer )\p{L}+| de (?:la abuela|temporada|hoy|siempre|navidad|aprovechamiento))*$/iu;
const TITLE_CUT = /\s*[:|(¡]\s*|\s+[–—-]\s+|[,.]\s+/gu;
/** «… que sabe a gloria», «… con la que vas a triunfar». */
const RELATIVE = /\s(?:con (?:el|la|l[oa]s) )?que\s.+$/iu;
/** Sin ella no se sabe de qué va: «Este es el truco que usan los cocineros». */
const NEEDS_RELATIVE = /[,.:]|truco|secreto|clave|error|motivo|raz[oó]n|ingrediente/iu;
/** Lo que se dice de cualquiera: «fácil y rápido», «en 10 minutos». */
const PRAISE =
  /(?:,? (?:y )?(?:(?:muy|s[uú]per) )?(?:f[aá]cil(?:es)?|r[aá]pid[oa]s?|sencill[oa]s?|delicios[oa]s?|riqu[ií]sim[oa]s?|perfect[oa]s?|irresistibles?)|,? en (?:\p{L}+|\d+) (?:simples |sencillos |f[aá]ciles )?(?:pasos|minutos)|,? paso a paso)+$/iu;

/**
 * El nombre del plato, sin lo que se le pone para el buscador: «La receta más fácil de
 * lentejas con chorizo: un plato tradicional» → «lentejas con chorizo». En la duda se deja
 * entero, que un nombre largo se recorta mejor que se adivina.
 */
export function dishName(title: string): string {
  const text = title
    .replace(/[«»"“”‘]|’(?!\p{L})/gu, "")
    .replace(/^\s+|[^\p{L}\p{N}!?)]+$/gu, "");
  const cuts = [...text.matchAll(TITLE_CUT)].filter(({ index }) => index > 0);
  if (cuts.length > 0 && JUST_ABOUT.test(text.slice(0, cuts[0].index))) {
    return dishName(text.slice(cuts[0].index + cuts[0][0].length));
  }
  const cut = cuts.find(({ index, 0: mark }) => ABOUT.test(text.slice(index + mark.length)));
  const said = text.slice(0, cut?.index);
  const [, inside] =
    /(?:^|\s)recetas?(?:\s\p{L}+){0,5}?\s(?:de|para)\s(?!(?:mi|tu|la abuela)(?!\p{L}))(.+)$/iu.exec(said) ?? [];
  const name = (inside ?? said).replace(
    /^(?:recetas?|(?:c[oó]mo (?:se )?)?(?:hace|prepara|cocina|elabora)r?)\s+/iu,
    "",
  );
  const short = name.replace(RELATIVE, "");
  return (short.length > 5 && !NEEDS_RELATIVE.test(short) ? short : name)
    .replace(PRAISE, "")
    .replace(/^(?:(?:el|la|l[oa]s|un[oa]?s?)\s+)?(?:(?:mejor(?:es)?|aut[eé]ntic[oa]s?|verdader[oa]s?)\s+)?(?=\p{L}{3})/iu, "");
}

/** De sobra para cualquiera: el formulario guarda la mitad, y dice si no caben. */
const MAX_LINES = 100;

export function readRecipePage(html: string): RecipePage | null {
  const page = readHtml(html);
  const { lines } = page;
  const told = readData(page.data);
  const seen = findIngredients(lines);

  // «1count Zanahoria», «0.5count Pimentón»: en la página pone de qué es ese medio. Y hay
  // quien deja en los datos solo los nombres.
  const isReadable =
    told &&
    told.ingredients.length > 1 &&
    told.ingredients.some(isMeasured) &&
    !told.ingredients.some((line) => /^[\d.]+count /.test(line));
  const ingredients = (isReadable ? told : (seen ?? told))?.ingredients ?? [];
  if (ingredients.length === 0) return null;

  // Un solo paso puede ser la receta de un tirón, un resumen o lo que no es: el más largo.
  const seenSteps = seen ? findSteps(lines, seen) : [];
  const lettersIn = (steps: string[]) => steps.join("").length;
  // Si dicen lo mismo, como lo parte la página: hay datos partidos por las comas.
  const flat = (steps: string[]) => steps.join("").toLowerCase().replace(/[^\p{L}\d]+/gu, "");
  const isTold =
    told &&
    (told.steps.length > 1 || lettersIn(told.steps) >= lettersIn(seenSteps)) &&
    flat(told.steps) !== flat(seenSteps);

  // Delante de los dos puntos, si la lista va en la misma línea.
  const label = seen ? lines[seen.from].text.split(":")[0] : "";
  const near = seen ? lines.slice(Math.max(0, seen.from - 15), seen.from + 25) : [];
  const servings =
    (label.length <= MAX_HEADING_LENGTH ? servingsIn(label) : null) ??
    linesOf(
      near
        .map((line) => line.text)
        .filter((text) => text.length <= 60)
        .join("\n"),
    )
      .map(servingsIn)
      // «1 ración» es de la tabla de calorías.
      .find((said) => said !== null && said > 1) ??
    told?.servings ??
    null;
  const title =
    told?.title ??
    lines.find((line) => line.heading === 1)?.text ??
    page.title.split(/\s[|–—·-]\s/)[0];
  return {
    title: dishName(title) || null,
    servings,
    ingredients: ingredients
      .slice(0, MAX_LINES)
      .map((line) => line.replace(/^([\d.]+)count /, "$1 ")),
    steps: (isTold ? told.steps : seenSteps).slice(0, MAX_LINES),
    minutes: told?.minutes ?? null,
  };
}
