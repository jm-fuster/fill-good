/**
 * Ejecuta las comprobaciones de la receta pegada (`scripts/pasted-recipe.check.ts`).
 *
 * Mismo envoltorio que `check-list-sync.mjs`: las comprobaciones son TypeScript y tiran
 * del alias `@/`, así que Node no puede ejecutarlas tal cual y se empaquetan al vuelo con
 * esbuild. Los lectores son puros: no hace falta ni base de datos ni navegador.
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
  "check-pasted-recipe",
  "bundle.mjs",
);

await mkdir(dirname(salida), { recursive: true });
await build({
  entryPoints: [join(raiz, "scripts", "pasted-recipe.check.ts")],
  outfile: salida,
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node20",
  alias: { "@": join(raiz, "src") },
  logLevel: "warning",
});

try {
  await import(pathToFileURL(salida).href);
} finally {
  await rm(dirname(salida), { recursive: true, force: true });
}
