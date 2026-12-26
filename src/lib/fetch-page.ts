import "server-only";

import type { LookupAddress } from "node:dns";
import { lookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { pipeline } from "node:stream/promises";
import { constants, createBrotliDecompress, createGunzip } from "node:zlib";

/**
 * Descarga una página de otra web. La dirección la pone quien usa la app, así que es la
 * única petición que el servidor hace a donde diga otro, y sin cuidado serviría para
 * preguntarle lo que solo se ve desde dentro: `localhost`, la metadata de la nube en
 * `169.254.169.254`, otra máquina de su red. Por eso:
 *
 * - solo se conecta a direcciones públicas, y se mira al conectar y no antes: un nombre
 *   puede llevar a un sitio cuando se comprueba y a otro cuando se pide;
 * - cada redirección pasa por lo mismo que la primera dirección;
 * - hay un límite de tiempo, de redirecciones y de tamaño, contado ya descomprimido.
 *
 * Lo fija `npm run check:receta-enlace`.
 */

export type PageFailure =
  /** No es la dirección de una página de internet. */
  | "invalid"
  /** Ya no existe. */
  | "missing"
  /** La web no deja leerla a un programa. */
  | "refused"
  /** No contesta, o no a tiempo. */
  | "unreachable"
  /** Es una foto, un PDF… */
  | "not-a-page";

/** La más grande de las 171 que se midieron ocupa 1 MB. */
export const MAX_PAGE_BYTES = 4 * 1024 * 1024;
const TIMEOUT_MS = 10_000;
const MAX_REDIRECTS = 5;
const HEADERS = {
  "user-agent": "Mozilla/5.0 (compatible; RecipeLinkReader/1.0)",
  accept: "text/html,application/xhtml+xml",
  "accept-language": "es-ES,es;q=0.9,en;q=0.5",
  "accept-encoding": "gzip, br",
};

function ranges(type: "ipv4" | "ipv6", list: string): BlockList {
  const block = new BlockList();
  for (const range of list.split(" ")) {
    const [net, bits] = range.split("/");
    block.addSubnet(net, Number(bits), type);
  }
  return block;
}
/** Las reservadas: la propia máquina, las redes privadas, las de prueba, multicast. */
const RESERVED_V4 = ranges(
  "ipv4",
  "0.0.0.0/8 10.0.0.0/8 100.64.0.0/10 127.0.0.0/8 169.254.0.0/16 172.16.0.0/12 192.0.0.0/24 192.0.2.0/24 192.88.99.0/24 192.168.0.0/16 198.18.0.0/15 198.51.100.0/24 203.0.113.0/24 224.0.0.0/4 240.0.0.0/4",
);
/** De IPv6 solo se reparte esta parte, y dentro hay trozos que esconden una IPv4. */
const GLOBAL_V6 = ranges("ipv6", "2000::/3");
const RESERVED_V6 = ranges("ipv6", "2001::/23 2001:db8::/32 2002::/16 3fff::/20");

export function isPublicAddress(address: string): boolean {
  if (isIP(address) === 4) return !RESERVED_V4.check(address, "ipv4");
  return (
    isIP(address) === 6 &&
    !address.includes("%") &&
    GLOBAL_V6.check(address, "ipv6") &&
    !RESERVED_V6.check(address, "ipv6")
  );
}

/** La dirección, si puede ser la de una página de internet. */
export function pageUrl(address: string, from?: URL): URL | null {
  const url = URL.parse(address, from);
  if (!url || !/^https?:$/.test(url.protocol)) return null;
  // Un nombre sin punto es de la red de dentro, y con números no hay webs de cocina.
  const isName = url.hostname.includes(".") && isIP(url.hostname) === 0;
  return isName && !url.port && !url.username && !url.password ? url : null;
}

class NotPublicError extends Error {}

/** Lo que cambia al comprobarlo, que se hace sin salir a internet. */
export type Dial = {
  resolve?: (host: string) => Promise<LookupAddress[]>;
  createConnection?: http.RequestOptions["createConnection"];
  timeoutMs?: number;
};

function request(
  url: URL,
  signal: AbortSignal,
  {
    resolve = (host) => lookup(host, { all: true, order: "ipv4first" }),
    createConnection,
  }: Dial,
): Promise<http.IncomingMessage> {
  const lookupPublic: LookupFunction = (host, { all }, done) => {
    resolve(host)
      .then((found) => {
        const addresses = found.filter(({ address }) => isPublicAddress(address));
        if (addresses.length === 0) throw new NotPublicError(host);
        if (all) done(null, addresses);
        else done(null, addresses[0].address, addresses[0].family);
      })
      .catch((error) => done(error, ""));
  };
  return new Promise((done, fail) => {
    const { get } = url.protocol === "https:" ? https : http;
    get(
      url,
      {
        // Node solo hace caso de una de las dos.
        ...(createConnection ? { createConnection } : { agent: false }),
        headers: HEADERS,
        lookup: lookupPublic,
        maxHeaderSize: 64 * 1024,
        signal,
      },
      done,
    ).on("error", fail);
  });
}

function unzipperFor(encoding: string | undefined) {
  // Como los navegadores: a algunas webs les falta el final de lo comprimido.
  if (encoding === "gzip") {
    return createGunzip({ finishFlush: constants.Z_SYNC_FLUSH });
  }
  if (encoding === "br") {
    return createBrotliDecompress({ finishFlush: constants.BROTLI_OPERATION_FLUSH });
  }
  return null;
}

/** Lo que ha contestado, o `null` si ocupa demasiado: a medias faltarían ingredientes. */
async function readBody(
  response: http.IncomingMessage,
  signal: AbortSignal,
): Promise<Buffer | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  const collect = async (body: AsyncIterable<Buffer>) => {
    for await (const chunk of body) {
      size += chunk.length;
      if (size > MAX_PAGE_BYTES) return;
      chunks.push(chunk);
    }
  };
  const unzipper = unzipperFor(response.headers["content-encoding"]);
  if (unzipper) await pipeline(response, unzipper, collect, { signal });
  else await pipeline(response, collect, { signal });
  return size > MAX_PAGE_BYTES ? null : Buffer.concat(chunks);
}

/** Dónde dice con qué letras está escrita: en la respuesta o en la propia página. */
function decode(body: Buffer, type: string): string {
  const start = body.subarray(0, 8192).toString("latin1");
  const charset =
    /charset\s*=\s*["']?([\w:-]+)/i.exec(type)?.[1] ??
    /<meta[^>]+charset\s*=\s*["']?\s*([\w:-]+)/i.exec(start)?.[1];
  try {
    // Si lo dice, se le hace caso aunque alguna letra esté rota.
    return new TextDecoder(charset ?? "utf-8", { fatal: !charset }).decode(body);
  } catch {
    return new TextDecoder("windows-1252").decode(body);
  }
}

function failureOf(status: number): PageFailure {
  if (status === 404 || status === 410) return "missing";
  // El 503 lo contestan las que comprueban que haya una persona delante.
  return [401, 402, 403, 406, 429, 451, 503].includes(status) ? "refused" : "unreachable";
}

export async function fetchPage(
  address: string,
  dial: Dial = {},
): Promise<{ html: string; url: string } | { error: PageFailure }> {
  const signal = AbortSignal.timeout(dial.timeoutMs ?? TIMEOUT_MS);
  let url = pageUrl(address);
  try {
    for (let hop = 0; url && hop <= MAX_REDIRECTS; hop++) {
      const response = await request(url, signal, dial);
      const { statusCode: status = 0, headers } = response;
      if (status >= 300 && status < 400 && headers.location) {
        response.destroy();
        // Las cabeceras llegan como latin1, y hay quien manda la «ñ» tal cual.
        url = pageUrl(Buffer.from(headers.location, "latin1").toString(), url);
        continue;
      }
      const type = headers["content-type"] ?? "text/html";
      const isPage = /html/i.test(type);
      if (status < 200 || status > 299 || !isPage) {
        response.destroy();
        return { error: status > 299 ? failureOf(status) : isPage ? "unreachable" : "not-a-page" };
      }
      const body = await readBody(response, signal);
      return body ? { html: decode(body, type), url: url.href } : { error: "not-a-page" };
    }
    return { error: url ? "unreachable" : "invalid" };
  } catch (error) {
    return { error: error instanceof NotPublicError ? "invalid" : "unreachable" };
  }
}
