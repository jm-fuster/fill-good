/**
 * Ejecuta las comprobaciones de la lista sin cuenta (`scripts/local-list.check.ts`).
 *
 * Mismo envoltorio que `check-cookable.mjs`: TypeScript con el alias `@/`,
 * empaquetado al vuelo con esbuild, y con la ruta del repo dentro, porque el
 * catálogo de esta lista se compara con el que siembran las migraciones. La única
 * pieza falsa es la Server Action que borra los avisos del dispositivo: el cierre de
 * sesión la llama antes de limpiar, y aquí no hay servidor.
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
  "check-local-list",
  "bundle.mjs",
);

await mkdir(dirname(salida), { recursive: true });
await build({
  entryPoints: [join(raiz, "scripts", "local-list.check.ts")],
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
      name: "avisos-falsos",
      setup(b) {
        b.onResolve({ filter: /^@\/features\/push\/actions$/ }, (a) => ({
          path: a.path,
          namespace: "falso",
        }));
        b.onLoad({ filter: /.*/, namespace: "falso" }, () => ({
          contents: "export async function deletePushSubscriptionAction() {}",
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
