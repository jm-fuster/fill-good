import { askOnReturn, panelEntries } from "./panel-history";

/**
 * Salir de una pantalla sin que el «atrás» del móvil vuelva a ella (sin React: lo usa
 * `useLeave`).
 *
 * Con un enlace normal, la flecha «← Menús» pone Menús encima de la pantalla que se deja:
 * el siguiente «atrás» la trae otra vez, y el de después vuelve a Menús. Aquí, si se va a
 * la de justo detrás, se retrocede hasta ella, que además está como se dejó: la misma
 * semana y por donde se iba. Si se ha venido de otro sitio, ocupa el lugar de esta.
 *
 * Qué hay detrás lo dice la Navigation API, que en los iPhone llegó con iOS 26.2. Donde no
 * está, ocupa el lugar siempre: puede salir dos veces seguidas la misma pantalla, pero no
 * la que se acaba de dejar. Lo fija `check:atras`.
 */

/** Lo que se espera a que el navegador retroceda. */
const GOING_MS = 1000;

/** Desde cuándo está retrocediendo. */
let goingSince = -Infinity;

function goBack(steps: number, then?: () => void) {
  goingSince = performance.now();
  window.addEventListener(
    "popstate",
    () => {
      goingSince = -Infinity;
      then?.();
    },
    { once: true },
  );
  window.history.go(-steps);
}

/**
 * Cuánto hay que retroceder para estar en `target`, si es la pantalla de justo detrás, y
 * cuántas entradas tiene la de ahora encima de la suya: la de un panel abierto, o las de
 * los otros meses del resumen.
 */
function lookBehind(target: URL): { steps: number; extra: number } {
  const here = window.navigation?.currentEntry;
  if (!here) return { steps: 0, extra: panelEntries() };

  // A una de antes de cargar la página no se retrocede: el navegador la cargaría entera,
  // y sin la ficha que se le pide.
  const pages = window.navigation
    .entries()
    .slice(0, here.index + 1)
    .map(({ url, sameDocument }) => (url && sameDocument ? new URL(url) : null));
  const isAt = (i: number, { pathname }: { pathname: string }) =>
    pages[i]?.pathname === pathname;
  const asks = (i: number) =>
    pages[i]?.search || pages[i]?.hash.replace("#", "?") || "";

  let first = here.index;
  while (isAt(first - 1, window.location)) first -= 1;
  const extra = here.index - first;

  let behind = first - 1;
  if (!isAt(behind, target)) return { steps: 0, extra };
  // La de un panel que se dejó puesto (`keepPanel`) va encima de la de su pantalla.
  if (pages[behind]?.hash && isAt(behind - 1, target)) behind -= 1;
  if (target.search && asks(behind) !== target.search) {
    // Con otros datos es otra pantalla. Sin ninguno, es la misma y falta pedirle el panel.
    if (asks(behind)) return { steps: 0, extra };
    askOnReturn(target);
  }
  return { steps: here.index - behind, extra };
}

/**
 * Sale hacia `href`. `replace` es la navegación de Next, para cuando no está detrás.
 * Devuelve si ha retrocedido: entonces lo que se ve es lo que Next tenía guardado.
 */
export function leavePage(
  href: string,
  replace: (href: string) => void,
): boolean {
  const target = new URL(href, window.location.href);
  // Un segundo toque, antes de que el navegador retroceda o de que se vea la otra: sin
  // esto se iría una pantalla más atrás.
  if (
    performance.now() - goingSince < GOING_MS ||
    target.pathname === window.location.pathname
  ) {
    return false;
  }

  const { steps, extra } = lookBehind(target);
  if (steps > 0) {
    goBack(steps);
    return true;
  }
  // La entrada de un panel abierto se gasta antes, o se quedaría esta pantalla debajo.
  if (extra > 0) goBack(extra, () => replace(href));
  else replace(href);
  return false;
}
