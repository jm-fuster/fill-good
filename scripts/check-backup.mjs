/**
 * `npm run check:copias`: que una copia de la base se pueda abrir el día que haga
 * falta, y que una que no vale no se guarde (`scripts/backup-format.mjs`).
 *
 * Es el único código del repo que solo importa cuando ya ha pasado algo malo, así
 * que ningún uso normal lo va a probar. Y sus fallos son todos callados: una tabla
 * que no sale, una copia hecha con la clave que no era (cero filas y ni un
 * error), un SQL que se come las filas que llevan una comilla rara. Cada uno
 * dejaría treinta copias con buena pinta y ninguna que sirva.
 *
 * No cubre lo que decide Postgres: que ese SQL devuelva las filas tal cual se
 * ensaya aparte, contra una base vacía con las migraciones (`docs/copias-y-avisos.md`).
 */
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  newKeyPair,
  onlyHousehold,
  open,
  problemsIn,
  seal,
  tablesInMigrations,
  toSql,
} from "./backup-format.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

let failures = 0;
function check(name, ok, extra) {
  if (ok) console.log(`  ok    ${name}`);
  else {
    failures += 1;
    console.log(`  FALLO ${name}`, extra === undefined ? "" : JSON.stringify(extra));
  }
}
const section = (title) => console.log(`\n${title}`);
/** El mensaje con el que falla, o null si no falla. */
function errorOf(work) {
  try {
    work();
    return null;
  } catch (err) {
    return err.message;
  }
}

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const backup = {
  version: 1,
  takenAt: "2026-12-26T03:17:00.000Z",
  migration: "20261225180000_x.sql",
  tables: {
    households: [
      { id: A, name: "Casa de Lola" },
      { id: B, name: "Piso 3º" },
    ],
    household_members: [
      { id: "m1", household_id: A, user_id: "user_1" },
      { id: "m2", household_id: B, user_id: "user_2" },
    ],
    products: [
      { id: "p1", household_id: A, name: "Leche «$fg$» 🥛 d'avena", pack: null },
      { id: "p2", household_id: B, name: "Pan \"de molde\"\n$do$ \\ ;--", pack: 2.5 },
    ],
    join_attempts: [{ id: 7, user_id: "user_1" }],
    recipe_ratings: [],
  },
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

section("Cerrar y abrir");
const keys = newKeyPair();
const file = seal(backup, keys.publicKey);
check("se abre con su clave y sale lo mismo", same(open(file, keys.secretKey), backup));
check(
  "cerrada no se lee nada",
  !file.includes("Lola") && !file.includes("household") && !file.includes(A),
);
check("dos copias de lo mismo no se parecen", !seal(backup, keys.publicKey).equals(file));
check(
  "con otra clave no se abre",
  errorOf(() => open(file, newKeyPair().secretKey))?.includes("no es la de esta copia"),
);
check(
  "la pública no abre, y dice que es la otra",
  errorOf(() => open(file, keys.publicKey))?.includes("Esa es la otra clave"),
);
check(
  "la secreta no se usa para cerrar",
  errorOf(() => seal(backup, keys.secretKey))?.includes("Esa es la otra clave"),
);
check("sin clave no se cierra", errorOf(() => seal(backup, "")) !== null);
check(
  "una clave a medias se dice",
  errorOf(() => seal(backup, keys.publicKey.slice(0, -3)))?.includes("está incompleta"),
);
check(
  "el par es el mismo en una línea",
  !/\s/.test(keys.publicKey + keys.secretKey) && keys.secretKey.length < 64,
);

section("Un archivo tocado no se abre a medias");
for (const [where, at] of [
  ["el principio", 3],
  ["la clave de un solo uso", 20],
  ["los datos", 80],
  ["el final", file.length - 2],
]) {
  const bad = Buffer.from(file);
  bad[at] ^= 1;
  check(`cambiado un bit en ${where}`, errorOf(() => open(bad, keys.secretKey)) !== null);
}
check("cortado", errorOf(() => open(file.subarray(0, file.length - 40), keys.secretKey)) !== null);
check(
  "otro archivo cualquiera",
  errorOf(() => open(Buffer.from("PK\u0003\u0004 esto es un zip"), keys.secretKey))?.includes("no es una copia"),
);

section("Qué tablas tiene que llevar");
const dir = join(root, "supabase", "migrations");
const real = tablesInMigrations(
  readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((f) => readFileSync(join(dir, f), "utf8")),
);
check("las del repo salen de las migraciones", real.length >= 32, real.length);
for (const name of ["households", "products", "inventory_items", "menu_entries", "receipts"]) {
  check(`está «${name}»`, real.includes(name));
}
check(
  "una creada y luego borrada no se espera",
  same(
    tablesInMigrations([
      "create table public.vieja (id int);\ncreate table if not exists public.buena (id int);",
      "drop table if exists public.vieja;",
    ]),
    ["buena"],
  ),
);
check(
  "una nombrada en un comentario tampoco",
  same(tablesInMigrations(["-- create table public.idea (id int);\ncreate table buena ();"]), ["buena"]),
);

section("Una copia que no vale no se guarda");
const expected = ["household_members", "households", "products"];
check("completa: nada que decir", problemsIn(backup.tables, expected).length === 0);
check(
  "falta una tabla: se dice cuál",
  problemsIn(backup.tables, [...expected, "nueva"]).some((p) => p.includes("«nueva»")),
);
check(
  "con la clave equivocada todo sale vacío, y no pasa",
  problemsIn({ households: [], household_members: [], products: [] }, expected).length === 3,
);
check(
  "una tabla que puede estar vacía no molesta",
  problemsIn({ ...backup.tables, recipe_ratings: [] }, [...expected, "recipe_ratings"]).length === 0,
);

section("El SQL que la devuelve");
/**
 * Las filas de cada `insert into copia_filas`, leídas como las leería Postgres: el
 * texto acaba en la PRIMERA marca de cierre, esté donde esté.
 */
function rowsIn(sql) {
  const tables = {};
  for (const m of sql.matchAll(
    /insert into copia_filas \(tabla, filas\) values \('([a-z_]+)', (\$fg[0-9a-f]*\$)/g,
  )) {
    const from = m.index + m[0].length;
    const to = sql.indexOf(m[2], from);
    try {
      (tables[m[1]] ??= []).push(...JSON.parse(sql.slice(from, to)));
    } catch {
      tables[m[1]] = ["cortada"];
    }
  }
  return tables;
}
const sql = toSql(backup);
const back = rowsIn(sql);
check(
  "lleva todas las filas, con sus comillas y sus dólares",
  Object.entries(backup.tables).every(([name, rows]) => same(back[name] ?? [], rows)),
  back,
);
check(
  "lo que ya está se queda como está",
  sql.includes("on conflict do nothing',"),
);
check("o entra todo o nada", /^begin;$/m.test(sql) && /^commit;\s*$/m.test(sql));
const many = {
  ...backup,
  tables: { products: Array.from({ length: 450 }, (_, i) => ({ id: i })) },
};
check(
  "una tabla grande va a trozos y no pierde filas",
  toSql(many).match(/insert into copia_filas/g).length === 3 &&
    rowsIn(toSql(many)).products.length === 450,
);
check(
  "un nombre de tabla raro no llega al SQL",
  errorOf(() => toSql({ ...backup, tables: { "x; drop table y": [{ id: 1 }] } })) !== null,
);

section("Devolver solo lo de una casa");
const one = onlyHousehold(backup, A);
check(
  "van sus filas y ninguna de otra",
  one.tables.products.length === 1 &&
    one.tables.products[0].id === "p1" &&
    one.tables.household_members.length === 1 &&
    one.tables.households.length === 1,
);
check("lo que no es de ninguna casa se queda fuera", !("join_attempts" in one.tables));
check("una casa que no está se dice", errorOf(() => onlyHousehold(backup, "x"))?.includes("no está"));

if (failures > 0) {
  console.log(`\n${failures} fallos`);
  process.exit(1);
}
console.log("\ntodo correcto");
