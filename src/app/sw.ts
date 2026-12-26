import type {
  PrecacheEntry,
  SerwistGlobalConfig,
  StrategyHandler,
} from "serwist";
import {
  CacheableResponsePlugin,
  ExpirationPlugin,
  NetworkFirst,
  NetworkOnly,
  Serwist,
  StaleWhileRevalidate,
  Strategy,
} from "serwist";
import { defaultCache } from "@serwist/next/worker";

import { isInvitePage } from "@/features/household/invite-link";
import {
  isListPage,
  SAVE_LIST_PAGES,
  savedListAsset,
  savedListPage,
  saveListPages,
  type SaveListPagesMessage,
} from "@/features/shopping-list/saved-pages";
import { SHARE_CACHE, SHARE_KEY } from "@/lib/share-target";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

/** Scripts de entrada de Clerk enlazados por versión mayor (ver abajo). */
const CLERK_ENTRY_SCRIPT =
  /^\/npm\/@clerk\/(clerk-js|ui)@\d+\/dist\/(clerk|ui)\.browser\.js$/;

// --- Cobertura mala ---------------------------------------------------------
// Dentro de un súper lo normal no es quedarse sin red, sino que haya rayas y no
// conteste nadie. Serwist espera a la red SIN LÍMITE salvo que se le diga otra
// cosa, así que la app se quedaba en blanco teniendo la página guardada en el
// móvil.

/** Cuánto se espera a la red antes de enseñar la página guardada. */
const PATIENCE_MS = 8_000;
/**
 * Menos con la lista, que se pone al día sola en cuanto hay red, y con la raíz,
 * que solo redirige: ninguna de las dos engaña a nadie por ser de hace un rato.
 */
const SHORT_PATIENCE_MS = 4_000;
/**
 * Y casi nada si acaba de no contestar: abrir la app y entrar en la lista son
 * cuatro peticiones seguidas, y esperar lo mismo en cada una suma veinte segundos.
 */
const SILENT_PATIENCE_MS = 1_000;
const SILENT_FOR_MS = 20_000;

let silentAt = 0;

/** Lo que conteste la red, o null si falla o no contesta a tiempo. */
async function inTime(
  network: Promise<Response>,
  patience: number,
): Promise<Response | null> {
  const silent = Date.now() - silentAt < SILENT_FOR_MS;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(
      () => {
        silentAt = Date.now();
        resolve(null);
      },
      silent ? SILENT_PATIENCE_MS : patience,
    );
  });
  const answer = network.then((response) => {
    silentAt = 0;
    return response;
  });
  try {
    return await Promise.race([answer, timeout]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Una página entera: la de la red y, si no llega a tiempo, la guardada. Sin
 * ninguna guardada se sigue esperando a la red, y si falla sale `/offline` (lo
 * pone `fallbacks`, más abajo).
 */
class PageStrategy extends Strategy {
  protected async _handle(request: Request, handler: StrategyHandler) {
    const { pathname } = new URL(request.url);
    const list = isListPage(pathname);
    // Las de la lista no se guardan al pasar por aquí, sino en `saveListPages`,
    // que comprueba antes que sirvan. Y una invitación, nunca: cambia en cuanto
    // creas la cuenta, y con poca cobertura la copia te mandaría crearla otra vez.
    const network =
      list || isInvitePage(pathname)
        ? handler.fetch(request)
        : handler.fetchAndCachePut(request);
    const short = list || pathname === "/";
    return (
      (await inTime(network, short ? SHORT_PATIENCE_MS : PATIENCE_MS)) ??
      (await this.saved(request, handler, pathname)) ??
      network
    );
  }

  private async saved(
    request: Request,
    handler: StrategyHandler,
    pathname: string,
  ) {
    if (isListPage(pathname)) return savedListPage(pathname);
    // Abrir la app sin cobertura lleva a la lista: es lo que funciona entero así,
    // y en el súper es lo que se busca. El Hoy guardado podría ser el de ayer.
    if (pathname === "/" && (await savedListPage("/lista"))) {
      return Response.redirect(new URL("/lista", self.location.origin).href);
    }
    return handler.cacheMatch(request);
  }
}

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  // navigationPreload DEBE quedar desactivado: con Clerk, en frío el proxy
  // responde a las navegaciones/RSC de rutas protegidas con una redirección
  // (handshake de sesión). La precarga la captura como respuesta `opaqueredirect`
  // y NetworkFirst la devuelve al respondWith de una navegación en modo
  // `redirect: "follow"` → el navegador lanza "network error" y la página no
  // carga (salta la barrera "No se pudo cargar"). Sin precarga, el fetch de
  // NetworkFirst sigue la redirección de Clerk con normalidad.
  navigationPreload: false,
  runtimeCaching: [
    // Los dos scripts de entrada de Clerk (clerk-js y su UI). Clerk los enlaza
    // por versión MAYOR (`@clerk/clerk-js@6/…`), y esa URL es una redirección
    // con `no-store` a la versión exacta: la `defaultCache` los pasaba por su
    // NetworkFirst de terceros, así que CADA apertura de la app pagaba ese
    // viaje (~75 ms con fibra, más con datos) antes de poder arrancar la
    // sesión en el navegador. Con StaleWhileRevalidate se sirven del
    // dispositivo al instante y la redirección se hace en segundo plano: una
    // versión nueva de Clerk entra en la apertura siguiente, como pasaría con
    // cualquier caché HTTP. Son estáticos públicos (nada personal), y aun así
    // el cierre de sesión borra esta caché como las demás.
    //
    // Es seguro servir una copia vieja porque los dos scripts reescriben su
    // ruta de trozos a SU versión exacta (`…/@clerk/ui@1.40.0/dist/…`): una
    // copia en caché nunca pide trozos de otra versión.
    //
    // Solo esas dos URLs, y solo respuestas CORS 200. Los trozos ya llevan la
    // versión exacta y Clerk los sirve con un año de caché HTTP, así que no
    // ganan nada aquí; y como los pide sin `crossorigin`, llegan OPACOS, y
    // Chrome cuenta cada respuesta opaca con relleno en la cuota: medido, una
    // regla para todo `/npm/@clerk/` subía el almacenamiento a 110 MB.
    {
      matcher: ({ url, sameOrigin }) =>
        !sameOrigin && CLERK_ENTRY_SCRIPT.test(url.pathname),
      handler: new StaleWhileRevalidate({
        cacheName: "clerk-scripts",
        plugins: [
          new CacheableResponsePlugin({ statuses: [200] }),
          new ExpirationPlugin({
            maxEntries: 4,
            maxAgeSeconds: 7 * 24 * 60 * 60,
          }),
        ],
      }),
    },
    // El resto de terceros: la misma regla que trae la `defaultCache`
    // (NetworkFirst, 32 entradas, una hora), pero guardando SOLO respuestas
    // 200. La de Serwist guarda también las OPACAS (status 0, las de peticiones
    // sin CORS), y Chrome cuenta cada una con varios MB de relleno en la cuota:
    // los trozos de la UI de Clerk llegan así, y con solo abrir /sign-in
    // quedaban diez y la app pasaba de 100 MB de almacenamiento (medido el
    // 10-oct-2026). No aportaban nada: llevan la versión exacta en la URL y un
    // año de caché HTTP. Las opacas que ya haya en un móvil se van solas, porque
    // la caché y su caducidad de una hora son las mismas.
    //
    // Va delante de `...defaultCache` y en la práctica sustituye a la suya: con
    // una URL de terceros, las reglas por expresión regular de Serwist solo
    // casan si lo hacen desde el principio de la URL, así que delante de la
    // suya solo estaban las de Google Fonts, que la app no usa (next/font sirve
    // las fuentes desde el propio dominio y la CSP no deja cargar otras).
    {
      matcher: ({ sameOrigin }) => !sameOrigin,
      handler: new NetworkFirst({
        cacheName: "cross-origin",
        networkTimeoutSeconds: 10,
        plugins: [
          new CacheableResponsePlugin({ statuses: [200] }),
          new ExpirationPlugin({ maxEntries: 32, maxAgeSeconds: 60 * 60 }),
        ],
      }),
    },
    // Las páginas de la app. Mismo sitio y misma caducidad que les da la
    // `defaultCache` (la regla que llama `others`), que es donde las deja
    // `PageCacheOnVisit`; lo que cambia es que aquí la espera tiene un límite. El
    // 0 es una redirección, la de `/` a `/hoy`: sin guardarla, y mientras no
    // haya una lista que abrir, la app instalada no arrancaría sin red.
    {
      matcher: ({ request, url, sameOrigin }) =>
        sameOrigin &&
        request.destination === "document" &&
        !url.pathname.startsWith("/api/"),
      handler: new PageStrategy({
        cacheName: "others",
        plugins: [
          new CacheableResponsePlugin({ statuses: [0, 200] }),
          new ExpirationPlugin({
            maxEntries: 32,
            maxAgeSeconds: 24 * 60 * 60,
          }),
        ],
      }),
    },
    // Entrar en la lista desde dentro de la app. Next no pide la página, sino sus
    // datos, y eso no se guarda; pero si le fallan, carga la página entera, que sí
    // lo está. Así que se le hace fallar a tiempo en vez de dejarlo esperando.
    {
      matcher: ({ request, url, sameOrigin }) =>
        sameOrigin &&
        isListPage(url.pathname) &&
        request.headers.get("RSC") === "1" &&
        !request.headers.has("Next-Router-Prefetch"),
      handler: async ({ request, url }) => {
        const network = fetch(request);
        const response = await inTime(network, SHORT_PATIENCE_MS);
        if (response) return response;
        const saved = await savedListPage(url.pathname);
        return saved ? Response.error() : network;
      },
    },
    // Los archivos de la versión en marcha los sirve el precache, así que aquí solo
    // llegan los de otra: los de la lista guardada antes de actualizarse la app.
    {
      matcher: ({ url, sameOrigin }) =>
        sameOrigin && /^\/_next\/static\/.+\.(js|css|svg)$/.test(url.pathname),
      handler: async ({ request, url }) =>
        (await savedListAsset(url.pathname)) ?? fetch(request),
    },
    // Preguntarle al servidor cómo va algo (`fetchWithSession`) no puede contestarse
    // con lo que dijo hace un rato, y la `defaultCache` guarda las lecturas de `/api/`
    // y da la guardada cuando no hay red. La foto del menú se pide sin `no-store` y
    // sigue como estaba.
    {
      matcher: ({ request, url, sameOrigin }) =>
        sameOrigin &&
        url.pathname.startsWith("/api/") &&
        request.cache === "no-store",
      handler: new NetworkOnly(),
    },
    ...defaultCache,
  ],
  fallbacks: {
    entries: [
      {
        url: "/offline",
        matcher: ({ request }) => request.destination === "document",
      },
    ],
  },
});

// --- Web Share Target (M10b) ------------------------------------------------
// El ticket compartido desde la galería se recoge AQUÍ y no en el servidor.
// Llegando al route handler (`/escanear/compartir`) iba el original sin
// comprimir —una foto de móvil pasa con facilidad del límite de 4,5 MB de
// Vercel, y ahí el POST muere antes de llegar a la app— y sin orientación:
// quitar el EXIF (privacidad) se llevaba también el giro, y la IA recibía el
// ticket tumbado. Se guarda en la caché y se redirige a /escanear, donde pasa
// por la misma `compressImage` que una foto normal, que aplica la orientación.
// Sin service worker (primera visita, navegador sin soporte) el POST sigue
// llegando al route handler, que queda de reserva.
// Va ANTES de los listeners de Serwist: el primero que llama a respondWith
// gana.
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (
    event.request.method !== "POST" ||
    url.origin !== self.location.origin ||
    url.pathname !== "/escanear/compartir"
  ) {
    return;
  }
  event.respondWith(
    (async () => {
      try {
        const form = await event.request.formData();
        const file = form.get("file");
        if (file instanceof File && file.size > 0) {
          const cache = await caches.open(SHARE_CACHE);
          await cache.put(
            SHARE_KEY,
            new Response(file, {
              headers: {
                "content-type": file.type || "application/octet-stream",
                "x-filename": encodeURIComponent(file.name || "ticket"),
              },
            }),
          );
          return Response.redirect(
            new URL("/escanear?compartido=1", self.location.origin).href,
            303,
          );
        }
      } catch {
        // Cae abajo: la pantalla de escanear dice que no llegó nada.
      }
      return Response.redirect(
        new URL("/escanear?compartido=vacio", self.location.origin).href,
        303,
      );
    })(),
  );
});

serwist.addEventListeners();

// --- La lista sin cobertura -------------------------------------------------
// La app avisa de cuándo es buen momento para guardar sus páginas.
self.addEventListener("message", (event) => {
  const message = event.data as Partial<SaveListPagesMessage> | null;
  if (message?.type !== SAVE_LIST_PAGES || !message.householdId) return;
  event.waitUntil(saveListPages(message.householdId));
});

// --- Web Push (M10c) -------------------------------------------------------
// Muestra la notificación recibida. El payload es el JSON que envía el servidor
// (lib/push/send.ts): { title, body, url?, tag? }. Si no hay datos, un aviso
// genérico para no fallar en silencio.
self.addEventListener("push", (event) => {
  let data: { title?: string; body?: string; url?: string; tag?: string } = {};
  try {
    if (event.data) data = event.data.json();
  } catch {
    // Payload no-JSON: se ignora y se usa el genérico.
  }
  const title = data.title ?? "Fill Good";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body ?? "",
      tag: data.tag,
      icon: "/icons/icon-192.png",
      // De este Android solo pinta la silueta (ver `scripts/gen-brand.mjs`).
      badge: "/icons/badge-96.png",
      data: { url: data.url ?? "/" },
    }),
  );
});

// Solo navegamos a rutas del propio origen: aunque el payload lo firma el
// servidor (VAPID), restringir a same-origin evita abrir URLs externas si el
// dato llegara manipulado (defensa en profundidad).
function safeInAppUrl(raw: unknown): string {
  if (typeof raw !== "string" || raw.length === 0) return "/";
  try {
    const u = new URL(raw, self.location.origin);
    return u.origin === self.location.origin ? u.pathname + u.search + u.hash : "/";
  } catch {
    return "/";
  }
}

// Al tocar la notificación: enfoca una pestaña abierta de la app o abre una.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = safeInAppUrl((event.notification.data as { url?: unknown } | null)?.url);
  event.waitUntil(
    (async () => {
      const clientsArr = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      const client = clientsArr[0] as WindowClient | undefined;
      if (client) {
        await client.focus();
        await client.navigate(url);
        return;
      }
      await self.clients.openWindow(url);
    })(),
  );
});
