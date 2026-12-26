/**
 * El enlace de una receta: cómo se reconoce en lo que se pega, cómo se guarda y cómo se
 * enseña. Se guarda en la descripción, para poder volver a la página: «Receta de https://…».
 * Lo fija `npm run check:receta-enlace`.
 */

/** Sin el punto ni el paréntesis de la frase en la que va. */
const LINK =
  /(?:https?:\/\/|www\.)(?:[^\s<>"“”«»()]|\([^\s<>()]*\))+(?<![.,;:!?…'’])/giu;

const withScheme = (link: string) => (/^http/i.test(link) ? link : `https://${link}`);

/** Con más texto que esto alrededor no es un mensaje con un enlace: es la receta. */
const MAX_MESSAGE_LENGTH = 200;

/**
 * El enlace, si es lo que se ha pegado: solo o en un mensaje («Mira qué pinta: https://…»).
 * Una receta copiada también puede acabar con el suyo, y esa se lee como texto.
 */
export function recipeLinkIn(text: string): string | null {
  const links = new Set([...text.matchAll(LINK)].map(([link]) => withScheme(link)));
  const rest = text.replace(LINK, " ").trim();
  const isMessage =
    rest.length <= MAX_MESSAGE_LENGTH && !/ingredientes|(?:^|\n)\P{L}*\d/iu.test(rest);
  return links.size === 1 && isMessage ? [...links][0] : null;
}

/** «https://www.recetas.es/lentejas» → «recetas.es». */
export function linkHost(link: string): string {
  try {
    return new URL(link).hostname.replace(/^(?:www|m|amp)\./, "");
  } catch {
    return link;
  }
}

/** Lo que añaden las redes y los boletines para saber por dónde has entrado. */
const TRACKING = /^(?:utm_|mc_|_g[al]|(?:g|fb|d|ms)clk?id|igsh|srsltid|(?:si|ref)$)/i;

function withoutTracking(link: string): string {
  const url = new URL(link);
  url.hash = "";
  for (const name of [...url.searchParams.keys()]) {
    if (TRACKING.test(name)) url.searchParams.delete(name);
  }
  return url.href;
}

/** La descripción con el enlace detrás, si cabe y no lo llevaba ya. */
export function withLink(description: string, link: string, maxLength: number): string {
  const source = `Receta de ${withoutTracking(link)}`;
  const text = description.trim();
  const whole = text ? `${text}\n${source}` : source;
  return whole.length > maxLength || text.includes(source) ? description : whole;
}

/** Sin los enlaces, para quien no puede abrirlos: la IA. */
export const withoutLinks = (text: string) =>
  text.replace(/(?:Receta de )?https?:\/\/\S+/giu, " ").replace(/\s+/g, " ").trim();

/** De varias líneas, a seguidas y cada una con su punto. */
export const asSentences = (text: string) =>
  text
    .split(/\s*\n\s*/)
    .filter(Boolean)
    .map((line) => (/[.!?…:]$/.test(line) ? line : `${line}.`))
    .join(" ");

/** El texto en trozos, con los enlaces aparte: se enseñan con el nombre de la web. */
export function splitLinks(text: string): { text: string; href?: string }[] {
  const pieces: { text: string; href?: string }[] = [];
  let from = 0;
  for (const { 0: link, index } of text.matchAll(LINK)) {
    const href = withScheme(link);
    pieces.push({ text: text.slice(from, index) }, { text: linkHost(href), href });
    from = index + link.length;
  }
  return [...pieces, { text: text.slice(from) }].filter((piece) => piece.text);
}
