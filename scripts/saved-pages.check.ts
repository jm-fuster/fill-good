/**
 * Las páginas de la lista guardadas en el móvil (`saved-pages.ts`). Lo ejecuta
 * `npm run check:lista`, dentro de `list-sync.check.ts`.
 *
 * Va contra un navegador de mentira: unas cachés en memoria y un servidor que
 * contesta lo que se le diga. Lo que hay que impedir no da error cuando pasa,
 * sino días después y en el súper: una página guardada que no abre, que es de
 * otra casa o que se ve pero no responde.
 *
 * No cubre `app/sw.ts` (cuánto se espera a la red y qué se sirve entonces): eso
 * solo se ve en un navegador.
 */
import {
  isListPage,
  LIST_PAGE_MARK,
  savedListAsset,
  savedListPage,
  saveListPages,
} from "@/features/shopping-list/saved-pages";

type Check = (nombre: string, condicion: boolean, extra?: unknown) => void;

function cachesFalsas() {
  const todas = new Map<string, Map<string, Response>>();
  const abierta = (guardado: Map<string, Response>) => ({
    match: async (clave: string) => guardado.get(clave)?.clone(),
    put: async (clave: string, respuesta: Response) => {
      guardado.set(clave, respuesta);
    },
    delete: async (clave: { url: string }) =>
      guardado.delete(new URL(clave.url).pathname),
    keys: async () =>
      [...guardado.keys()].map((clave) => ({ url: `https://app.test${clave}` })),
  });
  return {
    todas,
    open: async (nombre: string) => {
      const guardado = todas.get(nombre) ?? new Map<string, Response>();
      todas.set(nombre, guardado);
      return abierta(guardado);
    },
    match: async (clave: string, opciones?: { cacheName?: string }) => {
      for (const [nombre, guardado] of todas) {
        if (opciones?.cacheName && opciones.cacheName !== nombre) continue;
        const respuesta = guardado.get(clave);
        if (respuesta) return respuesta.clone();
      }
      return undefined;
    },
    delete: async (nombre: string) => todas.delete(nombre),
  };
}

const HORA = 60 * 60 * 1000;

export async function checkSavedPages(check: Check) {
  const deVerdad = { fetch: globalThis.fetch, now: Date.now };
  const falsas = cachesFalsas();
  const entorno = globalThis as unknown as Record<string, unknown>;
  entorno.caches = falsas;

  /** Los archivos de una versión. `compra` solo lo usa el modo compra. */
  const de = (version: string) => [
    `app-${version}.css`,
    `app-${version}.js`,
    `compra-${version}.js`,
    `iconos-${version}.svg`,
  ];
  /** Lo que tiene el service worker en marcha: los archivos de SU versión. */
  const desplegar = async (...archivos: string[]) => {
    await falsas.delete("precache");
    const precache = await falsas.open("precache");
    for (const archivo of archivos) {
      await precache.put(
        `/_next/static/chunks/${archivo}`,
        new Response(`código de ${archivo}`),
      );
    }
  };
  /** Los archivos que se han quedado con la lista. */
  const archivos = () =>
    [...(falsas.todas.get("fg-lista")?.keys() ?? [])]
      .filter((clave) => clave.startsWith("/_next/"))
      .map((clave) => clave.replace("/_next/static/chunks/", ""))
      .sort()
      .join(" ");
  const servidor = {
    version: "1",
    casa: "casa-a",
    contesta: "bien" as "bien" | "sin sesión" | "error en la página" | "nada",
    pedidas: [] as string[],
    /** Algo que pasa mientras la petición viaja. */
    mientras: async () => {},
  };
  globalThis.fetch = (async (pagina: string) => {
    servidor.pedidas.push(pagina);
    const { casa, version, contesta } = servidor;
    await servidor.mientras();
    if (contesta === "nada") throw new TypeError("Failed to fetch");
    if (contesta === "sin sesión") return new Response(null, { status: 307 });
    const marca =
      contesta === "bien"
        ? `${LIST_PAGE_MARK}="/_next/static/chunks/iconos-${version}.svg"`
        : "";
    // Los dos sitios donde Next nombra un archivo: la etiqueta y sus datos.
    return new Response(
      `<link href="/_next/static/chunks/app-${version}.css"/>` +
        `<p ${marca}>lista de ${casa}, versión ${version}</p>` +
        `<script>f("[\\"/_next/static/chunks/app-${version}.js\\"]")</script>` +
        (pagina === "/lista"
          ? ""
          : `<script src="/_next/static/chunks/compra-${version}.js"></script>`),
      { headers: { "content-security-policy": "default-src 'self'" } },
    );
  }) as typeof fetch;

  const pide = async (casa = "casa-a") => {
    servidor.pedidas = [];
    await saveListPages(casa);
    return servidor.pedidas.length;
  };
  const guardada = async (pagina = "/lista") =>
    (await (await savedListPage(pagina))?.text())?.match(
      /lista de (\S+), versión (\S+?)</,
    )?.slice(1).join(" v") ?? null;
  const pasan = (ms: number) => {
    Date.now = () => deVerdad.now() + ms;
  };

  try {
    await desplegar(...de("1"));
    check(
      "se guardan las dos, sin haber entrado en ellas",
      (await pide()) === 2 &&
        (await guardada()) === "casa-a v1" &&
        (await guardada("/lista/compra")) === "casa-a v1",
      [...(falsas.todas.get("fg-lista")?.keys() ?? [])],
    );
    check(
      "con sus cabeceras: sin la CSP se serviría una página sin protección",
      (await savedListPage("/lista"))?.headers.get(
        "content-security-policy",
      ) === "default-src 'self'",
    );
    check(
      "y la de /lista/compra no se confunde con otras que cuelguen de /lista",
      isListPage("/lista/compra") && !isListPage("/lista/otra"),
    );

    check("recién guardadas no se vuelven a pedir", (await pide()) === 0);
    pasan(1.1 * HORA);
    check("al rato, sí", (await pide()) === 2);
    pasan(-24 * HORA);
    check(
      "ni con el reloj del móvil atrasado se quedan fijas",
      (await pide()) === 2,
    );
    pasan(0);
    await pide();

    pasan(2 * HORA);
    servidor.contesta = "sin sesión";
    await pide();
    check(
      "con la sesión caducada se queda la que había",
      (await guardada()) === "casa-a v1",
      await guardada(),
    );
    servidor.contesta = "error en la página";
    await pide();
    check(
      "una página que dice «no se pudo cargar» no pisa a la buena",
      (await guardada()) === "casa-a v1",
      await guardada(),
    );
    servidor.contesta = "nada";
    await pide();
    servidor.contesta = "bien";
    check(
      "y si la red falla, a la siguiente se puede",
      (await pide()) === 2 && (await guardada()) === "casa-a v1",
    );

    // Un aviso push actualiza el service worker sin que se haya abierto la app.
    await desplegar(...de("2"));
    check(
      "la guardada no pierde sus archivos al actualizarse la app",
      archivos() === de("1").join(" ") &&
        (await (
          await savedListAsset("/_next/static/chunks/app-1.js")
        )?.text()) === "código de app-1.js",
      archivos(),
    );

    // Se despliega la 2: el servidor ya la sirve y en el móvil sigue la 1.
    pasan(4 * HORA);
    servidor.version = "2";
    for (const falta of ["app-2.js", "app-2.css", "iconos-2.svg"]) {
      const hay = de("2").filter((archivo) => archivo !== falta);
      await desplegar(...de("1"), ...hay);
      await pide();
      check(
        `no se guarda una versión si ${falta} aún no está en el móvil`,
        (await guardada()) === "casa-a v1",
        await guardada(),
      );
    }
    await desplegar(...de("2"));
    check(
      "y al llegar se cambia",
      (await pide()) === 2 && (await guardada()) === "casa-a v2",
      await guardada(),
    );
    check(
      "y se tiran los archivos de la anterior, que si no se irían amontonando",
      archivos() === de("2").join(" "),
      archivos(),
    );

    // Se renueva solo una de las dos: la otra sigue siendo de la versión de antes.
    pasan(6 * HORA);
    servidor.version = "3";
    await desplegar(...de("3"));
    servidor.mientras = async () => {
      servidor.contesta = "nada";
    };
    await pide();
    servidor.mientras = async () => {};
    servidor.contesta = "bien";
    check(
      "mientras una de las dos siga siendo de la anterior, los suyos se quedan",
      (await guardada()) === "casa-a v3" &&
        (await guardada("/lista/compra")) === "casa-a v2" &&
        archivos() ===
          "app-2.css app-2.js app-3.css app-3.js compra-2.js iconos-2.svg iconos-3.svg",
      [await guardada(), await guardada("/lista/compra"), archivos()],
    );
    await pide();
    check(
      "y cuando le llega el turno a la otra, se van",
      (await guardada("/lista/compra")) === "casa-a v3" &&
        archivos() === de("3").join(" "),
      [await guardada("/lista/compra"), archivos()],
    );

    // Se cambia de hogar en un sitio sin cobertura.
    servidor.contesta = "nada";
    await pide("casa-b");
    check(
      "al cambiar de hogar deja de verse la lista del otro, haya red o no",
      (await guardada()) === null && (await guardada("/lista/compra")) === null,
    );
    servidor.contesta = "bien";
    servidor.casa = "casa-b";
    await pide("casa-b");
    check("y se guarda la suya", (await guardada()) === "casa-b v3");

    // El cambio llega con la descarga de la casa anterior a medias.
    servidor.casa = "casa-a";
    let cambio: Promise<void> | null = null;
    servidor.mientras = async () => {
      if (cambio) return;
      cambio = saveListPages("casa-b");
      servidor.casa = "casa-b";
      await new Promise((listo) => setTimeout(listo, 5));
    };
    await saveListPages("casa-a");
    await cambio;
    servidor.mientras = async () => {};
    check(
      "dos seguidas no se mezclan: queda la última casa",
      (await guardada()) === "casa-b v3" &&
        (await guardada("/lista/compra")) === "casa-b v3",
      [await guardada(), await guardada("/lista/compra")],
    );

    // Cerrar sesión borra las cachés; la descarga ya había salido.
    pasan(8 * HORA);
    servidor.mientras = async () => {
      await falsas.delete("fg-lista");
    };
    await pide("casa-b");
    servidor.mientras = async () => {};
    check(
      "si se cierra la sesión a mitad, no queda nada en el móvil",
      (await guardada()) === null && !falsas.todas.has("fg-lista"),
      [...falsas.todas.keys()],
    );

    await pide("casa-b");
    pasan(8 * HORA + 13 * 24 * HORA);
    check("a los trece días todavía se abre", (await guardada()) !== null);
    pasan(8 * HORA + 15 * 24 * HORA);
    check("pasadas dos semanas ya no se enseña", (await guardada()) === null);
  } finally {
    globalThis.fetch = deVerdad.fetch;
    Date.now = deVerdad.now;
    delete entorno.caches;
  }
}
