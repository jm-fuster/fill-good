/**
 * Qué se apunta de un fallo, y qué no.
 *
 * El registro existe para que alguien se entere: los logs de Vercel duran una hora
 * en el plan gratuito, así que un fallo del que nadie avisaba en ese rato no había
 * existido. Pero lo que falla lleva dentro lo de quien lo estaba usando —el
 * producto que escribía, su correo, lo que contestó la IA—, y nada de eso hace
 * falta para arreglarlo. De aquí sale el dónde, el tipo y la frase del error con
 * los valores tapados; ni quién ni qué.
 *
 * Lógica pura: la escritura está en `failure-log.ts` y lo fija `npm run check:fallos`.
 */
export interface Failure {
  /** Dónde: «Base: POST products», «Pantalla /menus», «generateMenuAction». */
  place: string;
  /** De qué clase: `42501`, `TypeError`, «IA mal configurada». */
  kind: string;
  detail: string | null;
  /** El número que ve el usuario en «ref. 1234». */
  digest: string | null;
}

/**
 * Un rótulo corto de qué CLASE de fallo fue, o null si no se reconoce nada.
 *
 * El `code` va antes que el `name` porque es más específico donde más falta
 * hace: los errores de PostgREST llegan como objeto plano —sin `name` útil— y su
 * código (`PGRST303`, `42501`…) dice de un vistazo si fue el reloj del JWT, un
 * permiso o el esquema.
 */
export function failureLabel(err: unknown): string | null {
  if (typeof err !== "object" || err === null) return null;
  const e = err as { name?: unknown; code?: unknown };
  if (typeof e.code === "string" && e.code.length > 0 && e.code.length <= 40) {
    return e.code;
  }
  if (typeof e.name === "string" && e.name.length > 0 && e.name !== "Error") {
    return e.name.slice(0, 40);
  }
  return null;
}

const MAX_PLACE = 120;
const MAX_DETAIL = 300;

/** Lo que va detrás de estas palabras es un nombre del esquema, no un dato. */
const NAMED =
  /\b(relation|column|constraint|table|function|type|schema|policy|index|reading) (["'])([A-Za-z0-9_.]+)\2/g;

/**
 * La frase de un error, sin lo que haya escrito nadie.
 *
 * Todo lo que va entre comillas se tapa, que es donde Postgres y JavaScript ponen
 * el valor que no les gustó («invalid input syntax for type numeric: "leche"»).
 * Solo se salvan los nombres del esquema, que son los que dicen qué mirar.
 */
export function scrub(text: string): string {
  const kept: string[] = [];
  return text
    .replace(/\s+/g, " ")
    .replace(NAMED, (_, word: string, __, name: string) => {
      kept.push(name);
      return `${word} \u0000${kept.length - 1}\u0000`;
    })
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[correo]")
    .replace(/\beyJ[\w-]+(?:\.[\w-]+)*/g, "[token]")
    .replace(/\b(?:user|sess|org|client)_\w+/g, "[id]")
    .replace(/\b[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\b/gi, "[id]")
    .replace(/"[^"]*"|'[^']*'|`[^`]*`|«[^»]*»/g, "[…]")
    .replace(/https?:\/\/\S+/g, "[enlace]")
    .replace(/\d{5,}/g, "[n]")
    .replace(/\u0000(\d+)\u0000/g, (_, i: string) => `"${kept[Number(i)]}"`)
    .trim()
    .slice(0, MAX_DETAIL);
}

/*
  Errores de la base que son una respuesta, no un fallo: el código los espera y los
  convierte en una frase para quien estaba delante. `P0001` es el que lanzan
  nuestras funciones a propósito («not_owner», «rate_limited»), `23505` el del
  nombre repetido y `PGRST116` el de pedir una fila que no está.
*/
const EXPECTED = new Set(["P0001", "23505", "PGRST116"]);

/**
 * Lo que lanza sin ser un fallo: Next, que redirige lanzando un error; quien cierra
 * la app a mitad de una petición; y la pestaña que se quedó abierta con la versión
 * de antes de un despliegue, a la que la app ya le pide que recargue.
 */
function isNoise(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  const e = err as {
    name?: unknown;
    code?: unknown;
    message?: unknown;
    digest?: unknown;
  };
  if (typeof e.digest === "string" && e.digest.startsWith("NEXT_")) return true;
  if (e.name === "AbortError" || e.name === "ResponseAborted") return true;
  if (e.code === "ECONNRESET" || e.message === "aborted") return true;
  return (
    typeof e.message === "string" &&
    e.message.includes("Failed to find Server Action")
  );
}

/**
 * Un error de la base que alguien ha vuelto a lanzar. Ya se apuntó al llegar la
 * respuesta (`watchDatabase`), y otra línea con otro sitio sería un segundo aviso de
 * lo mismo. Menos los que allí se dejan pasar por esperados: si uno de esos llega
 * hasta aquí es que nadie lo esperaba.
 */
function isAlreadyLogged(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  if (!("details" in err) || !("hint" in err) || !("code" in err)) return false;
  return !EXPECTED.has(String(err.code));
}

/** Lo que se apunta de un fallo, o null si no lo es. */
export function describeFailure(place: string, err: unknown): Failure | null {
  if (isNoise(err) || isAlreadyLogged(err)) return null;
  const e = (typeof err === "object" && err !== null ? err : {}) as {
    message?: unknown;
    digest?: unknown;
  };
  const kind = failureLabel(err) ?? "Error";
  // Un error del SDK de IA lleva en la frase lo que contestó el modelo: el ticket
  // entero, la semana entera. De esos, solo el tipo (ver `aiErrorForLog`).
  const message =
    typeof err === "string" ? err : typeof e.message === "string" ? e.message : "";
  const detail = kind.startsWith("AI_") ? "" : scrub(message);
  return {
    place: place.slice(0, MAX_PLACE),
    kind,
    detail: detail || null,
    digest:
      typeof e.digest === "string" && /^[\w@-]{1,40}$/.test(e.digest)
        ? e.digest
        : null,
  };
}

/** De qué pantalla, acción o ruta viene lo que Next no pudo capturar. */
export function placeOfRequest(context: {
  routePath: string;
  routeType: string;
}): string {
  // «/(app)/menus/recetas/[id]/page» → «/menus/recetas/[id]».
  const route =
    context.routePath
      .replace(/\/\([^)]+\)/g, "")
      .replace(/\/(page|route)$/, "") || "/";
  const what: Record<string, string> = {
    render: "Pantalla",
    action: "Acción en",
    route: "Ruta",
    proxy: "Entrada a",
  };
  return `${what[context.routeType] ?? context.routeType} ${route}`;
}

/** Qué se le pedía a la base. Sin los filtros: ahí van los ids. */
export function placeOfQuery(url: string, method: string): string {
  const path = url.replace(/[?#].*$/, "").replace(/^.*\/rest\/v1\//, "");
  return path.startsWith("rpc/")
    ? `Base: ${path.slice(4)}`
    : `Base: ${method} ${path}`;
}

/** Lo que se apunta de una respuesta de error de la base, o null si se esperaba. */
export function describeDatabaseError(
  place: string,
  status: number,
  body: string,
): Failure | null {
  let code: string | null = null;
  let message = "";
  try {
    const parsed = JSON.parse(body) as { code?: unknown; message?: unknown };
    if (typeof parsed.code === "string") code = parsed.code;
    if (typeof parsed.message === "string") message = parsed.message;
  } catch {
    // Sin cuerpo (un HEAD) o la página de error de quien va delante de la base.
  }
  if (code && EXPECTED.has(code)) return null;
  return {
    place: place.slice(0, MAX_PLACE),
    kind: (code ?? `HTTP ${status}`).slice(0, 40),
    detail: scrub(message) || null,
    digest: null,
  };
}

/** Los que lanza un navegador. Cualquier otro nombre se apunta como «Error». */
const BROWSER_ERRORS = new Set([
  "TypeError",
  "ReferenceError",
  "RangeError",
  "SyntaxError",
  "ChunkLoadError",
  // El que sale cuando un traductor automático ha cambiado la página por debajo.
  "NotFoundError",
  "QuotaExceededError",
  "SecurityError",
]);

/**
 * Lo que se apunta de una pantalla rota en el navegador.
 *
 * De la dirección quedan los tramos fijos («/menus/recetas/[id]»): los demás son
 * ids o, en `/unirse/…`, un código de invitación, que es una llave.
 */
export function screenFailure(sent: {
  name: string;
  message: string;
  path: string;
}): Failure {
  const parts = sent.path.split("/").filter(Boolean).slice(0, 4);
  const route = parts.map((part, i) =>
    /^[a-z]+(-[a-z]+)*$/.test(part) && part.length <= 20 && parts[i - 1] !== "unirse"
      ? part
      : "[…]",
  );
  return {
    place: `En el móvil: /${route.join("/")}`,
    kind: BROWSER_ERRORS.has(sent.name) ? sent.name : "Error",
    detail: scrub(sent.message) || null,
    digest: null,
  };
}
