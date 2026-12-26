/**
 * Copia de la base de Fill Good: `npm run copia`.
 *
 * El plan gratuito de Supabase no hace copias, así que sin esto un borrado por
 * error, una migración que vacíe una columna o un proyecto cerrado no tenían
 * vuelta atrás. La hace cada noche un repositorio privado de GitHub (el cómo y el
 * porqué, en `docs/copias-y-avisos.md`), y a mano se puede hacer cuando se quiera,
 * por ejemplo antes de aplicar una migración delicada.
 *
 * Solo lee. Pide todas las tablas a la API con la clave de servicio, comprueba
 * que no falte ninguna y guarda un único archivo cifrado (`backup-format.mjs`).
 * Lo que escribe en pantalla son recuentos, nunca contenido: en GitHub, el
 * registro de una ejecución se guarda.
 *
 * No va dentro lo que no está en la base: las cuentas (correo y contraseña) son
 * de Clerk, y los tickets no guardan la foto.
 *
 *   npm run copia                 deja la copia en ./copias
 *   npm run copia -- --a <carpeta>
 *   npm run copia -- --clave-nueva <archivo>   estrena el par de claves
 *
 * Variables, del entorno o de `.env.local`: NEXT_PUBLIC_SUPABASE_URL,
 * SUPABASE_SERVICE_ROLE_KEY y BACKUP_PUBLIC_KEY.
 */
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  newKeyPair,
  problemsIn,
  seal,
  tablesInMigrations,
} from "./backup-format.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function arg(name) {
  const i = process.argv.indexOf(name);
  return i === -1 ? null : (process.argv[i + 1] ?? "");
}

function fail(message) {
  console.error(message);
  process.exit(1);
}

// ── Estrenar las claves ─────────────────────────────────────────────────────
const keyFile = arg("--clave-nueva");
if (keyFile !== null) {
  if (!keyFile) fail("Di en qué archivo se guarda: --clave-nueva <archivo>");
  // Nunca encima de otra: pisar una clave es perder las copias que abría.
  if (existsSync(keyFile)) fail(`Ya existe ${keyFile}. No se toca.`);
  const pair = newKeyPair();
  writeFileSync(
    keyFile,
    `Clave para abrir las copias de Fill Good
Hecha el ${new Date().toISOString().slice(0, 10)}

${pair.secretKey}

Guárdala en tu gestor de contraseñas y borra este archivo.
Si la pierdes, las copias no se pueden abrir: no hay otra llave.
Cualquiera que la tenga y consiga una copia puede leerla entera.
`,
    { flag: "wx" },
  );
  // La secreta NO se escribe en pantalla: se quedaría en el historial.
  console.log(`La clave secreta está en ${resolve(keyFile)}`);
  console.log(`BACKUP_PUBLIC_KEY=${pair.publicKey}`);
  process.exit(0);
}

// ── Qué hace falta ──────────────────────────────────────────────────────────
const env = { ...process.env };
const envFile = join(root, ".env.local");
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    // El entorno manda: en GitHub no hay `.env.local`, y aquí permite probar.
    if (m && !process.env[m[1]]) env[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
  }
}
for (const name of [
  "NEXT_PUBLIC_SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "BACKUP_PUBLIC_KEY",
]) {
  if (!env[name]) fail(`Falta ${name}.`);
}

const api = `${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/`;
const headers = {
  apikey: env.SUPABASE_SERVICE_ROLE_KEY,
  authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
};
const PAGE = 1000;

/** Una petición con tres intentos: de noche, un corte de un segundo es un corte. */
async function get(url, extra = {}) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { ...headers, ...extra },
        signal: AbortSignal.timeout(30_000),
      });
      if (res.ok) return res;
      // El cuerpo de un error de PostgREST puede citar una fila: solo el código.
      throw new Error(`HTTP ${res.status}`);
    } catch (err) {
      if (attempt === 3) throw err;
      await new Promise((r) => setTimeout(r, attempt * 2000));
    }
  }
}

/**
 * Una tabla entera, de mil en mil y ordenada por su clave: sin orden, una fila
 * puede salir en dos páginas y otra en ninguna. Se compara con el recuento de la
 * propia base, y si no cuadra —alguien escribió entre medias— se relee una vez.
 */
async function readTable(name, keys) {
  for (let attempt = 1; ; attempt++) {
    const rows = [];
    let total = null;
    const order = keys.length > 0 ? `&order=${keys.join(",")}` : "";
    do {
      const res = await get(
        `${api}${name}?select=*${order}&limit=${PAGE}&offset=${rows.length}`,
        { prefer: "count=exact" },
      );
      total = Number((res.headers.get("content-range") ?? "").split("/")[1]);
      const page = await res.json();
      rows.push(...page);
      if (page.length === 0) break;
    } while (rows.length < total);
    if (rows.length === total) return rows;
    if (attempt === 2) {
      throw new Error(`leídas ${rows.length} filas de ${total}`);
    }
  }
}

// ── La copia ────────────────────────────────────────────────────────────────
const spec = await get(api)
  .then((res) => res.json())
  .catch((err) =>
    fail(
      `La base no contesta (${err.message}). Si es un 401, la clave no es la de servicio.`,
    ),
  );
const tables = {};
await Promise.all(
  Object.entries(spec.definitions ?? {}).map(async ([name, def]) => {
    const keys = Object.entries(def.properties)
      .filter(([, p]) => (p.description ?? "").includes("<pk/>"))
      .map(([column]) => column);
    try {
      tables[name] = await readTable(name, keys);
    } catch (err) {
      fail(`No se pudo leer «${name}»: ${err.message}`);
    }
  }),
);

const migrationsDir = join(root, "supabase", "migrations");
const migrations = readdirSync(migrationsDir)
  .filter((f) => f.endsWith(".sql"))
  .sort();
const expected = tablesInMigrations(
  migrations.map((f) => readFileSync(join(migrationsDir, f), "utf8")),
);
const problems = problemsIn(tables, expected);
if (problems.length > 0) {
  fail(`Esta copia no vale y no se guarda:\n  - ${problems.join("\n  - ")}`);
}

const takenAt = new Date().toISOString();
const ordered = Object.fromEntries(
  Object.entries(tables).sort(([a], [b]) => a.localeCompare(b)),
);
const file = seal(
  {
    version: 1,
    takenAt,
    migration: migrations.at(-1),
    tables: ordered,
  },
  env.BACKUP_PUBLIC_KEY,
);

const dir = resolve(arg("--a") || join(root, "copias"));
mkdirSync(dir, { recursive: true });
const path = join(dir, `fill-good-${takenAt.slice(0, 16).replace(":", "")}.copia`);
writeFileSync(path, file);

for (const [name, rows] of Object.entries(ordered)) {
  if (rows.length > 0) console.log(`  ${name.padEnd(24)} ${String(rows.length).padStart(6)}`);
}
const rowsTotal = Object.values(tables).reduce((n, rows) => n + rows.length, 0);
console.log(
  `\nCopia hecha: ${rowsTotal} filas de ${Object.keys(tables).length} tablas, ${Math.ceil(file.length / 1024)} KB.\n${path}`,
);
