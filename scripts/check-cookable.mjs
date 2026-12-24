/**
 * Ejecuta las comprobaciones de «Qué puedes cocinar» (`scripts/cookable.check.ts`).
 *
 * Mismo envoltorio que `check-menu.mjs`: TypeScript con el alias `@/`, empaquetado
 * al vuelo con esbuild. Todo lo que prueba es puro. Dos diferencias, y las dos por
 * usar los platos y el catálogo de verdad en vez de unos inventados: el pack abre
 * con `server-only`, que fuera de Next revienta, y el catálogo sembrado se lee de
 * su migración, así que hace falta saber dónde está el repo.
 */
import { build } from "esbuild";
import { mkdir, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const salida = join(
  raiz,
  "node_modules",
  ".cache",
  "check-cookable",
  "bundle.mjs",
);

await mkdir(dirname(salida), { recursive: true });
await build({
  entryPoints: [join(raiz, "scripts", "cookable.check.ts")],
  outfile: salida,
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node20",
  alias: {
    "@": join(raiz, "src"),
    "server-only": join(raiz, "scripts", "server-only.shim.js"),
  },
  define: { REPO_ROOT: JSON.stringify(raiz) },
  logLevel: "warning",
});

try {
  await import(pathToFileURL(salida).href);
} finally {
  await rm(dirname(salida), { recursive: true, force: true });
}
