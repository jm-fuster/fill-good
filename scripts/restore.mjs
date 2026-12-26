/**
 * Abre una copia de la base: `npm run copia:abrir -- <archivo.copia>`.
 *
 * No escribe en ninguna base: enseña qué hay dentro o prepara el SQL que lo
 * devuelve, y ese SQL se ejecuta a mano, mirándolo antes. Es a propósito. Una
 * copia se abre en el peor día, con prisa, y un comando que restaurara de un
 * tirón sería la forma más rápida de estropear lo que aún estaba bien.
 *
 *   --clave <archivo>   donde está la clave secreta (o BACKUP_SECRET_KEY)
 *   --sql <archivo>     deja ahí el SQL que devuelve lo que falta
 *   --casa <id>         solo lo de una casa
 *
 * El paso a paso, en `docs/copias-y-avisos.md`.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

import { onlyHousehold, open, toSql } from "./backup-format.mjs";

const args = process.argv.slice(2);
const options = {};
let source = null;
for (let i = 0; i < args.length; i++) {
  if (args[i].startsWith("--")) options[args[i].slice(2)] = args[++i];
  else source = args[i];
}

function fail(message) {
  console.error(message);
  process.exit(1);
}

if (!source) fail("Di qué copia: npm run copia:abrir -- <archivo.copia> --clave <archivo>");
// El archivo de la clave lleva también sus instrucciones: se busca la línea.
const secret = options.clave
  ? (readFileSync(options.clave, "utf8").match(/copia-(?:secreta|publica)-\S+/)?.[0] ?? "")
  : (process.env.BACKUP_SECRET_KEY ?? "");

let backup;
try {
  backup = open(readFileSync(source), secret);
  if (options.casa) backup = onlyHousehold(backup, options.casa);
} catch (err) {
  fail(err.message);
}

console.log(`Copia del ${backup.takenAt}, con el esquema de ${backup.migration}`);
for (const [name, rows] of Object.entries(backup.tables)) {
  if (rows.length > 0) console.log(`  ${name.padEnd(24)} ${String(rows.length).padStart(6)}`);
}

if (options.sql) {
  writeFileSync(options.sql, toSql(backup));
  console.log(
    `\nSQL en ${resolve(options.sql)}\nLleva los datos SIN cifrar: bórralo en cuanto lo hayas usado.`,
  );
}
