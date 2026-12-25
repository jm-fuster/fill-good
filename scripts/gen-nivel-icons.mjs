// Pasa los dibujos de la marca Nivel (`assets/nivel/*.svg`) a lo que usa la app:
//
//   src/lib/product-icons/nivel/bodies.ts   los dibujos, solo para el servidor
//   src/lib/product-icons/nivel/sprite.svg  los mismos, para el navegador
//   src/lib/product-icons/nivel/slugs.ts    qué hay dibujado y qué envase lleva
//                                           el nombre escrito
//
// Los SVG son la fuente: se abren y se retocan en Figma, y aquí no se edita nada
// a mano. Lo que cada trazo es lo dice su color, así que hay que respetarlos:
//
//   relleno líquido + contorno tinta   recipiente: se llena según lo que queda
//   relleno vidrio + contorno tinta    pieza cerrada (un tapón): no se llena
//   solo contorno tinta                detalle
//   solo relleno tinta                 detalle macizo
//   solo contorno vidrio               línea clara sobre un detalle macizo
//   <rect id="etiqueta">               hueco de las dos letras del nombre
//
// El ORDEN también cuenta. Un detalle dibujado detrás de un recipiente es suyo:
// lo que queda por debajo del nivel cambia de tinta, porque en el tema oscuro una
// línea clara sobre el amarillo no se ve. Los que van antes del primer recipiente
// o detrás de una pieza cerrada se quedan como están, y es donde tiene que ir lo
// que asoma por fuera (el tallo de una hoja) o lo que va sobre un tapón.
//
// Uso:
//   node scripts/gen-nivel-icons.mjs           # escribe los tres archivos
//   node scripts/gen-nivel-icons.mjs --check   # falla si no cuadran

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..");
const SRC = join(ROOT, "assets", "nivel");
const OUT = join(ROOT, "src", "lib", "product-icons", "nivel");

const INK = "#4a1d63";
const LIQUID = "#f5b51f";
const GLASS = "#f0e5f6";
/** Los dos grosores del juego. Cualquier otro se queda como venga. */
const OUTLINE = 3.3;
const DETAIL = 2.7;
/** Los envases genéricos: no son un producto, llevan dos letras de su nombre. */
const VESSEL_PREFIX = "envase-";

const check = process.argv.includes("--check");
const lf = (text) => text.replace(/\r\n/g, "\n");
const r2 = (n) => String(Math.round(n * 100) / 100);

function fail(msg) {
  console.error(`\x1b[31m✖ ${msg}\x1b[0m`);
  process.exit(1);
}

// ── Caja real de un trazado ─────────────────────────────────────────────────
// El nivel se mide desde lo más alto hasta lo más bajo del recipiente, y eso no
// sale de los puntos de control: en una curva quedan fuera del dibujo. Se recorre
// el trazado y se mira por dónde pasa.

const ARGS = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };

function commands(d) {
  const tokens = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)/g) ?? [];
  const out = [];
  let i = 0;
  let op = "";
  while (i < tokens.length) {
    if (/[a-zA-Z]/.test(tokens[i])) {
      op = tokens[i];
      i += 1;
      if (!(op.toUpperCase() in ARGS)) fail(`Orden de trazado sin soporte: ${op}`);
      if (/z/i.test(op)) {
        out.push([op]);
        continue;
      }
    }
    const n = ARGS[op.toUpperCase()];
    out.push([op, ...tokens.slice(i, i + n).map(Number)]);
    i += n;
    if (op === "M") op = "L";
    if (op === "m") op = "l";
  }
  return out;
}

function arcYs(x1, y1, [rx0, ry0, tilt, large, sweep], x2, y2) {
  let rx = rx0;
  let ry = ry0;
  const phi = (tilt * Math.PI) / 180;
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);
  const dx = (x1 - x2) / 2;
  const dy = (y1 - y2) / 2;
  const xp = cos * dx + sin * dy;
  const yp = -sin * dx + cos * dy;
  const grow = (xp / rx) ** 2 + (yp / ry) ** 2;
  if (grow > 1) {
    rx *= Math.sqrt(grow);
    ry *= Math.sqrt(grow);
  }
  const den = rx * rx * yp * yp + ry * ry * xp * xp;
  const num = Math.max(0, rx * rx * ry * ry - den);
  const k = Math.sqrt(num / den) * (large === sweep ? -1 : 1);
  const cxp = (k * rx * yp) / ry;
  const cyp = (-k * ry * xp) / rx;
  const cy = sin * cxp + cos * cyp + (y1 + y2) / 2;
  const from = Math.atan2((yp - cyp) / ry, (xp - cxp) / rx);
  let span = Math.atan2((-yp - cyp) / ry, (-xp - cxp) / rx) - from;
  if (sweep && span < 0) span += 2 * Math.PI;
  if (!sweep && span > 0) span -= 2 * Math.PI;
  return Array.from({ length: 33 }, (_, i) => {
    const a = from + (span * i) / 32;
    return cy + rx * Math.cos(a) * sin + ry * Math.sin(a) * cos;
  });
}

/** Lo más alto y lo más bajo por donde pasa el trazado. */
function verticalExtent(d) {
  const ys = [];
  let x = 0;
  let y = 0;
  let startX = 0;
  let startY = 0;
  let ctrl = null;
  let prev = "";
  for (const [op, ...v] of commands(d)) {
    const up = op.toUpperCase();
    const ax = (n) => (op === up ? n : x + n);
    const ay = (n) => (op === up ? n : y + n);
    if (up === "Z") {
      x = startX;
      y = startY;
    } else if (up === "H") {
      x = ax(v[0]);
    } else if (up === "V") {
      y = ay(v[0]);
    } else if (up === "M" || up === "L") {
      [x, y] = [ax(v[0]), ay(v[1])];
      if (up === "M") [startX, startY] = [x, y];
    } else if (up === "A") {
      const [nx, ny] = [ax(v[5]), ay(v[6])];
      ys.push(...arcYs(x, y, v, nx, ny));
      [x, y] = [nx, ny];
    } else {
      // Bézier, cúbica o cuadrática, con su punto de control reflejado si toca.
      const smooth = up === "S" || up === "T";
      const family = up === "C" || up === "S" ? "CS" : "QT";
      const mirrored =
        smooth && ctrl && family.includes(prev)
          ? [2 * x - ctrl[0], 2 * y - ctrl[1]]
          : [x, y];
      const pts = [];
      for (let i = 0; i < v.length; i += 2) pts.push([ax(v[i]), ay(v[i + 1])]);
      const [nx, ny] = pts[pts.length - 1];
      const controls = [...(smooth ? [mirrored] : []), ...pts.slice(0, -1)];
      for (let i = 1; i <= 48; i += 1) {
        const t = i / 48;
        const u = 1 - t;
        ys.push(
          controls.length === 2
            ? u ** 3 * y +
                3 * u * u * t * controls[0][1] +
                3 * u * t * t * controls[1][1] +
                t ** 3 * ny
            : u * u * y + 2 * u * t * controls[0][1] + t * t * ny,
        );
      }
      ctrl = controls[controls.length - 1];
      [x, y] = [nx, ny];
    }
    ys.push(y);
    prev = up;
  }
  return { top: Math.min(...ys), bottom: Math.max(...ys) };
}

// ── Del SVG a los papeles ───────────────────────────────────────────────────

const attr = (tag, name) =>
  tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1] ?? null;

function parse(file) {
  const text = lf(readFileSync(join(SRC, file), "utf8"));
  if (attr(text, "viewBox") !== "0 0 48 48") {
    fail(`${file}: el lienzo tiene que ser de 48 × 48.`);
  }
  const shapes = [];
  let label = null;
  for (const [tag] of text.matchAll(/<(?:path|circle|rect|ellipse|g|line)\b[^>]*>/g)) {
    if (tag.startsWith("<rect") && attr(tag, "id") === "etiqueta") {
      const [x, y, w, h] = ["x", "y", "width", "height"].map((a) =>
        Number(attr(tag, a)),
      );
      label = { x, y, w, h, rx: Number(attr(tag, "rx") ?? 0) };
      continue;
    }
    const isCircle = tag.startsWith("<circle");
    if (!isCircle && !tag.startsWith("<path")) {
      fail(`${file}: solo se admiten <path>, <circle> y la etiqueta. Sobra ${tag}`);
    }
    if (attr(tag, "transform")) {
      fail(`${file}: hay un transform. Aplánalo antes de exportar.`);
    }
    const fill = (attr(tag, "fill") ?? "none").toLowerCase();
    const stroke = (attr(tag, "stroke") ?? "none").toLowerCase();
    const width = Number(attr(tag, "stroke-width") ?? 0);
    const geometry = isCircle
      ? { cx: attr(tag, "cx"), cy: attr(tag, "cy"), r: attr(tag, "r") }
      : { d: attr(tag, "d") };
    const role =
      fill === LIQUID && stroke === INK
        ? "vessel"
        : fill === GLASS && stroke === INK
          ? "closed"
          : fill === "none" && stroke === INK
            ? "line"
            : fill === INK && stroke === "none"
              ? "solid"
              : fill === "none" && stroke === GLASS
                ? "light"
                : null;
    if (!role) {
      fail(`${file}: no sé qué es un trazo con relleno ${fill} y contorno ${stroke}.`);
    }
    if (role === "vessel" && isCircle) {
      fail(`${file}: un recipiente tiene que ser un <path>.`);
    }
    shapes.push({ role, width, ...geometry });
  }
  if (!shapes.some((s) => s.role === "vessel")) {
    fail(`${file}: no tiene ningún recipiente que llenar.`);
  }
  return { shapes, label };
}

// ── De los papeles al dibujo ────────────────────────────────────────────────
// Los colores y el nivel los pone quien lo pinta (`nivel.css` y `NivelIcon`), con
// variables: el mismo dibujo vale para los dos temas y para cualquier cantidad.
// El nivel es un recorte rectangular, en unidades del lienzo.

const weight = (w) =>
  w === OUTLINE ? "var(--n-line)" : w === DETAIL ? "var(--n-thin)" : r2(w);

const element = (shape, attrs) =>
  shape.d
    ? `<path d="${shape.d}" ${attrs}/>`
    : `<circle cx="${shape.cx}" cy="${shape.cy}" r="${shape.r}" ${attrs}/>`;

function detail(shape, ink, glass) {
  if (shape.role === "solid") return element(shape, `fill="${ink}"`);
  const color = shape.role === "light" ? glass : ink;
  return element(
    shape,
    `fill="none" stroke="${color}" stroke-width="${weight(shape.width)}"`,
  );
}

function draw({ shapes }) {
  const extents = new Map(
    shapes
      .filter((s) => s.role === "vessel")
      .map((s) => [s, verticalExtent(s.d)]),
  );
  // Todos los recipientes de un dibujo se llenan a la vez: el nivel es uno solo,
  // de lo más bajo a lo más alto entre todos.
  const top = Math.min(...[...extents.values()].map((e) => e.top));
  const bottom = Math.max(...[...extents.values()].map((e) => e.bottom));
  const cut = (from) =>
    `calc(${r2(bottom - from)}px - var(--n-level,1)*${r2(bottom - top)}px)`;

  let out = "";
  let open = null;
  let own = [];
  const close = () => {
    if (!open) return;
    if (own.length > 0) {
      out += own.map((s) => detail(s, "var(--n-ink)", "var(--n-glass)")).join("");
      // El trazado vacío fija la caja del grupo en el lienzo entero, que es
      // respecto a la que se mide el recorte.
      out +=
        `<g style="clip-path:inset(${cut(0)} 0 ${r2(48 - bottom)}px)">` +
        `<path d="M0 0h48v48H0z" fill="none"/>` +
        own.map((s) => detail(s, "var(--n-sunk)", "var(--n-liquid)")).join("") +
        `</g>`;
    }
    // El contorno va lo último: así ningún detalle lo cruza.
    out += element(open, `fill="none" stroke="var(--n-ink)" stroke-width="var(--n-line)"`);
    open = null;
    own = [];
  };
  for (const shape of shapes) {
    if (shape.role === "vessel") {
      close();
      open = shape;
      out += element(shape, `fill="var(--n-glass)"`);
      out += `<path d="${shape.d}" fill="var(--n-liquid)" style="clip-path:inset(${cut(extents.get(shape).top)} 0 0)"/>`;
    } else if (shape.role === "closed") {
      close();
      out += element(
        shape,
        `fill="var(--n-glass)" stroke="var(--n-ink)" stroke-width="${weight(shape.width)}"`,
      );
    } else if (open) {
      own.push(shape);
    } else {
      out += detail(shape, "var(--n-ink)", "var(--n-glass)");
    }
  }
  close();
  return out;
}

const files = readdirSync(SRC)
  .filter((f) => f.endsWith(".svg"))
  .sort();
if (files.length === 0) fail("No hay ningún dibujo en assets/nivel.");
const icons = files.map((file) => {
  const icon = parse(file);
  const slug = file.slice(0, -".svg".length);
  if (slug.startsWith(VESSEL_PREFIX) !== Boolean(icon.label)) {
    fail(`${file}: los envases genéricos, y solo ellos, llevan etiqueta.`);
  }
  return { slug, label: icon.label, body: draw(icon) };
});

const header =
  `// GENERADO - no editar a mano. Sale de assets/nivel/*.svg con\n` +
  `// scripts/gen-nivel-icons.mjs.\n\n`;

const bodies =
  header +
  `/**\n` +
  ` * Los dibujos de Nivel. Solo para el servidor: al navegador le llegan en el HTML\n` +
  ` * o por el sprite, nunca en el JS (lo vigila \`check-bundle-budget\`).\n` +
  ` */\n` +
  `export const NIVEL_BODIES: Record<string, string> = {\n` +
  icons.map(({ slug, body }) => `  "${slug}":\n    '${body}',\n`).join("") +
  `};\n`;

const sprite =
  `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48">\n` +
  `<!-- GENERADO - no editar a mano. Sale de assets/nivel con scripts/gen-nivel-icons.mjs. -->\n` +
  icons
    .map(({ slug, body }) => `<symbol id="${slug}" viewBox="0 0 48 48">${body}</symbol>`)
    .join("\n") +
  `\n</svg>\n`;

const slugs =
  header +
  `/** Lo que está dibujado en Nivel, sin los envases genéricos. */\n` +
  `export const NIVEL_SLUGS: ReadonlySet<string> = new Set([\n` +
  icons
    .filter((i) => !i.label)
    .map(({ slug }) => `  "${slug}",\n`)
    .join("") +
  `]);\n\n` +
  `/** Hueco de la etiqueta de cada envase, en el lienzo de 48 × 48. */\n` +
  `export const NIVEL_LABELS = {\n` +
  icons
    .filter((i) => i.label)
    .map(({ slug, label: l }) =>
      `  "${slug}": { x: ${l.x}, y: ${l.y}, w: ${l.w}, h: ${l.h}, rx: ${l.rx} },\n`,
    )
    .join("") +
  `} as const;\n`;

const outputs = [
  ["bodies.ts", bodies],
  ["sprite.svg", sprite],
  ["slugs.ts", slugs],
];
if (check) {
  const stale = outputs.filter(([name, expected]) => {
    try {
      return lf(readFileSync(join(OUT, name), "utf8")) !== expected;
    } catch {
      return true;
    }
  });
  if (stale.length > 0) {
    fail(
      `No cuadran con assets/nivel: ${stale.map(([name]) => name).join(", ")}.\n` +
        `Regenera con: node scripts/gen-nivel-icons.mjs`,
    );
  }
  console.log(`Iconos de Nivel al día (${icons.length} dibujos).`);
} else {
  mkdirSync(OUT, { recursive: true });
  for (const [name, text] of outputs) writeFileSync(join(OUT, name), text);
  console.log(`Escritos los iconos de Nivel (${icons.length} dibujos).`);
}
