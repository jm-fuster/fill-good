// Corre scripts de plugin/ dentro de Figma y escribe lo que devuelven.
//
//   npm run figma:run -- verify-colors.js
//   npm run figma:run -- sync-tokens.js '{"dry":true}'
//   npm run figma:run -- build-drawings.js '{}' 300
//
// Los argumentos llegan al script como `ARGS` y el tercer valor son los segundos que se
// le esperan (120 si no se dice). `ds-lib.js` va siempre delante. Hacen falta el
// servidor (`npm run figma:serve`) y el trabajador en marcha: ver el README.
import { readFileSync } from "node:fs";

const aqui = (ruta) => new URL(ruta, import.meta.url);
const [guion, args = "{}", segundos = "120"] = process.argv.slice(2);
if (!guion) {
  console.error("Falta el script: npm run figma:run -- verify-colors.js");
  process.exit(1);
}

const { base, llave } = JSON.parse(readFileSync(aqui("./data/servidor.json"), "utf8"));
const src = ["ds-lib.js", guion].map((f) => readFileSync(aqui(`./plugin/${f}`), "utf8")).join("\n");
const tope = Number(segundos) * 1000;

const r = await fetch(`${base}cola/${llave}`, {
  method: "POST",
  body: JSON.stringify({ src, args: { base, ...JSON.parse(args) }, tope }),
  // Con un margen, para que quien diga que se ha pasado sea el trabajador, que sabe qué
  // estaba corriendo. Si ni él contesta, es que Figma sigue ocupado: el script no se
  // ha parado, y mientras no acabe no se puede lanzar otro.
  signal: AbortSignal.timeout(tope + 30_000),
});
const { v, error, pila } = await r.json();
if (error) {
  console.error(error + (pila ? "\n" + pila : ""));
  process.exit(1);
}
console.log(typeof v === "string" ? v : JSON.stringify(v, null, 1));
