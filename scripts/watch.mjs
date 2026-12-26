/**
 * El vigilante de Fill Good: `npm run vigila` enseña lo que avisaría.
 *
 * De verdad lo lanza cada tres horas un repositorio privado de GitHub (el cómo, en
 * `docs/copias-y-avisos.md`). Pregunta cuatro cosas —si la web contesta, si la base
 * contesta, qué fallos ha apuntado la app y de cuándo es la última copia— y abre,
 * pone al día o cierra los avisos que toque (`watch-rules.mjs`).
 *
 * Está fuera de Vercel y de Supabase a propósito: quien avisa de que algo se ha
 * caído no puede caerse con ello.
 *
 * Con `GITHUB_TOKEN` y `GITHUB_REPOSITORY` escribe los avisos; sin ellos, o con
 * `--ensayo`, solo los enseña.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { plan, problemsFound } from "./watch-rules.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const env = { ...process.env };
const envFile = join(root, ".env.local");
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) env[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
  }
}
const APP = env.WATCH_APP_URL ?? "https://fillgood.jorgemolinafuster.com";
const api = `${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/`;
const key = env.SUPABASE_SERVICE_ROLE_KEY;
const repo = env.GITHUB_REPOSITORY;
const dryRun = process.argv.includes("--ensayo") || !env.GITHUB_TOKEN || !repo;

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** `null` si va bien; si no, qué ha contestado. */
async function tryPage(path, mustSay) {
  try {
    const res = await fetch(APP + path, { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) return `error ${res.status}`;
    if (mustSay && !(await res.text()).includes(mustSay)) return "contesta otra cosa";
    return null;
  } catch (err) {
    return err.name === "TimeoutError" ? "no contesta en 20 segundos" : "no contesta";
  }
}

/** Dos intentos: un corte de unos segundos no es para escribirle a nadie. */
async function checkPage(path, mustSay) {
  let what = await tryPage(path, mustSay);
  if (what !== null) {
    await wait(30_000);
    what = await tryPage(path, mustSay);
  }
  return { path, ok: what === null, what };
}

async function askDatabase(path, init = {}) {
  const res = await fetch(api + path, {
    ...init,
    headers: { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json" },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`error ${res.status}`);
  return res.json();
}

async function checkDatabase() {
  try {
    const rows = await askDatabase("households?select=id&limit=1");
    if (rows.length === 0) throw new Error("sin ninguna casa");
  } catch (err) {
    const what = err.name === "TimeoutError" ? "nada en 20 segundos" : err.message;
    return { ok: false, what, bytes: 0, failures: [] };
  }
  // La tabla y la función son de dic-2026: donde no estén, se vigila el resto.
  const since = new Date(Date.now() - 2 * 86_400_000).toISOString();
  const [bytes, failures] = await Promise.all([
    askDatabase("rpc/database_bytes", { method: "POST", body: "{}" }).catch(() => 0),
    askDatabase(`app_failures?select=*&last_at=gte.${since}&order=last_at.desc`).catch(() => []),
  ]);
  return { ok: true, what: null, bytes: Number(bytes), failures };
}

async function github(path, init = {}) {
  const res = await fetch(`https://api.github.com/repos/${repo}${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${env.GITHUB_TOKEN}`,
      accept: "application/vnd.github+json",
      "x-github-api-version": "2022-11-28",
      "user-agent": "fill-good-vigilante",
    },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`GitHub ${init.method ?? "GET"} ${path}: ${res.status}`);
  return res.json();
}

/** Cuándo acabó bien la última copia. Sin GitHub delante no se sabe: no se opina. */
async function lastBackupAt(now) {
  if (!env.GITHUB_TOKEN || !repo) return now;
  const { workflow_runs: runs } = await github(
    "/actions/workflows/copia.yml/runs?status=success&per_page=1",
  );
  return runs[0]?.updated_at ?? null;
}

const now = new Date().toISOString();
const [web, database, lastBackup, issues] = await Promise.all([
  Promise.all([
    checkPage("/", "Fill Good"),
    checkPage("/sign-in"),
    checkPage("/lista-sin-cuenta"),
  ]),
  checkDatabase(),
  lastBackupAt(now),
  env.GITHUB_TOKEN && repo
    ? github("/issues?state=all&per_page=100&sort=updated&direction=desc")
    : [],
]);

// Un mismo fallo ayer y hoy son dos filas: manda la última.
const failures = [];
for (const f of database.failures) {
  if (!failures.some((x) => x.place === f.place && x.kind === f.kind)) failures.push(f);
}
const problems = problemsFound({ web, database, failures, lastBackup, now });
const actions = plan(problems, issues, now);

console.log(`Web: ${web.every((p) => p.ok) ? "bien" : "MAL"}`);
const size = database.bytes ? `, ${Math.round(database.bytes / 1024 / 1024)} MB` : "";
console.log(`Base: ${database.ok ? `bien${size}` : "MAL"}`);
console.log(`Fallos apuntados en dos días: ${failures.length}`);
for (const a of actions) console.log(`  ${a.do}: ${a.title}`);
if (actions.length === 0) console.log("Nada que avisar.");
if (dryRun) process.exit(0);

for (const a of actions) {
  if (a.do === "open") {
    // Asignada, para que el correo salga aunque no se sigan los avisos del repo.
    await github("/issues", {
      method: "POST",
      body: JSON.stringify({
        title: a.title,
        body: a.body,
        assignees: [repo.split("/")[0]],
      }),
    });
    continue;
  }
  if (a.comment) {
    await github(`/issues/${a.number}/comments`, {
      method: "POST",
      body: JSON.stringify({ body: a.comment }),
    });
  }
  await github(`/issues/${a.number}`, {
    method: "PATCH",
    body: JSON.stringify(
      a.do === "close"
        ? { state: "closed", state_reason: "completed" }
        : { title: a.title, body: a.body },
    ),
  });
}
