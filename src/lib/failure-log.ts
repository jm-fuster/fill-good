import "server-only";

import { after } from "next/server";

import {
  describeDatabaseError,
  describeFailure,
  placeOfQuery,
  type Failure,
} from "./failure-shape";

/*
  El registro de fallos: una línea por día, sitio y tipo en `app_failures`, que
  cada pocas horas revisa un repositorio privado de GitHub y convierte en un aviso
  por correo (`docs/copias-y-avisos.md`).

  La regla es la de `lib/usage.ts`: apuntar un fallo NUNCA rompe ni retrasa nada.
  Quien estaba delante ya ha tenido bastante. La escritura va en `after()`, tiene
  tres segundos y, si no sale, se queda en un aviso de consola.

  Va con la clave de servicio y con un `fetch` suelto, no con el cliente de
  Supabase: ese cliente pasa por `watchDatabase`, y un fallo al apuntar un fallo no
  se puede apuntar a sí mismo.
*/

const URL_BASE = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const VERSION = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? null;

/** Solo la app publicada: un error mientras se programa no le escribe a nadie. */
const enabled = process.env.VERCEL_ENV === "production" && !!URL_BASE && !!SERVICE_KEY;

/** Con la base a medias falla todo a la vez: cada cosa se escribe una vez al minuto. */
const REPEAT_MS = 60_000;
const recent = new Map<string, { until: number; waiting: number }>();

/** Cuántas veces hay que sumar ahora. 0 = espera, que ya se sumará. */
function timesToAdd({ place, kind }: Failure): number {
  const now = Date.now();
  const key = `${place}\n${kind}`;
  const last = recent.get(key);
  if (last && last.until > now) {
    last.waiting += 1;
    return 0;
  }
  if (recent.size > 200) recent.clear();
  recent.set(key, { until: now + REPEAT_MS, waiting: 0 });
  return 1 + (last?.waiting ?? 0);
}

async function write(failure: Failure): Promise<void> {
  const times = timesToAdd(failure);
  if (times === 0) return;
  try {
    const res = await fetch(`${URL_BASE}/rest/v1/rpc/record_failure`, {
      method: "POST",
      headers: {
        apikey: SERVICE_KEY!,
        authorization: `Bearer ${SERVICE_KEY}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        p_place: failure.place,
        p_kind: failure.kind,
        p_detail: failure.detail,
        p_digest: failure.digest,
        p_version: VERSION,
        p_times: times,
      }),
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) console.warn("[Fill Good] fallo sin apuntar:", res.status);
  } catch (err) {
    console.warn("[Fill Good] fallo sin apuntar:", err);
  }
}

function later(work: () => Promise<void>): void {
  try {
    after(work);
  } catch {
    // Fuera de una petición no hay a qué esperar.
    void work();
  }
}

/** Apunta un fallo que el código ha capturado. No espera ni lanza. */
export function reportFailure(place: string, err: unknown): void {
  if (!enabled) return;
  const failure = describeFailure(place, err);
  if (failure) later(() => write(failure));
}

/** Lo de siempre en la consola y, además, al registro. Para lo que se captura y se sigue. */
export function logFailure(place: string, err: unknown): void {
  console.error(`${place}:`, err);
  reportFailure(place, err);
}

/** Lo mismo con el tipo ya puesto, para los fallos que no son una excepción. */
export function reportKnownFailure(
  place: string,
  kind: string,
  detail: string | null = null,
): void {
  if (!enabled) return;
  later(() => write({ place, kind, detail, digest: null }));
}

/** El que no capturó nadie (`instrumentation.ts`): ahí sí hay que esperar. */
export async function recordUncaught(place: string, err: unknown): Promise<void> {
  if (!enabled) return;
  const failure = describeFailure(place, err);
  if (failure) await write(failure);
}

/**
 * Un `fetch` para el cliente de Supabase que apunta los errores de la base.
 *
 * Está aquí, y no en cada acción, porque supabase-js no lanza: devuelve
 * `{ error }`, y cada sitio hace con él lo que puede —casi siempre decir «no se ha
 * podido guardar» y seguir—. Son más de cien, y así fue como un permiso que
 * faltaba (42501) estuvo en producción sin que nadie lo supiera. Por aquí pasan
 * todos, los que se cuentan y los que no.
 */
export function watchDatabase(run: typeof fetch): typeof fetch {
  if (!enabled) return run;
  return async (input, init) => {
    const place = placeOfQuery(
      input instanceof Request ? input.url : String(input),
      init?.method ?? "GET",
    );
    let res: Response;
    try {
      res = await run(input, init);
    } catch (err) {
      reportFailure(place, err);
      throw err;
    }
    if (!res.ok) {
      const copy = res.clone();
      later(async () => {
        const body = await copy.text().catch(() => "");
        const failure = describeDatabaseError(place, res.status, body);
        if (failure) await write(failure);
      });
    }
    return res;
  };
}
