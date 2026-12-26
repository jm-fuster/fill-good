/**
 * Ejecuta las comprobaciones de lo que se deja sin guardar en una receta o en un ticket
 * (`scripts/unsaved.check.ts`).
 *
 * Mismo envoltorio que `check-panel-history.mjs`, con una sustitución: lo que borra el
 * cierre de sesión llama a la acción que da de baja los avisos, y aquí no hay servidor.
 */
import { build } from "esbuild";
import { mkdir, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const salida = join(raiz, "node_modules", ".cache", "check-unsaved", "bundle.mjs");

const sinAcciones = {
  name: "sin-acciones",
  setup(b) {
    b.onResolve({ filter: /^@\/features\/push\/actions$/ }, () => ({
      path: "acciones",
      namespace: "falso",
    }));
    b.onLoad({ filter: /.*/, namespace: "falso" }, () => ({
      contents: "export async function deletePushSubscriptionAction() {}",
    }));
  },
};

await mkdir(dirname(salida), { recursive: true });
await build({
  entryPoints: [join(raiz, "scripts", "unsaved.check.ts")],
  outfile: salida,
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node20",
  jsx: "automatic",
  alias: { "@": join(raiz, "src") },
  plugins: [sinAcciones],
  logLevel: "warning",
});

try {
  await import(pathToFileURL(salida).href);
} finally {
  await rm(dirname(salida), { recursive: true, force: true });
}
