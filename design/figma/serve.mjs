// Servidor local para trabajar en Figma desde la terminal. Figma no lee el disco: el
// complemento de figma-console hace `fetch` a localhost y ejecuta lo que recibe.
//
//   npm run figma:serve
//
// Hace tres cosas, y solo en 127.0.0.1:
//   GET  /plugin/x.js y /data/x.json  lo de esta carpeta
//   /cola/…                           los encargos: `run.mjs` deja un script, el
//                                     complemento lo recoge, lo corre y devuelve lo
//                                     que salga
//   POST /guarda/x                    lo que un script saca de Figma (imágenes, datos
//                                     grandes), que va a data/salida/
//
// El manifiesto del complemento solo deja pasar los puertos 9223-9232 y el 80. Los
// primeros los usan los servidores de figma-console, uno por sesión abierta, así que
// se prueba con el 9232 y, si está cogido, con el 80.
import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DIR = dirname(fileURLToPath(import.meta.url));
const SALIDA = join(DIR, "data/salida");
const PUERTOS = [9232, 80];
const SIRVE = { plugin: ".js", data: ".json" };

// Encargar algo es ejecutar código dentro del archivo de Figma, y a localhost le puede
// hablar cualquier página que esté abierta en el navegador. Por eso hace falta esta
// llave, que cambia cada vez y solo está en el disco.
const LLAVE = randomBytes(16).toString("hex");

const encargos = []; // lo que espera a que el complemento lo recoja
const esperando = []; // el complemento, cuando no tiene nada que hacer
const clientes = new Map(); // quién espera la respuesta de cada encargo
let trabajador = null;
let cuenta = 0;

const cuerpo = async (req) => {
  const trozos = [];
  for await (const t of req) trozos.push(t);
  return Buffer.concat(trozos);
};
const json = (res, dato) => {
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify(dato));
};
const nada = (res) => {
  res.writeHead(404);
  res.end();
};

async function cola(req, res, resto, url) {
  const w = url.searchParams.get("w");
  if (req.method === "GET" && resto === "alta") {
    // Un trabajador nuevo despide al anterior: con dos, los encargos se repartirían.
    trabajador = w;
    for (const e of esperando.splice(0)) json(e, { fin: 1 });
    return json(res, { ok: 1 });
  }
  if (req.method === "GET" && resto === "siguiente") {
    if (w !== trabajador) return json(res, { fin: 1 });
    if (encargos.length) return json(res, encargos.shift());
    esperando.push(res);
    setTimeout(() => {
      const i = esperando.indexOf(res);
      if (i < 0) return;
      esperando.splice(i, 1);
      json(res, { nada: 1 });
    }, 15_000);
    return;
  }
  if (req.method === "GET" && resto === "estado")
    return json(res, { trabajador, encargos: encargos.length, libre: esperando.length > 0 });
  if (req.method === "POST" && resto.startsWith("hecho/")) {
    const id = resto.slice("hecho/".length);
    const salida = await cuerpo(req);
    clientes.get(id)?.end(salida);
    clientes.delete(id);
    return json(res, { ok: 1 });
  }
  if (req.method === "POST" && resto === LLAVE) {
    const e = JSON.parse((await cuerpo(req)).toString("utf8"));
    e.id = String(++cuenta);
    clientes.set(e.id, res);
    const libre = esperando.shift();
    if (libre) json(libre, e);
    else encargos.push(e);
    return;
  }
  nada(res);
}

const servidor = createServer(async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "*");
  res.setHeader("Access-Control-Allow-Private-Network", "true");
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    return res.end();
  }
  const url = new URL(req.url, "http://localhost");
  const [carpeta, ...resto] = url.pathname.slice(1).split("/");
  if (carpeta === "cola") return cola(req, res, resto.join("/"), url);

  const archivo = basename(decodeURIComponent(resto.join("/")));
  if (req.method === "POST" && carpeta === "guarda" && archivo) {
    mkdirSync(SALIDA, { recursive: true });
    writeFileSync(join(SALIDA, archivo), await cuerpo(req));
    return json(res, { ok: 1 });
  }
  const ext = SIRVE[carpeta];
  const ruta = ext && archivo.endsWith(ext) ? join(DIR, carpeta, archivo) : null;
  if (!ruta || !existsSync(ruta)) return nada(res);
  res.writeHead(200, { "Content-Type": ext === ".js" ? "text/javascript" : "application/json" });
  res.end(readFileSync(ruta));
});

function abre([puerto, ...resto]) {
  const listo = () => {
    const base = puerto === 80 ? "http://localhost/" : `http://localhost:${puerto}/`;
    mkdirSync(join(DIR, "data"), { recursive: true });
    writeFileSync(join(DIR, "data/servidor.json"), JSON.stringify({ base, llave: LLAVE }));
    console.log(`Sirviendo design/figma en ${base}`);
  };
  servidor.once("listening", listo);
  servidor.once("error", (e) => {
    servidor.off("listening", listo);
    if (e.code !== "EADDRINUSE" || !resto.length) throw e;
    abre(resto);
  });
  servidor.listen(puerto, "127.0.0.1");
}
abre(PUERTOS);
