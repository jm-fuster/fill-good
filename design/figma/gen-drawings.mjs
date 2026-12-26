// Los dibujos de Nivel en piezas que Figma entiende (`data/drawings.json`).
//
// Figma solo admite trazados con órdenes absolutas M, L, C y Z, y no conoce ni el
// `clip-path` ni las variables con las que la app sube y baja el líquido. Así que
// aquí se separa cada dibujo en piezas (vidrio, líquido, tinta y tinta hundida) y se
// apunta por dónde pasa la línea del líquido en cada uno de los cinco niveles. Los
// monta `plugin/build-drawings.js`.
//
// Sale de `bodies.ts`, que a su vez sale de `assets/nivel/*.svg`.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const OUT = fileURLToPath(new URL("./data/", import.meta.url));
const ICONS = join(ROOT, "src/lib/product-icons");
mkdirSync(OUT, { recursive: true });

/** Un módulo de TypeScript sin dependencias de las que tirar. */
async function lee(ruta) {
  const js = stripTypeScriptTypes(readFileSync(ruta, "utf8"))
    .replace(/^import .*$/gm, "")
    .replace(/ICON_VIEWBOXES/g, "{}");
  return import("data:text/javascript," + encodeURIComponent(js));
}
const { NIVEL_BODIES } = await lee(join(ICONS, "nivel/bodies.ts"));
const { NIVEL_LABELS } = await lee(join(ICONS, "nivel/labels.ts"));
const { ICON_SECTIONS, ICON_LABELS } = await lee(join(ICONS, "catalog.ts"));

export const NIVELES = [["lleno", 1], ["tres cuartos", 0.75], ["mitad", 0.5], ["un cuarto", 0.25], ["vacío", 0]];

// ── Trazados ─────────────────────────────────────────────────────────────────
const N = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };
const r3 = (n) => Math.round(n * 1000) / 1000;

/** Un arco, en curvas de un cuarto de vuelta como mucho. */
function arco(x1, y1, rx, ry, giro, largo, sentido, x2, y2) {
  if (!rx || !ry || (x1 === x2 && y1 === y2)) return [["L", x2, y2]];
  rx = Math.abs(rx); ry = Math.abs(ry);
  const f = (giro * Math.PI) / 180, c = Math.cos(f), s = Math.sin(f);
  const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2, xp = c * dx + s * dy, yp = -s * dx + c * dy;
  const crece = (xp / rx) ** 2 + (yp / ry) ** 2;
  if (crece > 1) { rx *= Math.sqrt(crece); ry *= Math.sqrt(crece); }
  const den = rx * rx * yp * yp + ry * ry * xp * xp;
  const k = Math.sqrt(Math.max(0, rx * rx * ry * ry - den) / den) * (largo === sentido ? -1 : 1);
  const cxp = (k * rx * yp) / ry, cyp = (-k * ry * xp) / rx;
  const cx = c * cxp - s * cyp + (x1 + x2) / 2, cy = s * cxp + c * cyp + (y1 + y2) / 2;
  const a1 = Math.atan2((yp - cyp) / ry, (xp - cxp) / rx);
  let da = Math.atan2((-yp - cyp) / ry, (-xp - cxp) / rx) - a1;
  if (sentido && da < 0) da += 2 * Math.PI;
  if (!sentido && da > 0) da -= 2 * Math.PI;
  const n = Math.max(1, Math.ceil(Math.abs(da) / (Math.PI / 2) - 1e-6)), paso = da / n, t = (4 / 3) * Math.tan(paso / 4);
  const p = (u, v) => [cx + c * rx * u - s * ry * v, cy + s * rx * u + c * ry * v];
  return Array.from({ length: n }, (_, i) => {
    const a = a1 + i * paso, b = a + paso;
    const [ca, sa, cb, sb] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)];
    return ["C", ...p(ca - t * sa, sa + t * ca), ...p(cb + t * sb, sb - t * cb), ...(i === n - 1 ? [x2, y2] : p(cb, sb))];
  });
}

/** El trazado con órdenes absolutas M, L, C y Z. */
export function absoluto(d) {
  const t = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/g) ?? [];
  const sal = [];
  let i = 0, op = "", x = 0, y = 0, x0 = 0, y0 = 0, cx = 0, cy = 0, ant = "";
  while (i < t.length) {
    if (/[a-zA-Z]/.test(t[i])) op = t[i++];
    const O = op.toUpperCase(), rel = op !== O, a = t.slice(i, i + N[O]).map(Number);
    i += N[O];
    if (O === "Z") { sal.push(["Z"]); x = x0; y = y0; ant = "Z"; continue; }
    if (rel) {
      if (O === "H") a[0] += x;
      else if (O === "V") a[0] += y;
      else if (O === "A") { a[5] += x; a[6] += y; }
      else for (let j = 0; j < a.length; j += 2) { a[j] += x; a[j + 1] += y; }
    }
    if (O === "M") { sal.push(["M", ...a]); [x, y] = a; x0 = x; y0 = y; op = rel ? "l" : "L"; }
    else if (O === "L") { sal.push(["L", ...a]); [x, y] = a; }
    else if (O === "H") { x = a[0]; sal.push(["L", x, y]); }
    else if (O === "V") { y = a[0]; sal.push(["L", x, y]); }
    else if (O === "C" || O === "S") {
      const c = O === "C" ? a : [...(/[CS]/.test(ant) ? [2 * x - cx, 2 * y - cy] : [x, y]), ...a];
      sal.push(["C", ...c]); [cx, cy, x, y] = c.slice(2);
    } else if (O === "Q" || O === "T") {
      const q = O === "Q" ? a : [...(/[QT]/.test(ant) ? [2 * x - cx, 2 * y - cy] : [x, y]), ...a];
      const [qx, qy, X, Y] = q;
      sal.push(["C", x + (2 / 3) * (qx - x), y + (2 / 3) * (qy - y), X + (2 / 3) * (qx - X), Y + (2 / 3) * (qy - Y), X, Y]);
      cx = qx; cy = qy; x = X; y = Y;
    } else if (O === "A") { sal.push(...arco(x, y, a[0], a[1], a[2], a[3], a[4], a[5], a[6])); x = a[5]; y = a[6]; }
    ant = O;
  }
  return sal;
}
const escrito = (cs) => cs.map(([o, ...n]) => [o, ...n.map(r3)].join(" ")).join(" ");
/** Lo más alto por donde pasa: en una curva no lo dicen sus puntos de control. */
function techo(cs) {
  let y = Infinity, py = 0;
  for (const [o, ...n] of cs) {
    if (o === "Z") continue;
    const fin = n[n.length - 1];
    if (o === "C") for (let i = 1; i <= 40; i++) { const u = i / 40, v = 1 - u; y = Math.min(y, v ** 3 * py + 3 * v * v * u * n[1] + 3 * v * u * u * n[3] + u ** 3 * fin); }
    else y = Math.min(y, fin);
    py = fin;
  }
  return y;
}
const circulo = (x, y, r) => `M${x - r} ${y}A${r} ${r} 0 1 1 ${x + r} ${y}A${r} ${r} 0 1 1 ${x - r} ${y}Z`;

// ── Piezas ───────────────────────────────────────────────────────────────────
const COLOR = { "--n-ink": "tinta", "--n-glass": "vidrio", "--n-liquid": "liquido", "--n-sunk": "hundido" };
const color = (v) => (!v || v === "none" ? undefined : COLOR[v.match(/var\((--[\w-]+)\)/)?.[1]] ?? (() => { throw new Error("color sin nombre: " + v); })());
const grosor = (v) => ({ "var(--n-line)": 3.3, "var(--n-thin)": 2.7 })[v] ?? (v ? Number(v) : undefined);
const NIVEL = /inset\(calc\(([\d.]+)px - var\(--n-level,1\)\*([\d.]+)px\) 0 (?:0|([\d.]+)px)\)/;

function piezas(slug, body) {
  const sal = [];
  let linea = null, grupo = null;
  const fija = (base, alto) => {
    if (linea && (Math.abs(linea.base - base) > 0.06 || Math.abs(linea.alto - alto) > 0.06)) throw new Error(`${slug}: dos líneas de líquido distintas`);
    linea ??= { base: r3(base), alto: r3(alto) };
  };
  for (const m of body.matchAll(/<(\/?)(\w+)([^>]*?)\/?>/g)) {
    const [, cierra, tag, resto] = m;
    if (tag === "g") {
      if (cierra) { grupo = null; continue; }
      const c = resto.match(NIVEL);
      grupo = { fin: 48 - Number(c[3] ?? 0) };
      fija(Number(c[1]), Number(c[2]));
      continue;
    }
    const a = Object.fromEntries([...resto.matchAll(/([\w-]+)="([^"]*)"/g)].map((x) => [x[1], x[2]]));
    const cs = absoluto(tag === "circle" ? circulo(+a.cx, +a.cy, +a.r) : a.d);
    const f = color(a.fill), s = color(a.stroke);
    if (!f && !s) continue; // el cuadro transparente que da su tamaño al grupo
    const p = { d: escrito(cs), ...(f && { f }), ...(s && { s, g: grosor(a["stroke-width"]) }) };
    if (grupo) p.fin = grupo.fin;
    const c = a.style?.match(NIVEL);
    if (c) { p.sube = true; fija(techo(cs) + Number(c[1]), Number(c[2])); }
    sal.push(p);
  }
  if (!linea) throw new Error(slug + ": sin líquido");
  return { ...linea, piezas: sal };
}

const dibujos = Object.fromEntries(Object.entries(NIVEL_BODIES).map(([k, b]) => [k, { ...piezas(k, b), ...(NIVEL_LABELS[k] && { etiqueta: NIVEL_LABELS[k] }) }]));
const enCatalogo = new Set(ICON_SECTIONS.flatMap((s) => s.slugs));
const SITIOS = ["nevera", "congelador", "despensa"];
const NOMBRES = { nevera: "Nevera", congelador: "Congelador", despensa: "Despensa", ticket: "Ticket", "envase-botella": "Botella", "envase-caja": "Caja", "envase-cuenco": "Cuenco", "envase-garrafa": "Garrafa", "envase-taper": "Táper", "envase-tarro": "Tarro" };
const secciones = [
  ...ICON_SECTIONS.map((s) => ({ titulo: s.title, slugs: s.slugs })),
  { titulo: "Envases para lo que la app no reconoce", slugs: Object.keys(NIVEL_LABELS) },
  { titulo: "Sitios de la casa", slugs: SITIOS },
  { titulo: "Portada", slugs: ["ticket"] },
];
const puestos = new Set(secciones.flatMap((s) => s.slugs));
const sueltos = Object.keys(dibujos).filter((k) => !puestos.has(k)), faltan = [...puestos].filter((k) => !dibujos[k]);
if (sueltos.length || faltan.length) throw new Error(`sin sección: ${sueltos}; sin dibujo: ${faltan}`);
const nombre = (k) => ICON_LABELS[k] ?? NOMBRES[k] ?? k[0].toUpperCase() + k.slice(1).replace(/-/g, " ");
writeFileSync(join(OUT, "drawings.json"), JSON.stringify({ niveles: NIVELES, secciones, nombres: Object.fromEntries([...puestos].map((k) => [k, nombre(k)])), dibujos }));
console.log({ dibujos: Object.keys(dibujos).length, catalogo: enCatalogo.size, piezas: Object.values(dibujos).reduce((a, d) => a + d.piezas.length, 0), bytes: JSON.stringify(dibujos).length });
