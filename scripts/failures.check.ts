/**
 * Que un fallo de la app llegue a alguien, sin nada de quien la estaba usando. Lo
 * ejecuta `npm run check:fallos` (ver `scripts/check-failures.mjs`).
 *
 * Hay tres maneras de estropearlo y ninguna se nota. Que no se apunte: es como estaba
 * antes, y la app falla en silencio. Que se apunte de más —el nombre de un producto,
 * un correo, el código de una invitación—: eso acaba en un correo y en un servidor de
 * GitHub. Y que avise tanto que se deje de leer: un aviso cada tres horas por el
 * mismo fallo es peor que ninguno, porque enseña a no mirarlos.
 */
import {
  logFailure,
  reportFailure,
  reportKnownFailure,
  watchDatabase,
} from "@/lib/failure-log";
import {
  describeDatabaseError,
  describeFailure,
  placeOfQuery,
  placeOfRequest,
  screenFailure,
  scrub,
} from "@/lib/failure-shape";

import { plan, problemsFound, readMark } from "./watch-rules.mjs";

declare const MIGRACION: string;

let fallos = 0;
function check(nombre: string, condicion: boolean, extra?: unknown) {
  if (condicion) {
    console.log(`  ok    ${nombre}`);
  } else {
    fallos += 1;
    console.log(`  FALLO ${nombre}`, extra === undefined ? "" : JSON.stringify(extra));
  }
}
function seccion(titulo: string) {
  console.log(`\n${titulo}`);
}
const igual = (nombre: string, sale: unknown, esperado: unknown) =>
  check(nombre, JSON.stringify(sale) === JSON.stringify(esperado), sale);

/** Un error como los que da la base. */
const deLaBase = (code: string, message: string) => ({
  code,
  message,
  details: "Key (name)=(Leche de avena) already exists.",
  hint: null,
});

type Escrito = { p_place: string; p_kind: string; p_times: number; p_detail: string | null };
const global = globalThis as unknown as {
  __despues: Promise<void>[];
  fetch: typeof fetch;
};

/** Pone un `fetch` de mentira y devuelve lo que se ha ido apuntando. */
function apuntes(contesta: () => Response | Promise<Response> = () => new Response(null, { status: 204 })) {
  const escrito: Escrito[] = [];
  const pedido: { url: string; headers: Record<string, string> }[] = [];
  global.fetch = (async (url: string, init: RequestInit) => {
    pedido.push({ url, headers: init.headers as Record<string, string> });
    escrito.push(JSON.parse(String(init.body)) as Escrito);
    return contesta();
  }) as unknown as typeof fetch;
  return {
    escrito,
    pedido,
    /** Espera a lo que se dejó para después de la respuesta. */
    async listo() {
      while (global.__despues.length > 0) await global.__despues.shift();
    },
  };
}

export async function publicada(): Promise<void> {
  const reloj = Date.now;
  const consola = { error: console.error, warn: console.warn };
  let ahora = reloj();
  Date.now = () => ahora;

  seccion("La frase del error, sin lo que escribió nadie");
  igual(
    "el valor que no le gustó a la base, tapado",
    scrub('invalid input syntax for type numeric: "leche de avena"'),
    "invalid input syntax for type numeric: […]",
  );
  igual(
    "el nombre de una tabla o de una regla se queda: es lo que dice qué mirar",
    scrub('new row for relation "products" violates check constraint "products_name_check"'),
    'new row for relation "products" violates check constraint "products_name_check"',
  );
  igual(
    "y el de una propiedad de JavaScript también",
    scrub("Cannot read properties of undefined (reading 'name')"),
    'Cannot read properties of undefined (reading "name")',
  );
  igual("un correo", scrub("no user for lola.garcia+casa@correo.es"), "no user for [correo]");
  igual(
    "los ids de la base y los de la cuenta",
    scrub("row 3f2b1c44-9a7e-4a53-8f0e-0d9d6a1c2b3e of user_2abCDefGHij"),
    "row [id] of [id]",
  );
  igual("un token de sesión", scrub("bad jwt eyJhbGciOi.eyJzdWIi.c2ln"), "bad jwt [token]");
  igual(
    "una dirección, que puede llevar un código dentro",
    scrub("fetch https://x.es/unirse/ABCD?x=1 failed"),
    "fetch [enlace] failed",
  );
  igual("un número largo", scrub("ticket 20261226114455"), "ticket [n]");
  check(
    "comillas españolas, simples y de las otras",
    !/(tofu|arroz|pan)/.test(scrub("falla «tofu», 'arroz' y `pan`")),
    scrub("falla «tofu», 'arroz' y `pan`"),
  );
  check("nunca más larga de lo que cabe", scrub("a ".repeat(900)).length <= 300);

  seccion("Qué se apunta de un fallo");
  igual("dónde, de qué clase y qué dice", describeFailure("guardar", new TypeError("x is not a function")), {
    place: "guardar",
    kind: "TypeError",
    detail: "x is not a function",
    digest: null,
  });
  igual(
    "y la referencia que ve quien estaba delante",
    describeFailure("p", Object.assign(new Error("a"), { digest: "123456789" }))?.digest,
    "123456789",
  );
  igual(
    "de la IA, solo el tipo: su frase lleva el ticket entero",
    describeFailure(
      "p",
      Object.assign(new Error("Type validation failed: Value: {lineas: leche}"), {
        name: "AI_TypeValidationError",
      }),
    ),
    { place: "p", kind: "AI_TypeValidationError", detail: null, digest: null },
  );
  for (const [que, err] of [
    ["una redirección de Next", Object.assign(new Error("x"), { digest: "NEXT_REDIRECT;replace;/hoy" })],
    ["quien cierra la app a medias", Object.assign(new Error("x"), { name: "AbortError" })],
    ["una conexión cortada desde el móvil", Object.assign(new Error("aborted"), { code: "ECONNRESET" })],
    ["una pestaña de la versión anterior", new Error('Failed to find Server Action "abc". This request…')],
  ] as const) {
    check(`no es un fallo: ${que}`, describeFailure("p", err) === null);
  }
  check(
    "un error de la base vuelto a lanzar no se cuenta dos veces",
    describeFailure("p", deLaBase("42501", "permission denied")) === null,
  );
  igual(
    "salvo si era de los esperados y nadie lo esperaba ahí",
    describeFailure("p", deLaBase("P0001", "not_owner"))?.kind,
    "P0001",
  );
  check("algo que no es ni un error también se apunta", describeFailure("p", undefined)?.kind === "Error");

  seccion("Dónde ha sido, sin ids");
  igual(
    "una pantalla",
    placeOfRequest({ routePath: "/(app)/menus/recetas/[id]/page", routeType: "render" }),
    "Pantalla /menus/recetas/[id]",
  );
  igual("la portada", placeOfRequest({ routePath: "/page", routeType: "render" }), "Pantalla /");
  igual(
    "una acción y una ruta",
    [
      placeOfRequest({ routePath: "/(app)/lista/page", routeType: "action" }),
      placeOfRequest({ routePath: "/api/alexa/route", routeType: "route" }),
    ],
    ["Acción en /lista", "Ruta /api/alexa"],
  );
  igual(
    "una consulta: la tabla, y no los filtros",
    placeOfQuery("https://b.es/rest/v1/products?household_id=eq.3f2b&name=eq.Leche", "GET"),
    "Base: GET products",
  );
  igual(
    "una función de la base",
    placeOfQuery("https://b.es/rest/v1/rpc/delete_account", "POST"),
    "Base: delete_account",
  );
  const rota = (path: string, name = "TypeError") =>
    screenFailure({ name, message: "no se pudo leer 'Leche'", path });
  igual("una pantalla del móvil", rota("/menus/recetas/3f2b1c44-9a7e-4a53-8f0e-0d9d6a1c2b3e").place, "En el móvil: /menus/recetas/[…]");
  igual("el código de una invitación no sale", rota("/unirse/abcdef").place, "En el móvil: /unirse/[…]");
  igual("un tipo inventado se apunta como «Error»", rota("/hoy", "Hola <b>").kind, "Error");
  check("y su frase va tapada", !rota("/hoy").detail?.includes("Leche"), rota("/hoy").detail);

  seccion("Lo que contesta la base");
  igual(
    "un permiso que falta",
    describeDatabaseError("Base: POST products", 403, JSON.stringify(deLaBase("42501", 'permission denied for table "products"'))),
    { place: "Base: POST products", kind: "42501", detail: 'permission denied for table "products"', digest: null },
  );
  for (const code of ["P0001", "23505", "PGRST116"]) {
    check(
      `${code} es una respuesta que el código espera`,
      describeDatabaseError("b", 400, JSON.stringify(deLaBase(code, "x"))) === null,
    );
  }
  igual(
    "caída, contesta una página y no un error suyo",
    describeDatabaseError("b", 522, "<html>Connection timed out</html>"),
    { place: "b", kind: "HTTP 522", detail: null, digest: null },
  );

  seccion("Se escribe sin molestar");
  console.error = () => {};
  console.warn = () => {};
  let a = apuntes();
  reportFailure("uno", new TypeError("x"));
  await a.listo();
  igual("un fallo, un apunte", a.escrito.map((e) => [e.p_place, e.p_kind, e.p_times]), [["uno", "TypeError", 1]]);
  igual("con la versión publicada", (a.escrito[0] as unknown as { p_version: string }).p_version, "4b335db");
  check(
    "con la clave de servicio, a la función que suma",
    a.pedido[0].url === "https://base.ejemplo/rest/v1/rpc/record_failure" &&
      a.pedido[0].headers.apikey === "clave-de-servicio",
  );
  for (let i = 0; i < 30; i++) reportFailure("uno", new TypeError("x"));
  await a.listo();
  check("treinta seguidos no son treinta escrituras", a.escrito.length === 1, a.escrito.length);
  ahora += 61_000;
  reportFailure("uno", new TypeError("x"));
  await a.listo();
  igual("pero se cuentan todos", a.escrito.at(-1)?.p_times, 31);
  reportFailure("uno", new RangeError("x"));
  reportKnownFailure("dos", "IA saturada");
  await a.listo();
  igual("otro tipo u otro sitio va aparte", a.escrito.slice(2).map((e) => [e.p_place, e.p_kind]), [
    ["uno", "RangeError"],
    ["dos", "IA saturada"],
  ]);
  reportFailure("tres", Object.assign(new Error("x"), { name: "AbortError" }));
  await a.listo();
  check("lo que no es un fallo no se escribe", !a.escrito.some((e) => e.p_place === "tres"));
  logFailure("cuatro", new Error("x"));
  await a.listo();
  check("lo que se captura y se sigue también se apunta", a.escrito.some((e) => e.p_place === "cuatro"));
  a = apuntes(() => Promise.reject(new Error("sin red")));
  reportFailure("cinco", new Error("x"));
  let lanzo = false;
  await a.listo().catch(() => (lanzo = true));
  check("si no se puede apuntar, no pasa nada", !lanzo && a.escrito.length === 1);

  seccion("Todas las consultas pasan por ahí");
  ahora += 61_000;
  a = apuntes();
  const cuerpo = JSON.stringify(deLaBase("42501", "permission denied"));
  const base = watchDatabase((async () => new Response(cuerpo, { status: 403 })) as typeof fetch);
  const res = await base("https://b.es/rest/v1/recipes?id=eq.1", { method: "PATCH" });
  await a.listo();
  igual("un error se apunta con su tabla", a.escrito.map((e) => [e.p_place, e.p_kind]), [["Base: PATCH recipes", "42501"]]);
  igual("y a quien preguntó le llega entero", [res.status, await res.text()], [403, cuerpo]);
  const buena = watchDatabase((async () => new Response("[]")) as typeof fetch);
  await buena("https://b.es/rest/v1/recipes");
  const esperado = watchDatabase(
    (async () => new Response(JSON.stringify(deLaBase("23505", "x")), { status: 409 })) as typeof fetch,
  );
  await esperado("https://b.es/rest/v1/recipes", { method: "POST" });
  await a.listo();
  check("lo que va bien y lo esperado no se apuntan", a.escrito.length === 1, a.escrito);
  const sinRed = watchDatabase((async () => {
    throw new TypeError("fetch failed");
  }) as unknown as typeof fetch);
  const fallo = await sinRed("https://b.es/rest/v1/lists").then(() => null, (e: Error) => e);
  await a.listo();
  check(
    "sin conexión con la base se apunta, y el error sigue su camino",
    fallo?.message === "fetch failed" && a.escrito.at(-1)?.p_place === "Base: GET lists",
    a.escrito,
  );

  seccion("Lo que cabe en la tabla");
  const tope = (columna: string) =>
    Number(MIGRACION.match(new RegExp(`char_length\\(${columna}\\) (?:<=|between 1 and) (\\d+)`))?.[1]);
  const enorme = describeFailure("s".repeat(900), Object.assign(new Error("m ".repeat(900)), { name: "N".repeat(900) }));
  check(
    "el código no manda nada más largo de lo que admite",
    enorme !== null &&
      enorme.place.length <= tope("place") &&
      enorme.kind.length <= tope("kind") &&
      (enorme.detail?.length ?? 0) <= tope("detail"),
    [tope("place"), tope("kind"), tope("detail")],
  );
  check(
    "ninguna sesión la lee ni la escribe",
    MIGRACION.includes("enable row level security") &&
      !/create policy/i.test(MIGRACION) &&
      !/grant[^;]*\b(anon|authenticated)\b/i.test(MIGRACION),
  );

  await vigilante();

  Object.assign(console, consola);
  Date.now = reloj;
  acaba();
}

type Problema = { key: string; title: string; body: string; state: boolean; at?: string };
type Accion = { do: string; title: string; body?: string; number?: number; comment?: string };
type Incidencia = { number: number; title: string; body: string; state: string; closed_at?: string };

async function vigilante(): Promise<void> {
  const AHORA = "2026-12-26T12:00:00Z";
  const bien = {
    web: [{ path: "/", ok: true, what: null }],
    database: { ok: true, what: null, bytes: 30 * 1024 * 1024 },
    failures: [],
    lastBackup: "2026-12-26T03:20:00Z",
    now: AHORA,
  };
  const mira = (cambio: object) => problemsFound({ ...bien, ...cambio }) as Problema[];
  const fila = (cambio: object = {}) => ({
    day: "2026-12-26",
    place: "Base: POST products",
    kind: "42501",
    detail: 'permission denied for table "products"',
    digest: null,
    version: "4b335db",
    times: 3,
    first_at: "2026-12-26T09:00:00Z",
    last_at: "2026-12-26T11:40:00Z",
    ...cambio,
  });

  seccion("Qué merece un aviso");
  igual("si todo va bien, nada", mira({}), []);
  igual(
    "la web caída, la base caída y sin copias",
    mira({
      web: [{ path: "/", ok: false, what: "error 500" }],
      database: { ok: false, what: "error 540", bytes: 0 },
      lastBackup: null,
    }).map((p) => p.key),
    ["web", "base", "copia"],
  );
  check("dice qué página y qué contestó", mira({ web: [{ path: "/sign-in", ok: false, what: "error 500" }] })[0].body.includes("`/sign-in`: error 500"));
  igual("una noche sin copia aún no", mira({ lastBackup: "2026-12-24T12:00:00Z" }), []);
  igual("dos sí", mira({ lastBackup: "2026-12-24T03:00:00Z" }).map((p) => p.title), ["No hay copia de la base desde el 24 de diciembre"]);
  igual("la base llenándose", mira({ database: { ok: true, what: null, bytes: 420 * 1024 * 1024 } }).map((p) => p.title), ["La base va por el 84 % del espacio gratuito"]);
  const uno = mira({ failures: [fila()] })[0];
  check(
    "un fallo dice dónde, qué, cuántas veces y a qué hora de aquí",
    uno.title === "Algo falla: Base: POST products (42501)" &&
      ["**3 veces**", "26 de diciembre", "12:40", "permission denied", "4b335db"].every((t) => uno.body.includes(t)),
    uno,
  );
  igual("Google saturado una vez no es para escribir", mira({ failures: [fila({ kind: "IA saturada", times: 4 })] }), []);
  igual("cinco en un día sí", mira({ failures: [fila({ kind: "IA saturada", times: 5 })] }).length, 1);
  check("una barra en la frase no rompe la tabla", mira({ failures: [fila({ detail: "a | b" })] })[0].body.includes("a \\| b"));

  seccion("Un aviso por fallo, y no uno cada tres horas");
  const haz = (problemas: Problema[], incidencias: Incidencia[], cuando = AHORA) =>
    plan(problemas, incidencias, cuando) as Accion[];
  const abre = haz([uno], [])[0];
  igual("la primera vez se abre", abre.do, "open");
  const abierta: Incidencia = { number: 7, title: abre.title, body: abre.body!, state: "open" };
  igual("lo que recuerda va dentro, sin verse", (readMark(abierta.body) as { key: string }).key, uno.key);
  igual("si no ha vuelto a pasar, nada", haz([uno], [abierta]), []);
  const otraVez = mira({ failures: [fila({ times: 9, last_at: "2026-12-26T14:00:00Z" })] })[0];
  const alPoco = haz([otraVez], [abierta], "2026-12-26T15:00:00Z")[0];
  check("si vuelve a pasar a las tres horas, se pone al día sin escribir", alPoco.do === "update" && !alPoco.comment, alPoco);
  const alDia = haz([otraVez], [abierta], "2026-12-27T09:00:00Z")[0];
  check("al día siguiente se vuelve a decir", alDia.do === "update" && !!alDia.comment?.startsWith("Sigue pasando."), alDia);
  const luego = haz([mira({ failures: [fila({ last_at: "2026-12-27T10:00:00Z" })] })[0]], [{ ...abierta, body: alDia.body! }], "2026-12-27T11:00:00Z")[0];
  check("y no otra vez a las dos horas", luego.do === "update" && !luego.comment, luego);

  seccion("Cerrarlo es decir «ya está»");
  const cerrada: Incidencia = { ...abierta, state: "closed", closed_at: "2026-12-26T12:30:00Z" };
  igual("cerrado, no se vuelve a abrir por lo mismo", haz([uno], [cerrada], "2026-12-26T13:00:00Z"), []);
  igual("si pasa después de cerrarlo, llega otro", haz([otraVez], [cerrada], "2026-12-26T15:00:00Z").map((x) => x.do), ["open"]);
  igual("un fallo que se calla no se da por arreglado", haz([], [abierta]), []);

  seccion("Lo que se cura solo se cierra solo");
  const caida = mira({ web: [{ path: "/", ok: false, what: "error 500" }] });
  const avisoWeb = haz(caida, [])[0];
  const webAbierta: Incidencia = { number: 9, title: avisoWeb.title, body: avisoWeb.body!, state: "open" };
  igual("mientras sigue caída no se repite", haz(caida, [webAbierta]), []);
  const vuelve = haz([], [webAbierta])[0];
  check("cuando vuelve, lo dice y se cierra", vuelve?.do === "close" && vuelve.number === 9 && !!vuelve.comment?.includes("Ya va bien"), vuelve);
  igual("si se cae otra vez, otro aviso", haz(caida, [{ ...webAbierta, state: "closed", closed_at: AHORA }]).map((x) => x.do), ["open"]);
  igual(
    "una incidencia escrita a mano no se toca",
    haz([], [{ number: 1, title: "Cosas", body: "mirar esto", state: "open" }]),
    [],
  );
  const raro = haz(mira({ failures: [fila({ place: "a --> b" })] }), [])[0];
  check(
    "un sitio con «-->» no deja a la vista lo que va escondido",
    (readMark(raro.body!) as { key: string }).key === "fallo a --> b 42501" &&
      raro.body!.split("<!-- fill-good")[1].split("-->").length === 2,
    raro.body,
  );
}

export async function programando(): Promise<void> {
  const a = apuntes();
  seccion("Programando no se avisa a nadie");
  const errores = console.error;
  console.error = () => {};
  reportFailure("uno", new Error("x"));
  reportKnownFailure("uno", "x");
  logFailure("uno", new Error("x"));
  const run = (async () => new Response("{}", { status: 500 })) as typeof fetch;
  await watchDatabase(run)("https://b.es/rest/v1/x");
  await a.listo();
  console.error = errores;
  check("ni un apunte", a.escrito.length === 0, a.escrito);
  acaba();
  console.log("\ntodo correcto");
}

function acaba() {
  if (fallos > 0) {
    console.log(`\n${fallos} fallos`);
    process.exit(1);
  }
}
