/**
 * Ejecuta las comprobaciones de lo que no se come en casa (`scripts/avoided.check.ts`).
 *
 * Mismo envoltorio que `check-cookable.mjs`, y por lo mismo: usa los platos y el catálogo
 * de verdad. El pack abre con `server-only`, que fuera de Next revienta, y el catálogo se
 * lee de su migración.
 */
import { build } from "esbuild";
import { mkdir, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const salida = join(raiz, "node_modules", ".cache", "check-avoided", "bundle.mjs");

await mkdir(dirname(salida), { recursive: true });
await build({
  entryPoints: [join(raiz, "scripts", "avoided.check.ts")],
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
