/**
 * Comprobaciones del «atrás» del móvil con un panel abierto (`src/lib/panel-history.ts`).
 * Lo ejecuta `npm run check:atras` (ver `scripts/check-panel-history.mjs`).
 *
 * Por qué hace falta. Un panel abierto tiene su entrada en el historial, y lo que falla
 * es que se quede ahí sin él. No sale ningún error: hay un «atrás» que no hace nada, y
 * quien lo pulsa cree que el móvil no le ha hecho caso. Pasó en todos los paneles hasta
 * dic-2026: ir de uno a otra pantalla, volver, y el siguiente «atrás» se perdía. Con la
 * ficha de una receta, además, se sumaba uno por cada ida y vuelta.
 *
 * Así que cada caso cuenta lo que se ve tras cada «atrás», y nunca puede ser lo mismo
 * que antes de pulsarlo.
 *
 * El navegador y Next van imitados. De Next importan dos cosas (`app-router.js`): escribe
 * lo suyo en lo que apuntan los demás, y al navegar o al revalidar pisa el estado entero,
 * con la marca del panel dentro. Si una versión nueva cambiara eso, esto seguiría en
 * verde: se ve en el móvil.
 */
import { keepPanel, openPanelEntry, takeAsked } from "@/lib/panel-history";

let fallos = 0;

function check(nombre: string, condicion: boolean, extra?: unknown) {
  if (condicion) {
    console.log(`  ok  ${nombre}`);
  } else {
    fallos += 1;
    console.error(
      `  MAL ${nombre}${extra !== undefined ? `\n      ${JSON.stringify(extra)}` : ""}`,
    );
  }
}

function seccion(titulo: string) {
  console.log(`\n${titulo}`);
}

const ORIGEN = "https://app.test";
type Estado = { fgSheetId?: string; __NA?: boolean } | null;

/** Lo que hace falta de un navegador. Volver no es inmediato: se avisa más tarde. */
function navegador(inicio: string) {
  const entradas: { state: Estado; href: string }[] = [
    { state: { __NA: true }, href: ORIGEN + inicio },
  ];
  let en = 0;
  const oyentes = new Set<() => void>();
  const aqui = () => entradas[en]!;
  const con = (state: Estado, url?: string | URL | null) => ({
    state,
    href: url ? new URL(url, aqui().href).href : aqui().href,
  });
  return {
    history: {
      get state() {
        return aqui().state;
      },
      get length() {
        return entradas.length;
      },
      pushState(state: Estado, _: string, url?: string | URL | null) {
        const nueva = con(state, url);
        entradas.length = en + 1;
        entradas.push(nueva);
        en += 1;
      },
      replaceState(state: Estado, _: string, url?: string | URL | null) {
        entradas[en] = con(state, url);
      },
      back() {
        setTimeout(() => {
          if (en === 0) return;
          en -= 1;
          for (const oye of [...oyentes]) oye();
        });
      },
    },
    get location() {
      return new URL(aqui().href);
    },
    addEventListener: (_: string, oye: () => void) => oyentes.add(oye),
    removeEventListener: (_: string, oye: () => void) => oyentes.delete(oye),
  };
}

/** Next copia lo suyo en lo que escriben los demás. */
function conNext({ history }: ReturnType<typeof navegador>) {
  const push = history.pushState.bind(history);
  const replace = history.replaceState.bind(history);
  const suyo = (state: Estado) => ({ ...state, __NA: true });
  history.pushState = (state, _, url) => push(suyo(state), _, url);
  history.replaceState = (state, _, url) => replace(suyo(state), _, url);
}

const unRato = () => new Promise((sigue) => setTimeout(sigue, 5));

/** La app en un móvil. Una dirección con `?receta=` abre el panel al llegar. */
function movil(...pantallas: string[]) {
  const [inicio, ...resto] = pantallas;
  const w = navegador(inicio!);
  conNext(w);
  Object.assign(globalThis, { window: w });
  const pushDeNext = w.history.pushState;
  let cierra: (() => void) | null = null;
  let pantalla = w.location.pathname;
  const guardadas = new Set([pantalla]);

  const seCierra = () => {
    const limpia = cierra;
    cierra = null;
    limpia?.();
  };
  const seMonta = () => {
    pantalla = w.location.pathname;
    guardadas.add(pantalla);
    if (takeAsked("receta") !== null) app.abre();
  };

  const app = {
    /** Lo que se está viendo. */
    ve: () => pantalla + (cierra ? " + panel" : ""),
    abre() {
      cierra = openPanelEntry(seCierra);
    },
    /** Con el botón del panel, arrastrándolo o tocando fuera. */
    async cierra() {
      seCierra();
      await unRato();
    },
    /** Tocar un enlace. El panel se va con su pantalla, después de escribirse la nueva. */
    va(href: string) {
      w.history.pushState({ __NA: true }, "", href);
      seCierra();
      seMonta();
    },
    /** Una acción que guarda: Next pide la pantalla otra vez y olvida las demás. */
    revalida() {
      w.history.replaceState({ __NA: true }, "", w.location.href);
      guardadas.clear();
      guardadas.add(pantalla);
    },
    /** Pulsa «atrás» n veces, y cuenta lo que se ve cada vez. */
    async atras(n: number) {
      const visto: string[] = [];
      for (let i = 0; i < n; i += 1) {
        w.history.back();
        await unRato();
        if (w.location.pathname !== pantalla) {
          // Una que ha olvidado la pide, y escribe antes de que se vea.
          if (!guardadas.has(w.location.pathname))
            w.history.replaceState({ __NA: true }, "", w.location.href);
          seMonta();
        }
        visto.push(app.ve());
      }
      return visto.join(" · ");
    },
    w,
    pushDeNext,
  };
  for (const href of resto) app.va(href);
  return app;
}

const FICHA = "/recetas?receta=1";
const es = (nombre: string, real: string, esperado: string) =>
  check(nombre, real === esperado, { real, esperado });

async function comprueba() {
  seccion("Cerrar un panel");
  {
    const m = movil("/menus", "/recetas");
    m.abre();
    es("«atrás» lo cierra, y el siguiente se va de la pantalla", await m.atras(2), "/recetas · /menus");
  }
  for (const guardando of [false, true]) {
    const m = movil("/menus", "/recetas");
    m.abre();
    if (guardando) m.revalida();
    await m.cierra();
    es(
      guardando
        ? "y también si se ha guardado algo con él abierto"
        : "cerrado con su botón, un solo «atrás» se va",
      await m.atras(1),
      "/menus",
    );
  }

  seccion("Irse a otra pantalla desde un panel");
  for (const guardando of [false, true]) {
    const m = movil("/inventario", "/hoy");
    m.abre();
    if (guardando) m.revalida();
    m.va("/menus");
    es(
      guardando
        ? "y también si antes se ha guardado algo con él abierto"
        : "al volver, cada «atrás» va a una pantalla distinta",
      await m.atras(2),
      "/hoy · /inventario",
    );
  }
  {
    const m = movil("/inventario", "/hoy");
    m.abre();
    m.va("/menus");
    m.abre();
    m.va("/recetas/1/cocinar");
    es("también de un panel a otro", await m.atras(3), "/menus · /hoy · /inventario");
  }
  {
    // «Atrás» mientras la otra carga. Llega cuando React aún no ha quitado el panel.
    const { w } = movil("/inventario", "/hoy");
    const seQuita = openPanelEntry(() => {});
    w.history.back();
    await unRato();
    w.history.pushState({ __NA: true }, "", "/menus");
    seQuita();
    w.history.back();
    await unRato();
    es(
      "si se cierra antes de que la otra llegue, no se pierde en la que se estaba",
      w.location.pathname,
      "/hoy",
    );
  }
  {
    const m = movil("/hoy");
    m.abre();
    await m.cierra();
    check("al cerrarlo, el historial queda como lo tenía Next", m.w.history.pushState === m.pushDeNext);
  }

  seccion("Dejarlo puesto para volver a él");
  for (const guardando of ["", "con él abierto", "en la otra pantalla"]) {
    const m = movil("/menus", "/recetas");
    m.abre();
    if (guardando === "con él abierto") m.revalida();
    keepPanel(FICHA);
    m.va("/recetas/1");
    if (guardando === "en la otra pantalla") m.revalida();
    es(
      guardando
        ? `y también si se ha guardado algo ${guardando}`
        : "«atrás» lo encuentra abierto, y los siguientes lo cierran y se van",
      await m.atras(3),
      "/recetas + panel · /recetas · /menus",
    );
  }
  {
    const m = movil("/menus", "/recetas");
    m.abre();
    for (const href of ["/recetas/1", "/recetas/1/cocinar", "/menus"]) {
      keepPanel(FICHA);
      m.va(href);
      await m.atras(1);
    }
    es("tres idas y vueltas después, sigue abierto", m.ve(), "/recetas + panel");
    check("con la dirección limpia", m.w.location.search === "", m.w.location.href);
    await m.cierra();
    es("y al cerrarlo, un solo «atrás» se va", await m.atras(1), "/menus");
  }
  {
    const m = movil("/menus", "/recetas/nueva", FICHA);
    es("con un enlace que lo abre, también se abre", m.ve(), "/recetas + panel");
    es("y ahí «atrás» lo cierra sin irse", await m.atras(2), "/recetas · /recetas/nueva");
  }

  seccion("La entrada de un panel que ya no está");
  {
    // Recargar con él abierto la deja con la marca de antes, y nadie la gasta.
    const m = movil("/hoy", "/recetas");
    m.w.history.pushState({ fgSheetId: "de-antes-de-recargar" }, "");
    m.abre();
    await m.cierra();
    es("la aprovecha el siguiente que se abre", await m.atras(1), "/hoy");
  }
  {
    const { history } = movil("/hoy").w;
    const cierraElDeAbajo = openPanelEntry(() => {});
    const antes = history.length;
    const cierraElDeArriba = openPanelEntry(() => {});
    check("la de uno que sigue abierto debajo, no", history.length === antes + 1, history.length);
    for (const cierra of [cierraElDeArriba, cierraElDeAbajo]) {
      cierra();
      await unRato();
    }
  }
  {
    // En escritorio un panel no tiene entrada: es la de la pantalla.
    const m = movil("/menus", "/recetas");
    keepPanel(FICHA);
    check("sin panel con entrada propia no se marca la de la pantalla", !m.w.history.state?.fgSheetId, m.w.history.state);
    m.va("/recetas/1");
    es("y al volver se abre con la suya", await m.atras(3), "/recetas + panel · /recetas · /menus");
  }
}

await comprueba();
console.log(
  fallos === 0
    ? "\nEl «atrás» de los paneles: todo correcto.\n"
    : `\nEl «atrás» de los paneles: ${fallos} fallo(s).\n`,
);
process.exit(fallos === 0 ? 0 : 1);
