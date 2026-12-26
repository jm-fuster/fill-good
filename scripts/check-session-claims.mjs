/**
 * Ejecuta las comprobaciones de los datos de usuario del token de sesión
 * (`scripts/session-claims.check.ts`), de con qué token se entra en la base cuando la
 * IA tarda más de lo que dura (`scripts/session-token.check.ts`) y de si se ofrece
 * crear una cuenta (`scripts/sign-up.check.ts`, que recorre también el código: de ahí
 * la ruta del repo).
 *
 * Mismo envoltorio que `check-rotulos.mjs` (TypeScript con el alias `@/`,
 * empaquetado al vuelo con esbuild), con un cambio: `getSessionUserClaims` y
 * `getAiConsent` llaman a Clerk, así que `@clerk/nextjs/server` se sustituye
 * por un módulo falso que lee los claims y el usuario de `globalThis` y cuenta
 * las llamadas a `currentUser()` y a la renovación (que en la app real son llamadas
 * de red).
 * `server-only` se queda vacío, como fuera de Next, y de `next/server` solo hace falta
 * `after` (con él se apuntan los fallos). Sin base ni credenciales.
 */
import { build } from "esbuild";
import { mkdir, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const salida = join(raiz, "node_modules", ".cache", "check-sesion", "bundle.mjs");

const clerkFalso = `
const clerk = (globalThis.__fakeClerk ??= {
  claims: null,
  user: null,
  currentUserCalls: 0,
  sessionId: "sess_x",
  renew: null,
});
export async function auth() {
  return {
    userId: "user_x",
    sessionId: clerk.sessionId,
    sessionClaims: clerk.claims,
    getToken: async () => "el de la petición",
  };
}
export async function clerkClient() {
  return { sessions: { getToken: async (id) => ({ jwt: await clerk.renew(id) }) } };
}
export async function currentUser() {
  clerk.currentUserCalls += 1;
  return clerk.user;
}
`;

const falsos = {
  "@clerk/nextjs/server": clerkFalso,
  "server-only": "export {};",
  "next/server": "export const after = (fn) => void fn();",
};

await mkdir(dirname(salida), { recursive: true });
await build({
  entryPoints: [join(raiz, "scripts", "session-claims.check.ts")],
  outfile: salida,
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node20",
  alias: { "@": join(raiz, "src") },
  define: { REPO_ROOT: JSON.stringify(raiz) },
  logLevel: "warning",
  plugins: [
    {
      name: "clerk-falso",
      setup(b) {
        b.onResolve({ filter: /^(@clerk\/nextjs\/server|server-only|next\/server)$/ }, (a) => ({
          path: a.path,
          namespace: "falso",
        }));
        b.onLoad({ filter: /.*/, namespace: "falso" }, (a) => ({
          contents: falsos[a.path],
          loader: "js",
        }));
      },
    },
  ],
});

try {
  await import(pathToFileURL(salida).href);
} finally {
  await rm(dirname(salida), { recursive: true, force: true });
}
