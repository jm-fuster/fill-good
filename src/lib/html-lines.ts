/**
 * Una página web, como las líneas que se leen en ella. No es un navegador: no mira los
 * estilos ni ejecuta nada. Con un HTML mal cerrado se equivoca de sitio, pero no se rompe
 * ni se atasca: todo se recorre una sola vez, que la página la elige quien pega el enlace
 * y la escribe cualquiera.
 */

export type Element = { tag: string; parent: Element | null; isHidden: boolean };

export type Line = {
  text: string;
  /** Del 1 al 6 si es un título; 0 si no. */
  heading: number;
  /** Qué parte del texto es un enlace a otro sitio, de 0 a 1. */
  linked: number;
  /** El elemento que la contiene. */
  parent: Element;
};

const set = (names: string) => new Set(names.split(" "));

/** Van dentro de una línea; cualquier otra etiqueta la acaba. */
const INLINE = set(
  "a abbr b bdi bdo big cite code data del dfn em font i img input ins kbd label mark picture q s samp small source span strike strong sub sup td th time tt u var wbr",
);
const VOID = set(
  "area base br col embed hr img input link meta param source track wbr",
);
/** Dentro no hay HTML: se salta hasta su cierre. */
const RAW = set("iframe noscript script style textarea title");
/** No se lee, o es el pie de una foto. */
const HIDDEN = set("button figcaption head math select svg template");
/**
 * Lo que han escrito los lectores, donde también hay «ingredientes» y cantidades: «comments»,
 * «recipe-comments», «comment-12». Pero no «no-comments» ni «comments-open», que lo dicen de
 * la página entera.
 */
const COMMENTS =
  /(?<!(?:^|[-_])(?:no|has|with|without|hide|show)[-_])(?<=^|[-_])(?:comments?|comentarios?)(?![-_]?(?:open|closed|status|count|enabled|disabled|on|off)(?![a-z]))(?=[-_]|$)/i;
/** De estos no se mira: son la página, y no una parte de ella. */
const PAGE = set("html body main article");
/** Sin espacio entre ellos, «200» y «g» se leen «200g», y «g» y «harina», «gharina». */
const APART = set("a label span td th");
const HEADINGS = set("h1 h2 h3 h4 h5 h6");

/** Ninguna página de verdad mete unas etiquetas dentro de otras tantas veces. */
const MAX_DEPTH = 200;
/** Muchas más de las que tiene la página de una receta. */
const MAX_LINES = 5_000;
const MAX_LINE_LENGTH = 4_000;

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ensp: " ",
  emsp: " ",
  thinsp: " ",
  shy: "",
  frac12: "½",
  frac14: "¼",
  frac34: "¾",
  deg: "°",
  ordm: "º",
  ordf: "ª",
  iexcl: "¡",
  iquest: "¿",
  hellip: "…",
  ndash: "–",
  mdash: "—",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  laquo: "«",
  raquo: "»",
  bull: "•",
  middot: "·",
  times: "×",
  euro: "€",
};
const ACCENTS: Record<string, string> = {
  acute: "\u0301",
  grave: "\u0300",
  circ: "\u0302",
  tilde: "\u0303",
  uml: "\u0308",
  cedil: "\u0327",
};

export function decodeEntities(text: string): string {
  return text.replace(
    /&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z])(acute|grave|circ|tilde|uml|cedil)|([a-z]{2,8}\d{0,2}));/gi,
    (entity, decimal, hex, letter, accent, name) => {
      if (letter) return (letter + ACCENTS[accent.toLowerCase()]).normalize("NFC");
      if (name) return ENTITIES[name.toLowerCase()] ?? entity;
      const code = decimal ? Number(decimal) : parseInt(hex, 16);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    },
  );
}

/** Dónde acaba la etiqueta que empieza en `at`: un «>» entre comillas no la cierra. */
function tagEnd(html: string, at: number): number {
  let quote = "";
  let last = "";
  for (let i = at; i < html.length; i++) {
    const char = html[i];
    if (quote) {
      if (char === quote) quote = "";
    } else if ((char === '"' || char === "'") && last === "=") {
      quote = char;
    } else if (char === ">") {
      return i;
    }
    if (char > " ") last = char;
  }
  return -1;
}

const isComments = (markup: string) =>
  [...markup.matchAll(/\s(?:id|class)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"']+))/gi)].some(
    ([, double, single, bare]) =>
      (double ?? single ?? bare).split(/\s+/).some((name) => COMMENTS.test(name)),
  );

/** El más cercano de los que lo contienen, o él mismo. */
export function closest(element: Element | null, tags: Set<string>): Element | null {
  let found = element;
  for (let i = 0; found && !tags.has(found.tag); i++) {
    found = i < MAX_DEPTH ? found.parent : null;
  }
  return found;
}

export type Page = {
  /** El de la pestaña del navegador. */
  title: string;
  lines: Line[];
  /** Los bloques JSON-LD: lo que una web deja escrito para los buscadores. */
  data: string[];
};

export function readHtml(html: string): Page {
  const lines: Line[] = [];
  const data: string[] = [];
  let title = "";
  const root: Element = { tag: "", parent: null, isHidden: false };
  let current = root;
  /** Cuántos hay abiertos de cada, para no buscar el que no está. */
  const opened = new Map<string, number>();
  let links = 0;

  let text = "";
  let linkedLetters = 0;
  let isAfterTag = false;
  function add(piece: string) {
    if (current.isHidden) return;
    // «<b>Preparación</b>Pelamos las patatas»: en la página se ven separados.
    if (isAfterTag && /\p{Ll}$/u.test(text) && /^\p{Lu}/u.test(piece)) text += " ";
    isAfterTag = false;
    text += piece;
    if (links > 0) linkedLetters += piece.trim().length;
  }
  function endLine() {
    const letters = text.replace(/\s+/g, "").length;
    const heading = letters > 0 ? closest(current, HEADINGS)?.tag[1] : 0;
    for (const line of letters > 0 ? text.split("\n") : []) {
      const tidy = line.replace(/\s+/g, " ").trim().slice(0, MAX_LINE_LENGTH);
      if (!tidy) continue;
      lines.push({
        text: tidy,
        heading: Number(heading ?? 0),
        linked: Math.min(linkedLetters / letters, 1),
        parent: current,
      });
    }
    text = "";
    linkedLetters = 0;
  }
  function open(tag: string, isHidden: boolean) {
    current = { tag, parent: current, isHidden: current.isHidden || isHidden };
    opened.set(tag, (opened.get(tag) ?? 0) + 1);
  }
  function close(tag: string) {
    if (!opened.get(tag)) return;
    let closed = "";
    while (closed !== tag && current.parent) {
      closed = current.tag;
      current = current.parent;
      opened.set(closed, opened.get(closed)! - 1);
      if (closed === "a") links = 0;
    }
  }

  let at = 0;
  let lastClosed = { tag: "", end: -1 };
  while (at < html.length && lines.length < MAX_LINES) {
    const start = html.indexOf("<", at);
    if (start > at || start < 0) {
      const piece = html.slice(at, start < 0 ? undefined : start);
      add(decodeEntities(piece.replace(/\s+/g, " ")));
    }
    if (start < 0) break;
    if (html.startsWith("<!--", start)) {
      const end = html.indexOf("-->", start + 4);
      if (end < 0) break;
      at = end + 3;
      continue;
    }
    const [, slash, name] =
      /^<(\/?)([a-z][a-z\d]*)/i.exec(html.slice(start, start + 24)) ?? [];
    if (!name) {
      // «<3», «< 200 g», «<!DOCTYPE html>».
      const isMarkup = /^<[!?/]/.test(html.slice(start, start + 2));
      const end = isMarkup ? html.indexOf(">", start) : start;
      if (end < 0) break;
      if (!isMarkup) add("<");
      at = end + 1;
      continue;
    }
    const tag = name.toLowerCase();
    const end = tagEnd(html, start);
    if (end < 0) break;
    at = end + 1;

    if (tag === "br") {
      add("\n");
      continue;
    }
    isAfterTag = true;
    if (!INLINE.has(tag)) endLine();
    if (slash) {
      close(tag);
      lastClosed = { tag, end: at };
      continue;
    }
    const markup = html.slice(start, at);
    if (RAW.has(tag)) {
      const closing = new RegExp(`</${tag}(?![a-z\\d])`, "gi");
      closing.lastIndex = at;
      const found = closing.exec(html);
      const after = found ? html.indexOf(">", found.index) : -1;
      if (!found || after < 0) break;
      const inside = html.slice(at, found.index);
      if (/ld\+json/i.test(markup)) data.push(inside);
      if (tag === "title") title ||= decodeEntities(inside).replace(/\s+/g, " ").trim();
      at = after + 1;
      continue;
    }
    if (VOID.has(tag) || html[end - 1] === "/") continue;
    if (lastClosed.end === start && lastClosed.tag === tag && APART.has(tag)) add(" ");
    // No hace falta cerrarlos: los cierra lo que viene detrás.
    if (!INLINE.has(tag) && current.tag === "p") close("p");
    if (tag === "li" && current.tag === "li") close("li");
    open(tag, HIDDEN.has(tag) || (!PAGE.has(tag) && isComments(markup)));
    // El «#» lleva a otra parte de la misma página, como hacen algunos con sus títulos.
    if (tag === "a" && /\shref\s*=\s*["']?[^"'#\s>]/i.test(markup)) links = 1;
  }
  endLine();
  return { title, lines, data };
}
