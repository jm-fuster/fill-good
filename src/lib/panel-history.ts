/**
 * El «atrás» del móvil con un panel abierto (sin React: lo usa `ResponsiveModal`).
 *
 * Mientras está abierto, el panel tiene una entrada propia en el historial, encima de la
 * de su pantalla. «Atrás» la gasta y lo cierra, en vez de irse. Lo difícil es que esa
 * entrada no se quede ahí sin panel: no da ningún error, es un «atrás» que no hace nada.
 * Lo fija `check:atras`, que imita lo que Next le hace al historial.
 *
 * Con varios paneles uno encima de otro, un solo «atrás» puede cerrar más de uno, porque
 * cada uno escucha por su cuenta. Es una de las razones por las que no se anidan.
 */

/** Lo que se apunta en la entrada de un panel para reconocerla. */
type PanelState = { fgSheetId?: string } | null;

/** Las marcas de los paneles que están abiertos ahora mismo. */
const open = new Set<string>();

/** La del que se acaba de cerrar, mientras su entrada sigue ahí. */
let closing: string | null = null;

/** La marca de la entrada de un panel que se dejó puesto (`keepPanel`). */
const KEPT = "kept";

/** Cuántos paneles tienen su entrada encima de la de la pantalla. */
export const panelEntries = () => open.size;

/** De qué panel es la entrada en la que se está, si es de alguno. */
const markHere = () => (window.history.state as PanelState)?.fgSheetId;

const newMark = () =>
  "randomUUID" in crypto ? crypto.randomUUID() : `sheet-${performance.now()}`;

/** Le da su entrada a un panel que se abre. Lo que devuelve es para cuando se cierra. */
export function openPanelEntry(onBack: () => void): () => void {
  const { history } = window;
  const mark = newMark();

  // Si se está en la entrada de un panel que ya no está (se acaba de cerrar, se ha vuelto
  // a ella o se ha recargado con él abierto), vale esa: con otra encima, no haría nada.
  const left = markHere();
  if (closing !== null || (left !== undefined && !open.has(left))) {
    history.replaceState({ fgSheetId: mark }, "");
  } else {
    history.pushState({ fgSheetId: mark }, "");
  }
  closing = null;
  open.add(mark);

  // Next escribe el estado entero al completar una navegación, y la revalidación de una
  // Server Action lo es: se lleva la marca con el panel abierto. Entonces la entrada es la
  // nuestra si ni la dirección ni cuántas hay han cambiado.
  const { href } = window.location;
  const { length } = history;
  const isOurs = () => {
    const here = markHere();
    return (
      here === mark ||
      (here === undefined &&
        window.location.href === href &&
        history.length === length)
    );
  };

  let over = false;

  /*
    Irse a otra pantalla desde el panel. Next pondría la nueva encima de su entrada, que se
    quedaría ahí: al volver, el primer «atrás» lleva a la pantalla y el segundo, a la misma
    pantalla. Por eso la nueva ocupa el sitio del panel. Se hace aquí y no en cada enlace
    porque también se sale con `router.push` o porque lo dice el servidor.
  */
  const push = history.pushState;
  const pushOver: History["pushState"] = (data, unused, url) => {
    if (!over && url && isOurs()) history.replaceState(data, unused, url);
    else push.call(history, data, unused, url);
  };
  history.pushState = pushOver;

  const onPop = () => {
    over = true;
    onBack();
  };
  window.addEventListener("popstate", onPop);

  return () => {
    window.removeEventListener("popstate", onPop);
    open.delete(mark);
    if (history.pushState === pushOver) history.pushState = push;
    // Cerrado con un botón, arrastrándolo o tocando fuera: su entrada sobra. Si se cierra
    // porque se ha ido a otra pantalla, la de arriba ya no es la suya.
    if (!over && isOurs()) {
      // Por si otro se abre a la vez, que se la queda: el paso atrás llegaría con ese ya
      // abierto y lo cerraría. En desarrollo pasaba con todos, que React monta dos veces.
      closing = mark;
      queueMicrotask(() => {
        if (closing !== mark) return;
        closing = null;
        history.back();
      });
    }
    over = true;
  };
}

/**
 * Antes de irse a otra pantalla, si al volver con «atrás» hay que encontrarse el panel
 * abierto: `href` es la dirección que lo abre (`/recetas?receta=…`). Su entrada se queda
 * donde está, y al abrirse otra vez la aprovecha.
 *
 * Que es la de un panel lo dice la dirección, con `#` en vez de `?`, y no una marca: si
 * mientras tanto se ha guardado algo, al volver Next pide la pantalla otra vez y pisa el
 * estado. Además, con `?` no era para él la misma pantalla, y la pedía dos veces.
 */
export function keepPanel(href: string): void {
  // En escritorio los paneles no tienen entrada: esta es la de la pantalla.
  window.history.replaceState(
    null,
    "",
    open.size > 0 ? href.replace("?", "#") : href,
  );
}

/** Lo que se le pide a una pantalla a la que se retrocede: su dirección no lo dice. */
let askedOnReturn: URL | null = null;

export function askOnReturn(href: URL): void {
  askedOnReturn = href;
}

/**
 * Lo que pide la dirección para abrir un panel al llegar, si pide algo. Lo quita de ella:
 * con eso ahí se abriría otra vez al recargar o al volver atrás.
 */
export function takeAsked(param: string): string | null {
  const { search, hash, pathname } = window.location;
  const returning =
    askedOnReturn?.pathname === pathname ? askedOnReturn.search : "";
  askedOnReturn = null;
  const asked = new URLSearchParams(
    search || hash.slice(1) || returning,
  ).get(param);
  if (asked !== null) {
    const kept = hash ? { fgSheetId: KEPT } : null;
    window.history.replaceState(kept, "", pathname);
  }
  return asked;
}
