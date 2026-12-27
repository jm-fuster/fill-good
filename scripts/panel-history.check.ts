/**
 * Comprobaciones del «atrás» del móvil, con un panel abierto (`src/lib/panel-history.ts`)
 * y después de salir de una pantalla (`src/lib/leave-page.ts`). Lo ejecuta
 * `npm run check:atras` (ver `scripts/check-panel-history.mjs`).
 *
 * Por qué hace falta. Un panel abierto tiene su entrada en el historial, y lo que falla
 * es que se quede ahí sin él. No sale ningún error: hay un «atrás» que no hace nada, y
 * quien lo pulsa cree que el móvil no le ha hecho caso. Pasó en todos los paneles hasta
 * dic-2026: ir de uno a otra pantalla, volver, y el siguiente «atrás» se perdía. Con la
 * ficha de una receta, además, se sumaba uno por cada ida y vuelta.
 *
 * Con las pantallas pasaba algo parecido: tras la flecha «← Menús», el «atrás» traía otra
 * vez la que se acababa de dejar, en las veinte que la tienen. Y tras guardar una receta,
 * el formulario.
 *
 * Así que cada caso cuenta lo que se ve tras cada «atrás», y nunca puede ser lo mismo
 * que antes de pulsarlo.
 *
 * El navegador y Next van imitados. De Next importan dos cosas (`app-router.js`): escribe
 * lo suyo en lo que apuntan los demás, y al navegar o al revalidar pisa el estado entero,
 * con la marca del panel dentro. Si una versión nueva cambiara eso, esto seguiría en
 * verde: se ve en el móvil.
 */
import { leavePage } from "@/lib/leave-page";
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
  // `carga`: la página de la que es cada una. Las que escribe Next son de la misma.
  const entradas: { state: Estado; href: string; carga: number }[] = [
    { state: { __NA: true }, href: ORIGEN + inicio, carga: 0 },
  ];
  let en = 0;
  const oyentes = new Set<() => void>();
  const aqui = () => entradas[en]!;
  const con = (state: Estado, url?: string | URL | null) => ({
    ...aqui(),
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
      go(cuantas: number) {
        setTimeout(() => {
          const a = entradas[en + cuantas];
          if (!a) return;
          // De otra página: el navegador la carga, y nadie de esta se entera.
          if (a.carga !== aqui().carga) oyentes.clear();
          en += cuantas;
          for (const oye of [...oyentes]) oye();
        });
      },
      back() {
        this.go(-1);
      },
    },
    /** La Navigation API. Un iPhone sin actualizar no la tiene: se quita. */
    navigation: {
      entries: () =>
        entradas.map(({ href, carga }) => ({
          url: href,
          sameDocument: carga === aqui().carga,
        })),
      get currentEntry() {
        return { index: en };
      },
    } as object | undefined,
    get location() {
      return new URL(aqui().href);
    },
    /** Escribir la dirección, o que Next cargue entera la versión nueva de la app. */
    carga(href: string) {
      entradas.push({ ...con({ __NA: true }, href), carga: aqui().carga + 1 });
      en += 1;
    },
    addEventListener(_: string, oye: () => void, { once = false } = {}) {
      const avisa = () => {
        if (once) oyentes.delete(avisa);
        oye();
      };
      oyentes.add(once ? avisa : oye);
    },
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

/** El panel que dejó abierto el caso anterior, que contaría en este. */
let cierraElAnterior = () => {};

/** La app en un móvil. Una dirección con `?receta=` abre el panel al llegar. */
function movil(...pantallas: string[]) {
  cierraElAnterior();
  const [inicio, ...resto] = pantallas;
  const w = navegador(inicio!);
  conNext(w);
  Object.assign(globalThis, { window: w });
  const pushDeNext = w.history.pushState;
  let cierra: (() => void) | null = null;
  let pantalla = w.location.pathname;
  const guardadas = new Set([pantalla]);
  /** Lo que hace cada panel cuando se cierra, además de quitarse. */
  let alCerrar: (() => void) | undefined;

  const seCierra = () => {
    const limpia = cierra;
    cierra = null;
    limpia?.();
  };
  cierraElAnterior = seCierra;
  const seMonta = () => {
    pantalla = w.location.pathname;
    guardadas.add(pantalla);
    if (takeAsked("receta") !== null) app.abre();
  };
  /** Se ha retrocedido: si es otra pantalla, se monta. */
  const llega = () => {
    if (w.location.pathname === pantalla) return;
    // Una que ha olvidado la pide, y escribe antes de que se vea.
    if (!guardadas.has(w.location.pathname))
      w.history.replaceState({ __NA: true }, "", w.location.href);
    seMonta();
  };

  const app = {
    /** Lo que se está viendo. */
    ve: () => pantalla + (cierra ? " + panel" : ""),
    abre(alCerrarse?: () => void) {
      alCerrar = alCerrarse;
      cierra = openPanelEntry(() => {
        seCierra();
        alCerrar?.();
      });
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
    /** Salir de la pantalla: la flecha, «Cancelar», o después de guardar. */
    async sale(href: string) {
      const retrocede = app.pideSalir(href);
      await unRato();
      llega();
      return retrocede;
    },
    pideSalir: (href: string) =>
      leavePage(href, (a) => {
        w.history.replaceState({ __NA: true }, "", a);
        seCierra();
        seMonta();
      }),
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
        llega();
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

  seccion("Cerrar uno y abrir otro a la vez");
  for (const guardando of [false, true]) {
    // En desarrollo pasa con cada panel: React lo pone, lo quita y lo vuelve a poner.
    const m = movil("/menus", "/recetas");
    m.abre();
    if (guardando) m.revalida();
    const seCierra = m.cierra();
    m.abre();
    await seCierra;
    es(
      guardando
        ? "y también si se ha guardado algo con el primero"
        : "el que se abre no se cierra con el otro",
      `${m.ve()} · ${await m.atras(2)}`,
      "/recetas + panel · /recetas · /menus",
    );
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

  seccion("Salir de una pantalla");
  {
    const m = movil("/hoy", "/menus?week=2027-01-04", "/recetas");
    check("la flecha retrocede si su pantalla es la de detrás", await m.sale("/menus"));
    es("que está en la semana en la que se dejó", m.ve() + m.w.location.search, "/menus?week=2027-01-04");
    es("y «atrás» no trae la que se acaba de dejar", await m.atras(1), "/hoy");
  }
  {
    const m = movil("/inventario", "/hoy", "/recetas");
    check("viniendo de otro sitio no retrocede", !(await m.sale("/menus")));
    es("va a la suya", m.ve(), "/menus");
    es("y «atrás» va a aquel sitio", await m.atras(1), "/hoy");
  }
  for (const detras of ["/perfil", "/hoy"]) {
    const m = movil("/lista", detras, "/resumen", "/resumen?mes=2026-11", "/resumen?mes=2026-10");
    await m.sale("/perfil");
    es(
      detras === "/perfil"
        ? "mirando otros meses, la flecha los deja todos"
        : "y también si su pantalla no estaba detrás",
      `${m.ve()} · ${await m.atras(1)}`,
      detras === "/perfil" ? "/perfil · /lista" : "/perfil · /hoy",
    );
  }
  {
    const m = movil("/hoy", "/menus", "/recetas");
    m.pideSalir("/menus");
    m.pideSalir("/menus");
    await unRato();
    es("tocarla dos veces no se lleva otra más", m.w.location.pathname, "/menus");
    // Ya ha retrocedido, y la flecha sigue ahí hasta que se pinta la otra.
    let pedida = false;
    leavePage("/menus", () => {
      pedida = true;
    });
    check("ni pide otra vez a la que ya ha llegado", !pedida);
    m.va("/recetas");
    await m.sale("/menus");
    es("y la siguiente vez vuelve a funcionar", m.ve(), "/menus");
  }
  {
    const m = movil("/menus", "/recetas");
    m.w.carga("/recetas/nueva");
    check(
      "a una de antes de cargar la página no se retrocede: la cargaría entera y sin la ficha",
      !(await m.sale("/recetas?receta=9")),
    );
    es("y se abre la ficha", m.ve(), "/recetas + panel");
  }
  {
    const m = movil("/hoy", "/resumen");
    m.w.carga("/resumen?mes=2026-11");
    m.va("/resumen?mes=2026-10");
    await m.sale("/perfil");
    es(
      "ni para dejar los otros meses: se quedaría en el primero",
      m.w.location.pathname,
      "/perfil",
    );
  }
  {
    const m = movil("/#como-funciona", "/sign-in");
    await m.sale("/");
    es("en la portada, al apartado donde se estaba", m.ve() + m.w.location.hash, "/#como-funciona");
  }

  seccion("Salir después de guardar");
  for (const que of ["cancelar", "guardar"]) {
    const m = movil("/menus", "/recetas");
    m.abre();
    keepPanel(FICHA);
    m.va("/recetas/1");
    if (que === "guardar") m.revalida();
    await m.sale(FICHA);
    es(`al ${que} se vuelve a la ficha`, m.ve(), "/recetas + panel");
    es("y de ahí se sale en dos", await m.atras(2), "/recetas · /menus");
  }
  {
    const m = movil("/menus", "/recetas");
    m.abre();
    keepPanel(FICHA);
    m.va("/recetas/1");
    m.abre();
    m.revalida();
    await m.sale("/recetas");
    es("al borrarla no se abre la ficha de una que ya no está", m.ve(), "/recetas");
    es("y «atrás» se va", await m.atras(1), "/menus");
  }
  {
    // En escritorio la ficha no tiene entrada propia: es la de «Mis recetas».
    const m = movil("/menus", "/recetas");
    keepPanel(FICHA);
    m.va("/recetas/1");
    check("en escritorio también se retrocede a la ficha", await m.sale(FICHA));
    es("y se abre", m.ve(), "/recetas + panel");
  }
  for (const detras of ["/recetas", "/hoy"]) {
    const m = movil("/menus", detras, "/recetas/nueva");
    m.revalida();
    await m.sale("/recetas?receta=9");
    es(
      detras === "/recetas"
        ? "de una nueva se abre la ficha, sin otra pantalla encima"
        : "y también si no se venía de «Mis recetas»",
      `${m.ve()} · ${await m.atras(2)}`,
      detras === "/recetas"
        ? "/recetas + panel · /recetas · /menus"
        : "/recetas + panel · /recetas · /hoy",
    );
    m.va("/recetas");
    es("que no se vuelve a abrir la próxima vez", m.ve(), "/recetas");
  }
  for (const detras of ["/escanear", "/hoy"]) {
    const m = movil("/lista", detras, "/escanear/7/revisar");
    m.abre();
    m.revalida();
    await m.sale("/escanear");
    es(
      detras === "/escanear"
        ? "descartado un ticket, ni él ni su aviso se quedan detrás"
        : "y también si se había entrado desde Hoy",
      `${m.ve()} · ${await m.atras(1)}`,
      detras === "/escanear" ? "/escanear · /lista" : "/escanear · /hoy",
    );
  }
  {
    // La celebración sigue al cerrarse, sea como sea: también con el paso atrás de salir.
    const m = movil("/hoy", "/escanear", "/escanear/7/revisar");
    const sigue = () => m.pideSalir("/inventario/revision?items=a");
    m.abre(sigue);
    m.revalida();
    sigue();
    await unRato();
    es("guardado con su celebración delante, va a lo comprado", m.ve() + m.w.location.search, "/inventario/revision?items=a");
    es("y «atrás» no trae el ticket", await m.atras(1), "/escanear");
  }
  {
    const m = movil("/inventario/revision?items=a", "/escanear/7/revisar");
    await m.sale("/inventario/revision?items=b");
    es("la misma dirección con otros datos es otra pantalla", m.w.location.search, "?items=b");
  }

  seccion("En un iPhone sin actualizar, que no dice qué hay detrás");
  {
    const m = movil("/hoy", "/menus", "/recetas");
    m.w.navigation = undefined;
    await m.sale("/menus");
    es("la flecha va a su pantalla", m.ve(), "/menus");
    es("y no se vuelve nunca a la que se ha dejado", await m.atras(2), "/menus · /hoy");
  }
  {
    const m = movil("/hoy", "/escanear", "/escanear/7/revisar");
    m.w.navigation = undefined;
    m.abre();
    m.revalida();
    await m.sale("/escanear");
    es("ni con un panel abierto", `${m.ve()} · ${await m.atras(2)}`, "/escanear · /escanear · /hoy");
  }
}

await comprueba();
console.log(
  fallos === 0
    ? "\nEl «atrás» del móvil: todo correcto.\n"
    : `\nEl «atrás» del móvil: ${fallos} fallo(s).\n`,
);
process.exit(fallos === 0 ? 0 : 1);
