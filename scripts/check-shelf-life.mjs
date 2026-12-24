/**
 * Ejecuta las comprobaciones de cuánto aguanta lo fresco sin fecha
 * (`scripts/shelf-life.check.ts`).
 *
 * Mismo envoltorio que `check-rotulos.mjs`: TypeScript con el alias `@/`,
 * empaquetado al vuelo con esbuild. Los dos módulos que prueba son puros.
 */
import { build } from "esbuild";
import { mkdir, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const salida = join(raiz, "node_modules", ".cache", "check-aguanta", "bundle.mjs");

await mkdir(dirname(salida), { recursive: true });
await build({
  entryPoints: [join(raiz, "scripts", "shelf-life.check.ts")],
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
