/**
 * ¿Se ofrece crear una cuenta? (`isSignUpOpen`, en `src/lib/sign-up.ts`). Lo ejecuta
 * `npm run check:sesion`.
 *
 * Lo decide el panel de Clerk, y equivocarse no da ningún error: o la portada invita a
 * un registro cerrado, que es como estuvo meses, o deja de ofrecerlo estando abierto y
 * no entra nadie. De ahí las dos cosas que se fijan: que ante la duda se dé por
 * abierto, y que ningún botón de crear cuenta se salte la pregunta.
 *
 * No cubre lo que conteste Clerk de verdad ni cómo guarda Next la respuesta.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { isSignUpOpen } from "@/lib/sign-up";

/** La carpeta del repo, que pone `check-session-claims.mjs`. */
declare const REPO_ROOT: string;

type Check = (nombre: string, condicion: boolean, extra?: unknown) => void;
type Peticion = { url: string; init?: RequestInit };

const conModo = (mode: string) => ({ user_settings: { sign_up: { mode } } });

export async function checkSignUp(check: Check) {
  const antes = {
    clave: process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
    fetch: globalThis.fetch,
    warn: console.warn,
  };
  const peticiones: Peticion[] = [];
  let avisos = 0;
  const abierto = (contesta: () => Response) => {
    globalThis.fetch = async (url, init) => {
      peticiones.push({ url: String(url), init });
      return contesta();
    };
    return isSignUpOpen();
  };
  console.warn = () => (avisos += 1);
  process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY = `pk_test_${btoa("clerk.casa.test$")}`;

  console.log("\n¿Se ofrece crear una cuenta?");
  check("registro abierto → sí", await abierto(() => Response.json(conModo("public"))));
  check("con lista de espera → no", !(await abierto(() => Response.json(conModo("waitlist")))));
  check("solo con invitación → no", !(await abierto(() => Response.json(conModo("restricted")))));
  check("hasta aquí, ningún aviso", avisos === 0, avisos);

  const [{ url, init }] = peticiones;
  check("se lo pregunta al Clerk de la clave", url === "https://clerk.casa.test/v1/environment", url);
  check("no en cada visita, ni esperando sin límite", Number(init?.next?.revalidate) > 0 && init?.signal instanceof AbortSignal);

  const dudas: [string, () => Response][] = [
    ["Clerk falla", () => Response.json({ errors: [] }, { status: 500 })],
    ["no contesta", () => { throw new TypeError("fetch failed"); }],
    ["contesta otra cosa", () => new Response("<!doctype html>")],
    ["el dato ya no está ahí", () => Response.json({ user_settings: {} })],
  ];
  for (const [nombre, contesta] of dudas) {
    avisos = 0;
    check(`${nombre} → sí, y queda escrito`, (await abierto(contesta)) && avisos === 1, avisos);
  }
  check("un modo que no se conoce → sí", await abierto(() => Response.json(conModo("otro"))));

  delete process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
  peticiones.length = 0;
  check("sin clave → sí, sin preguntar", (await abierto(() => Response.json({}))) && peticiones.length === 0);

  const src = path.join(REPO_ROOT, "src");
  const enlazan = readdirSync(src, { recursive: true, encoding: "utf8" })
    .filter((archivo) => archivo.endsWith(".tsx"))
    .map((archivo) => [archivo, readFileSync(path.join(src, archivo), "utf8")])
    .filter(([, codigo]) => codigo.includes(`"/sign-up"`));
  const sinPreguntar = enlazan.filter(([, codigo]) => !/signUpOpen/i.test(codigo));
  check("ningún botón de crear cuenta se salta la pregunta", enlazan.length > 0 && sinPreguntar.length === 0, sinPreguntar.map(([archivo]) => archivo));

  if (antes.clave) process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY = antes.clave;
  globalThis.fetch = antes.fetch;
  console.warn = antes.warn;
}
