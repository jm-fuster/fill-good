/**
 * Ejecuta las comprobaciones del enlace de una receta (`scripts/recipe-link.check.ts`).
 *
 * Mismo envoltorio que `check-pasted-recipe.mjs`, y además cambia por un módulo vacío
 * `server-only`, que fuera de Next revienta: lo lleva `lib/fetch-page.ts` para que lo que
 * pide páginas no acabe nunca en el navegador.
 */
import { build } from "esbuild";
import { mkdir, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const salida = join(raiz, "node_modules", ".cache", "check-recipe-link", "bundle.mjs");

await mkdir(dirname(salida), { recursive: true });
await build({
  entryPoints: [join(raiz, "scripts", "recipe-link.check.ts")],
  outfile: salida,
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node20",
  alias: {
    "@": join(raiz, "src"),
    "server-only": join(raiz, "scripts", "server-only.shim.js"),
  },
  logLevel: "warning",
});

try {
  await import(pathToFileURL(salida).href);
} finally {
  await rm(dirname(salida), { recursive: true, force: true });
}
