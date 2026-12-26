/**
 * Ejecuta las comprobaciones del «atrás» del móvil, con un panel abierto y al salir de
 * una pantalla (`scripts/panel-history.check.ts`).
 *
 * Mismo envoltorio que `check-cooking-flow.mjs`: las comprobaciones son TypeScript y
 * tiran del alias `@/`, así que se empaquetan al vuelo con esbuild. No hay navegador:
 * el historial y lo que Next le hace van imitados en el propio archivo.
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
  "check-panel-history",
  "bundle.mjs",
);

await mkdir(dirname(salida), { recursive: true });
await build({
  entryPoints: [join(raiz, "scripts", "panel-history.check.ts")],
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
