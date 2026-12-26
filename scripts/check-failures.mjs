/**
 * Ejecuta las comprobaciones del registro de fallos (`scripts/failures.check.ts`).
 *
 * Mismo envoltorio que `check-session-claims.mjs`, con dos sustituciones: `after` se
 * ejecuta en el sitio, y `fetch` es de mentira, para ver qué se escribiría. Se carga
 * dos veces, con el entorno de producción y con el de un portátil: si se apunta o no
 * se decide al arrancar, y lo que falle programando no tiene que escribirle a nadie.
 */
import { build } from "esbuild";
import { readFileSync } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const salida = join(raiz, "node_modules", ".cache", "check-failures", "bundle.mjs");

const SUSTITUTOS = {
  "server-only": "export {};",
  "next/server": "export function after(fn) { globalThis.__despues.push(fn()); }",
};

await mkdir(dirname(salida), { recursive: true });
await build({
  entryPoints: [join(raiz, "scripts", "failures.check.ts")],
  outfile: salida,
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node20",
  alias: { "@": join(raiz, "src") },
  define: {
    MIGRACION: JSON.stringify(
      readFileSync(
        join(raiz, "supabase", "migrations", "20261227090000_registro_de_fallos.sql"),
        "utf8",
      ),
    ),
  },
  logLevel: "warning",
  plugins: [
    {
      name: "falsos",
      setup(b) {
        b.onResolve({ filter: /^(server-only|next\/server)$/ }, (a) => ({
          path: a.path,
          namespace: "falso",
        }));
        b.onLoad({ filter: /.*/, namespace: "falso" }, (a) => ({
          contents: SUSTITUTOS[a.path],
          loader: "js",
        }));
      },
    },
  ],
});

const url = pathToFileURL(salida).href;
globalThis.__despues = [];
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://base.ejemplo";
process.env.SUPABASE_SERVICE_ROLE_KEY = "clave-de-servicio";
process.env.VERCEL_GIT_COMMIT_SHA = "4b335db5e7fdc6561c2e1ad065def77c30ffb8c5";
try {
  process.env.VERCEL_ENV = "production";
  await (await import(`${url}?publicada`)).publicada();
  process.env.VERCEL_ENV = "development";
  await (await import(`${url}?programando`)).programando();
} finally {
  await rm(dirname(salida), { recursive: true, force: true });
}
