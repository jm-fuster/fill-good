/**
 * Con qué token se entra en la base (`src/lib/supabase/session-token.ts`). Lo ejecuta
 * `npm run check:sesion`, que es quien sustituye Clerk.
 *
 * El de la petición dura un minuto, y la IA puede tardar eso en leer un ticket o en
 * montar la semana: lo que se guardaba al acabar se rechazaba por caducado, con el
 * trabajo ya hecho. Se vigilan las dos direcciones, porque renovarlo de más es una
 * llamada de red a Clerk en cada consulta de cada pantalla. No se prueba que Clerk lo
 * dé: eso solo se ve en producción.
 */
import { sessionToken } from "@/lib/supabase/session-token";

type Check = (nombre: string, condicion: boolean, extra?: unknown) => void;
type FakeClerk = {
  claims: Record<string, unknown> | null;
  sessionId: string | null;
  renew: ((sessionId: string) => Promise<string>) | null;
};

const VIEJO = "el de la petición";

export async function checkSessionToken(check: Check): Promise<void> {
  const clerk = (globalThis as unknown as { __fakeClerk: FakeClerk }).__fakeClerk;
  const reloj = Date.now;
  const avisa = console.warn;
  let ahora = reloj();
  Date.now = () => ahora;
  console.warn = () => {};
  let renovaciones = 0;
  clerk.renew = async (id) => `${id} nuevo ${(renovaciones += 1)}`;

  /** Una petición de esa sesión cuyo token caducó hace tantos segundos. */
  const peticion = (sessionId: string | null, caducadoHace: number) => {
    clerk.sessionId = sessionId;
    clerk.claims = { sub: "user_x", exp: Math.floor(ahora / 1000) - caducadoHace };
  };

  console.log("\nEl token con el que se entra en la base");
  peticion("s1", -30);
  check("sin caducar, el que trajo la petición", (await sessionToken()) === VIEJO && renovaciones === 0, renovaciones);
  peticion("s1", 5);
  check("recién caducado todavía vale", (await sessionToken()) === VIEJO && renovaciones === 0, renovaciones);

  peticion("s1", 15);
  const varias = await Promise.all([sessionToken(), sessionToken(), sessionToken()]);
  check("caducado del todo, se le pide otro a Clerk", varias.every((t) => t === "s1 nuevo 1"), varias);
  check("una vez, aunque se guarden tres cosas a la vez", renovaciones === 1, renovaciones);
  ahora += 40_000;
  check("y ese sirve mientras dura", (await sessionToken()) === "s1 nuevo 1", renovaciones);
  ahora += 20_000;
  check("al caducar también, se pide otro", (await sessionToken()) === "s1 nuevo 2", renovaciones);

  peticion("s2", 15);
  check("a otra sesión nunca se le da el de la primera", (await sessionToken()) === "s2 nuevo 3", renovaciones);

  const renueva = clerk.renew;
  clerk.renew = async () => {
    throw new Error("Clerk no contesta");
  };
  peticion("s3", 15);
  check("si Clerk no contesta se sigue con el que hay", (await sessionToken()) === VIEJO);
  clerk.renew = renueva;
  check("y se vuelve a intentar en la siguiente", (await sessionToken()) === "s3 nuevo 4", renovaciones);

  peticion(null, 15);
  check("sin sesión no hay nada que renovar", (await sessionToken()) === VIEJO && renovaciones === 4, renovaciones);
  peticion("s4", 15);
  clerk.claims = { sub: "user_x" };
  check("ni si no se sabe cuándo caduca", (await sessionToken()) === VIEJO && renovaciones === 4, renovaciones);

  Date.now = reloj;
  console.warn = avisa;
}
