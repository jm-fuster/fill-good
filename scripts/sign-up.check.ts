/**
 * ¿Se ofrece crear una cuenta, o dejar el correo para cuando se pueda?
 * (`isSignUpOpen` y `hasWaitlist`, en `src/lib/sign-up.ts`). Lo ejecuta
 * `npm run check:sesion`.
 *
 * Lo decide el panel de Clerk, y equivocarse no da ningún error: o la portada invita a
 * un registro cerrado, que es como estuvo meses, o deja de ofrecerlo estando abierto y
 * no entra nadie. De ahí las cosas que se fijan: que ante la duda se dé por abierto,
 * que ningún botón de crear cuenta se salte la pregunta, que quien invita sepa a quién no
 * le va a servir el enlace y que la página de la lista de espera se vea sin sesión, porque
 * si no manda a entrar a quien no puede.
 *
 * No cubre lo que conteste Clerk de verdad ni cómo guarda Next la respuesta.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { hasWaitlist, isSignUpOpen } from "@/lib/sign-up";

/** La carpeta del repo, que pone `check-session-claims.mjs`. */
declare const REPO_ROOT: string;

type Check = (nombre: string, condicion: boolean, extra?: unknown) => void;
type Peticion = { url: string; init?: RequestInit };

const CLAVE = `pk_test_${btoa("clerk.casa.test$")}`;
const conModo = (mode: string) => ({ user_settings: { sign_up: { mode } } });

export async function checkSignUp(check: Check) {
  const antes = {
    clave: process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
    fetch: globalThis.fetch,
    warn: console.warn,
  };
  const peticiones: Peticion[] = [];
  let avisos = 0;
  const con = (contesta: () => Response) => {
    globalThis.fetch = async (url, init) => {
      peticiones.push({ url: String(url), init });
      return contesta();
    };
  };
  const abierto = (contesta: () => Response) => {
    con(contesta);
    return isSignUpOpen();
  };
  const conEspera = (contesta: () => Response) => {
    con(contesta);
    return hasWaitlist();
  };
  console.warn = () => (avisos += 1);
  process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY = CLAVE;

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
  process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY = CLAVE;

  console.log("\n¿Se puede dejar el correo para cuando se abra?");
  check("con lista de espera → sí", await conEspera(() => Response.json(conModo("waitlist"))));
  check("registro abierto → no", !(await conEspera(() => Response.json(conModo("public")))));
  check("solo con invitación → no", !(await conEspera(() => Response.json(conModo("restricted")))));
  check("Clerk falla → no", !(await conEspera(() => Response.json({ errors: [] }, { status: 500 }))));

  const src = path.join(REPO_ROOT, "src");
  const lee = (archivo: string) => readFileSync(path.join(src, archivo), "utf8");
  const enlazan = readdirSync(src, { recursive: true, encoding: "utf8" })
    .filter((archivo) => archivo.endsWith(".tsx"))
    .map((archivo) => [archivo, lee(archivo)])
    .filter(([, codigo]) => codigo.includes(`"/sign-up"`));
  const sinPreguntar = enlazan.filter(([, codigo]) => !/signUp(Open|Mode)/i.test(codigo));
  check("nada lleva a crear la cuenta sin preguntar antes", enlazan.length > 0 && sinPreguntar.length === 0, sinPreguntar.map(([archivo]) => archivo));
  const invitan = readdirSync(path.join(src, "app"), { recursive: true, encoding: "utf8" })
    .filter((archivo) => archivo.endsWith("page.tsx"))
    .map((archivo) => [archivo, lee(path.join("app", archivo))])
    .filter(([, codigo]) => codigo.includes("getMyInvitePath("));
  const sinAvisar = invitan.filter(([, codigo]) => !codigo.includes("inviteNote("));
  check("donde se invita se avisa de que está cerrado", invitan.length > 0 && sinAvisar.length === 0, sinAvisar.map(([archivo]) => archivo));
  const espera = lee("app/layout.tsx").match(/waitlistUrl="([^"]+)"/)?.[1];
  check("los botones de Clerk van a nuestra lista de espera", existsSync(path.join(src, `app${espera}/page.tsx`)), espera);
  check("y se ve sin sesión", lee("proxy.ts").includes(`"${espera}"`), espera);

  if (antes.clave) process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY = antes.clave;
  else delete process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
  globalThis.fetch = antes.fetch;
  console.warn = antes.warn;
}
