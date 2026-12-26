/**
 * Borra los datos del hogar que la PWA deja en el dispositivo, para que no
 * sobrevivan al cierre de sesión ni al borrado de cuenta. Incluye la
 * suscripción a notificaciones, que no es un dato guardado en el dispositivo
 * pero sí un canal abierto hacia él: mientras vive, sigue trayendo avisos del
 * hogar a una pantalla que ya es de otra persona.
 *
 * Motivación (auditoría de privacidad jul-2026): el service worker (Serwist,
 * `defaultCache`) cachea con NetworkFirst las páginas RSC/HTML y las respuestas
 * de `/api/*` autenticadas (p. ej. la imagen del menú del hogar) hasta 24 h. Sin
 * esta purga, en un dispositivo compartido otra persona podía poner el navegador
 * offline tras el logout y ver el inventario, la lista, los tickets o el menú
 * del usuario anterior (arts. 5.1.f y 32 RGPD). La caché es técnica y exenta de
 * consentimiento; el problema era de confidencialidad, no de cookies.
 *
 * Se conserva el **precache** de Serwist (los estáticos y la página
 * `/offline`): borrarlo dejaría la app sin poder servir esa página ni
 * arrancar sin red hasta el siguiente ciclo del SW, y no contiene datos
 * personales. Todo lo demás (páginas, RSC, api, cross-origin, fuentes) se
 * regenera con la primera navegación online del siguiente usuario.
 *
 * Best-effort: cualquier fallo se traga en silencio para no bloquear jamás el
 * cierre de sesión, que es lo prioritario.
 */

import { deletePushSubscriptionAction } from "@/features/push/actions";
import { PENDING_PREFIX } from "@/features/shopping-list/storage-keys";
import { UNSAVED_PREFIXES } from "@/lib/unsaved";

/** Subcadena que identifica la caché de precache de Serwist, que NO se borra. */
const PRESERVED_CACHE_SUBSTRING = "precache";

/**
 * Prefijos de claves de localStorage que guardan estado del hogar y deben
 * limpiarse. `theme` (next-themes) queda fuera a propósito: es una preferencia
 * del dispositivo, no un dato del hogar. Y `inventario:collapsed:*` también:
 * qué secciones tienes plegadas no dice nada de nadie. Ni `instalar:`, que solo
 * guarda hasta cuándo no volver a ofrecer la instalación. Ni `sin-cuenta:`, que es
 * la lista de quien no ha entrado: no es de ningún hogar ni está en otro sitio.
 *
 * Una pantalla nueva que guarde algo del hogar en el dispositivo tiene que
 * añadir aquí su prefijo, porque `/privacidad` §10 promete que al cerrar sesión
 * se borra. `cocinar:` —el paso de la receta que se está cocinando, del modo
 * cocinado de ago-2026— nació sin entrar en esta lista, y la promesa estuvo en
 * falso hasta sep-2026. Se lleva por delante también `cocinar:silencio`, que es
 * una preferencia, igual que `lista:` ya se llevaba `lista:grouped`: un prefijo
 * por pantalla se mantiene solo; una lista de excepciones, no.
 */
const HOUSEHOLD_LOCALSTORAGE_PREFIXES = [
  "lista:",
  "cocinar:",
  "al-dia:",
  ...UNSAVED_PREFIXES,
];

/** Lo que no se pierde aunque la sesión se acabe sola: solo está en este dispositivo. */
const UNSENT_PREFIXES = [PENDING_PREFIX, ...UNSAVED_PREFIXES];

/**
 * Cancela la suscripción push de ESTE dispositivo: borra la fila del servidor y
 * suelta el endpoint en el navegador.
 *
 * Sin esto la suscripción sobrevive al cierre de sesión con su `household_id`
 * dentro, así que en un dispositivo compartido el cron nocturno le sigue
 * enseñando al SIGUIENTE usuario qué caduca en el hogar del anterior — la misma
 * fuga de confidencialidad que motivó la purga de cachés, por otra puerta.
 *
 * Y hay un segundo daño, menos visible: el endpoint lo emite el NAVEGADOR, no
 * la sesión. Si no se suelta, el `pushManager.subscribe()` del siguiente
 * usuario devuelve exactamente el mismo, y su upsert choca contra la fila del
 * anterior, que la RLS no le deja tocar: «No se pudo guardar la suscripción»
 * cada vez que lo intente, sin ninguna salida desde la interfaz.
 *
 * Se llama antes del signOut porque borrar la fila necesita la sesión que
 * estamos a punto de cerrar.
 */
async function clearPushSubscription(): Promise<void> {
  try {
    if (!("serviceWorker" in navigator)) return;
    // `getRegistration()` y no `ready`: sin service worker registrado, `ready`
    // es una promesa que no resuelve nunca y dejaría el logout colgado.
    const registration = await navigator.serviceWorker.getRegistration();
    const subscription = await registration?.pushManager.getSubscription();
    if (!subscription) return;

    // Los dos borrados van por separado a propósito: si el del servidor falla
    // (sin red), soltar el endpoint sigue siendo lo correcto — la fila que
    // queda apunta a un destino muerto y se limpia sola con el primer 410.
    try {
      await deletePushSubscriptionAction(subscription.endpoint);
    } catch {
      // Sin red: seguimos adelante con el del navegador.
    }
    await subscription.unsubscribe();
  } catch {
    // Sin permiso, sin PushManager o error transitorio: best-effort.
  }
}

/**
 * `keepUnsent`: que se quede lo hecho en la lista sin cobertura y todavía por
 * enviar, y lo que se dejó sin guardar en una receta o en un ticket. Es para cuando la
 * sesión se acaba sola: al volver del súper con ella caducada, borrarlo dejaría sin
 * marcar la compra entera. No lo ve nadie más: lo de la lista solo se envía a su lista, y
 * si quien entra después no es de ese hogar, se descarta; lo demás lleva en el nombre el
 * hogar, la receta o el ticket, y solo sale ahí.
 */
export async function clearLocalAppData({ keepUnsent = false } = {}): Promise<void> {
  // Suscripción push (fila en servidor + endpoint del navegador). Va primero
  // porque es lo único de aquí que necesita la sesión todavía abierta.
  await clearPushSubscription();

  // Cache Storage del service worker (páginas, RSC, /api, cross-origin, fuentes).
  try {
    if (typeof caches !== "undefined") {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => !key.includes(PRESERVED_CACHE_SUBSTRING))
          .map((key) => caches.delete(key)),
      );
    }
  } catch {
    // API de Cache no disponible o error transitorio: no bloqueamos el logout.
  }

  // localStorage con estado del hogar (deja intactas las preferencias de tema).
  try {
    if (typeof localStorage !== "undefined") {
      for (const key of Object.keys(localStorage)) {
        if (keepUnsent && UNSENT_PREFIXES.some((prefix) => key.startsWith(prefix))) {
          continue;
        }
        if (HOUSEHOLD_LOCALSTORAGE_PREFIXES.some((prefix) => key.startsWith(prefix))) {
          localStorage.removeItem(key);
        }
      }
    }
  } catch {
    // Idem: best-effort.
  }
}
