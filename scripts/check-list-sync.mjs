/**
 * Ejecuta las comprobaciones de la sincronización de la lista de la compra
 * (`scripts/list-sync.check.ts` y, desde él, `saved-pages.check.ts` y
 * `read-list-text.check.ts`).
 *
 * Mismo envoltorio que `check-alexa.mjs`: las comprobaciones son TypeScript y
 * tiran del alias `@/`, así que Node no puede ejecutarlas tal cual y se
 * empaquetan al vuelo con esbuild (ya es dependencia de desarrollo del repo).
 * Los avisos (`sonner`) son de mentira: se guardan en vez de enseñarse.
 *
 * No hace falta ningún renderer: las reglas viven en módulos sin React, y los
 * hooks que las atan a la pantalla (`use-synced-list.ts`) no se prueban aquí.
 *
 * El reloj es simulado. Los casos esperan milésimas («a los 120 ya ha reintentado»)
 * y, con el ordenador ocupado, un `setTimeout` de verdad llega tarde y falla lo que
 * está bien (visto en dic-2026: cinco fallos con otras comprobaciones a la vez, y
 * ninguno a solas). Aquí el tiempo solo avanza cuando ya no queda nada por hacer en la
 * milésima en curso.
 */
import { build } from "esbuild";
import { mkdir, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { mock } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const salida = join(
  raiz,
  "node_modules",
  ".cache",
  "check-list-sync",
  "bundle.mjs",
);

await mkdir(dirname(salida), { recursive: true });
await build({
  entryPoints: [join(raiz, "scripts", "list-sync.check.ts")],
  outfile: salida,
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node20",
  alias: {
    "@": join(raiz, "src"),
    sonner: join(raiz, "scripts", "sonner.stub.ts"),
  },
  logLevel: "warning",
});

mock.timers.enable({
  apis: ["setTimeout", "setInterval", "Date"],
  now: Date.now(),
});
let corriendo = true;
(function milesima() {
  mock.timers.tick(1);
  if (corriendo) setImmediate(milesima);
})();

try {
  await import(pathToFileURL(salida).href);
} finally {
  corriendo = false;
  await rm(dirname(salida), { recursive: true, force: true });
}
