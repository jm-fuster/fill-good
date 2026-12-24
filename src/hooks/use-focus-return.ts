import * as React from "react";

import { isTextField } from "./use-keyboard-inset";

/**
 * De dónde se abrió un panel, para devolver ahí el foco al cerrarlo.
 *
 * Radix solo sabe devolverlo a su propio `Trigger`, y los paneles de la app se
 * abren con `open`: al cerrarlos el foco caía al principio de la página, y quien
 * va con teclado o con lector de pantalla tenía que volver a buscar el producto
 * por el que iba.
 */

const FOCUSABLE = "a[href], button, input, select, textarea, [tabindex]";

/** Los controles por los que pasa el tabulador, en orden. */
export function tabbableIn(root: ParentNode): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (element) => element.tabIndex >= 0,
  );
}

/**
 * Por dónde ha ido pasando el usuario, de lo último a lo primero. No basta con
 * mirar `document.activeElement` al abrir: Safari no da el foco a un botón al
 * tocarlo, un botón que se pone a cargar se deshabilita y lo pierde antes de que
 * salga el panel, y si se abre desde un desplegable, el foco está en una opción
 * que ya no va a existir (al que hay que volver es al botón del desplegable).
 */
let trail: HTMLElement[] = [];
const TRAIL_LENGTH = 10;

function remember(event: Event) {
  if (!(event.target instanceof Element)) return;
  const element = event.target.closest<HTMLElement>(FOCUSABLE);
  // Con `tabIndex` negativo son contenedores (el de la página, el de un panel):
  // tocar en un hueco vacío no es estar en ningún sitio.
  if (!element || element.tabIndex < 0) return;
  const others = trail.filter((e) => e !== element && e.isConnected);
  trail = [element, ...others].slice(0, TRAIL_LENGTH);
}

if (typeof document !== "undefined") {
  document.addEventListener("click", remember, true);
  document.addEventListener("focusin", remember, true);
}

/** Sitios a los que volver, del mejor al peor, y la página en la que están. */
type ReturnPoint = { pathname: string; candidates: HTMLElement[] };

function markReturnPoint(): ReturnPoint {
  const places = trail.filter((e) => e.isConnected && !e.closest("[role=menu]"));
  const [opener] = places;
  // Quien lo abrió puede haber desaparecido al cerrar: se borra un producto
  // desde su propia ficha. Entonces toca lo que tenía al lado —primero lo de
  // después—, y para saber qué era hay que mirarlo ahora.
  const around = opener?.closest<HTMLElement>("[role=dialog], main");
  const all = around ? tabbableIn(around) : [];
  const at = all.indexOf(opener);
  return {
    pathname: window.location.pathname,
    candidates: [
      ...places.slice(0, 1),
      ...all.slice(at + 1),
      ...all.slice(0, Math.max(at, 0)).reverse(),
      ...places.slice(1),
    ],
  };
}

/** Cuánto se vigila que el sitio al que se ha vuelto no desaparezca. */
const WATCH_MS = 5000;

/** Devuelve el foco y dice si lo ha hecho. */
function goBack(point: ReturnPoint): boolean {
  const { pathname, candidates } = point;
  // Se cerró porque se fue a otra pantalla, o el foco ya está en otro sitio
  // (otro panel abierto a la vez, un campo que alguien enfocó aposta).
  if (window.location.pathname !== pathname) return false;
  const { activeElement } = document;
  if (activeElement && activeElement !== document.body) return false;

  // Con el dedo, enfocar un campo de texto abre el teclado sin pedirlo.
  const touch = window.matchMedia("(pointer: coarse)").matches;
  const place = candidates.find((element) => {
    if (!element.isConnected || (touch && isTextField(element))) return false;
    // Uno oculto o deshabilitado no lo coge: se prueba con el siguiente.
    element.focus({ preventScroll: true });
    return document.activeElement === element;
  });
  if (!place) return false;

  // Lo borrado puede irse de la pantalla un momento DESPUÉS de cerrarse el panel
  // (llega con la respuesta del servidor) y llevarse el foco: se sigue buscando.
  const observer = new MutationObserver(() => {
    if (place.isConnected) return;
    stop();
    goBack(point);
  });
  const timer = setTimeout(stop, WATCH_MS);
  function stop() {
    observer.disconnect();
    clearTimeout(timer);
  }
  observer.observe(document.body, { childList: true, subtree: true });
  return true;
}

/** Los dos avisos de foco de un `Dialog` de Radix (y de vaul, que es uno). */
export function useFocusReturn() {
  const point = React.useRef<ReturnPoint | null>(null);
  return {
    onOpenAutoFocus: () => {
      point.current = markReturnPoint();
    },
    onCloseAutoFocus: (event: Event) => {
      if (!point.current || !goBack(point.current)) return;
      event.preventDefault();
      point.current = null;
    },
  };
}
