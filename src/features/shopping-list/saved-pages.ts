/**
 * Las dos páginas de la lista, guardadas en el móvil para abrirlas sin cobertura.
 *
 * El service worker ya guardaba las páginas VISITADAS, pero un día: con la lista
 * escrita el jueves y la compra el sábado, en el súper salía «Sin conexión». Estas
 * se guardan aparte, se haya entrado en ellas o no, y se renuevan mientras se usa
 * la app.
 *
 * Y se guardan CON SUS ARCHIVOS. Cada despliegue les cambia el nombre, y el
 * service worker de la versión nueva tira los de la anterior: sin ellos la página
 * se vería, pero no respondería a ningún toque. No hace falta ni abrir la app para
 * llegar a eso, porque un aviso push ya le hace al navegador buscar versión nueva.
 *
 * Aquí solo va la PÁGINA: catálogo, pasillos, tiendas. Lo que se ha apuntado o
 * marcado después está en la copia de la lista (`list-copy.ts`), que es más nueva
 * y se pinta encima.
 *
 * Lo ejecuta el service worker (`app/sw.ts`), que sigue vivo aunque se cierre la
 * app a medias; la app solo le dice cuándo es buen momento (`ListSyncAgent`). Sin
 * React ni Serwist, para poder comprobarlo con `npm run check:lista`.
 */

const PAGES = ["/lista", "/lista/compra"];

export const isListPage = (pathname: string): boolean =>
  PAGES.includes(pathname);

/** El mensaje con el que la app pide que se guarden. */
export const SAVE_LIST_PAGES = "SAVE_LIST_PAGES";
export type SaveListPagesMessage = {
  type: typeof SAVE_LIST_PAGES;
  householdId: string;
};

/**
 * Atributo que solo lleva una página CON la lista (`ListSyncNotice`). «No se pudo
 * cargar» también responde 200, y guardarla encima de una buena dejaría sin lista
 * justo cuando hace falta.
 *
 * Su valor es el sprite de los iconos, que no sale en ningún otro sitio del HTML: los
 * dibujos vienen dentro. Sin él, lo que se pinte ya sin cobertura (una fila que pasa
 * al carro) saldría sin dibujo, y en Nivel el dibujo es la casilla.
 */
export const LIST_PAGE_MARK = "data-lista-cargada";

/** Sin «precache» en el nombre: `clearLocalAppData` borra todas las demás. */
const CACHE = "fg-lista";
/** De qué hogar son: al cambiar de casa no se puede enseñar la lista de la otra. */
const OWNER = "/__hogar";
/** Cuándo se guardó, con el reloj del móvil. */
const SAVED_AT = "x-guardada";

/** Mientras sea más nueva que esto no se vuelve a pedir. */
const FRESH_MS = 60 * 60 * 1000;
/** Más vieja que esto no se enseña. */
const MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 20_000;

const ageOf = (saved: Response) =>
  Date.now() - Number(saved.headers.get(SAVED_AT));

/** La página guardada, si la hay y no es demasiado vieja. */
export async function savedListPage(
  pathname: string,
): Promise<Response | undefined> {
  const saved = await caches.match(pathname, { cacheName: CACHE });
  return saved && ageOf(saved) < MAX_AGE_MS ? saved : undefined;
}

/** Uno de los archivos guardados con ellas. */
export const savedListAsset = (
  pathname: string,
): Promise<Response | undefined> =>
  caches.match(pathname, { cacheName: CACHE });

/** Los archivos que nombra una página: en sus etiquetas y en los datos de Next. */
const assetsIn = (html: string): string[] => [
  ...new Set(html.match(/\/_next\/static\/[^"'\\\s?]+\.(?:js|css|svg)/g)),
];

/**
 * Copia a `cache` los archivos de una página, de los que el service worker ya
 * tiene en el móvil. Si le falta alguno, ninguno.
 */
async function saveAssets(cache: Cache, html: string): Promise<boolean> {
  const urls = assetsIn(html);
  const assets = await Promise.all(urls.map((url) => caches.match(url)));
  if (!assets.every((asset) => asset !== undefined)) return false;
  await Promise.all(urls.map((url, i) => cache.put(url, assets[i])));
  return true;
}

/** Tira los archivos de versiones anteriores que ya no usa ninguna. */
async function dropUnused(cache: Cache): Promise<void> {
  const used = new Set([OWNER, ...PAGES]);
  for (const page of PAGES) {
    const html = (await (await cache.match(page))?.text()) ?? "";
    for (const url of assetsIn(html)) used.add(url);
  }
  for (const key of await cache.keys()) {
    if (!used.has(new URL(key.url).pathname)) await cache.delete(key);
  }
}

async function save(householdId: string): Promise<void> {
  // Se abre una vez y se usa esa: si se cierra la sesión a mitad, borrar la caché
  // la deja suelta y lo que falte por escribir no va a ninguna parte.
  const cache = await caches.open(CACHE);
  const owner = await (await cache.match(OWNER))?.text();
  if (owner !== householdId) {
    for (const key of await cache.keys()) await cache.delete(key);
    await cache.put(OWNER, new Response(householdId));
  }

  let renewed = false;
  for (const page of PAGES) {
    const saved = await cache.match(page);
    const age = saved ? ageOf(saved) : -1;
    // `>= 0`: con el reloj del móvil atrasado parecería nueva para siempre.
    if (age >= 0 && age < FRESH_MS) continue;

    const response = await fetch(page, {
      headers: { accept: "text/html" },
      // Sin sesión, el proxy manda a la página de entrar: no hay que seguirlo.
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    const html = await response.text();
    if (!html.includes(LIST_PAGE_MARK)) return;
    // Recién desplegada una versión manda aún el service worker de la anterior,
    // que no tiene los archivos de esta. Se queda la que había, y la app lo pide
    // otra vez en cuanto entra el nuevo.
    if (!(await saveAssets(cache, html))) return;

    // Las cabeceras viajan con ella: la CSP es una.
    const headers = new Headers(response.headers);
    headers.set(SAVED_AT, String(Date.now()));
    await cache.put(page, new Response(html, { headers }));
    renewed = true;
  }
  if (renewed) await dropUnused(cache);
}

let last: Promise<void> = Promise.resolve();

/**
 * Guarda las que falten o se hayan quedado viejas. De una en una: dos a la vez con
 * un cambio de hogar entre medias mezclarían las páginas de las dos casas.
 */
export function saveListPages(householdId: string): Promise<void> {
  last = last.then(() => save(householdId)).catch(() => {});
  return last;
}
