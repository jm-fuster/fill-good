/**
 * Ejecuta las comprobaciones de la revisión de un ticket
 * (`scripts/receipt-review.check.ts`).
 *
 * Mismo envoltorio que `check-menu.mjs`: las comprobaciones son TypeScript con el
 * alias `@/`, así que se empaquetan al vuelo con esbuild. Todo lo que prueban es
 * puro: ni base ni credenciales.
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
  "check-ticket",
  "bundle.mjs",
);

await mkdir(dirname(salida), { recursive: true });
await build({
  entryPoints: [join(raiz, "scripts", "receipt-review.check.ts")],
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
