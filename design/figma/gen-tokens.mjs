// Genera el payload de variables de Figma DESDE las hojas de estilo (nunca a mano).
// Salida: design/figma/data/tokens.json (no se versiona: se regenera).
//
// El archivo de Figma enseña la app como la ve la gente, o sea con Nivel puesto. Por
// eso cada valor se resuelve como lo resuelve el navegador, capa sobre capa:
//
//   claro    :root (globals.css)  <  html[data-look="nivel"] (nivel.css)
//   oscuro   :root  <  .dark  <  html[data-look="nivel"]  <  html.dark[data-look="nivel"]
//
// El aspecto anterior, que en la app se puede volver a poner en Ajustes, no está en
// Figma: está en su historial de versiones («Antes de Nivel · 26-dic-2026»).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const read = (path) =>
  readFileSync(new URL(path, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const globals = read("../../src/app/globals.css");
const nivel = read("../../src/app/nivel.css");

/** El cuerpo de la primera regla que empieza por ese selector, a esa sangría. */
function block(css, selector, indent = "") {
  // Solo, o el primero de una lista: el oscuro de Nivel vale también para el escáner.
  const at = [" {\n", ",\n"]
    .map((end) => css.indexOf(`\n${indent}${selector}${end}`))
    .find((i) => i >= 0);
  if (at === undefined) throw new Error("no encuentro la regla " + selector);
  return css.slice(css.indexOf("{\n", at), css.indexOf(`\n${indent}}\n`, at));
}
const vars = (body) => {
  const out = {};
  for (const m of body.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/--([\w-]+):\s*([^;]+);/g))
    out[m[1]] = m[2].replace(/\s+/g, " ").trim();
  return out;
};
const root = vars(block(globals, ":root"));
const look = vars(block(nivel, 'html[data-look="nivel"]'));
const light = { ...root, ...look };
const dark = {
  ...root,
  ...vars(block(globals, ".dark")),
  ...look,
  ...vars(block(nivel, 'html.dark[data-look="nivel"]', "  ")),
};

// ── Color ───────────────────────────────────────────────────────────────────

const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGamma = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
const r5 = (n) => +n.toFixed(5);

function fromOklab([L, a, b], alpha = 1) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lin = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  const [r, g, bl] = lin.map((v) => r5(toGamma(Math.min(1, Math.max(0, v)))));
  return { r, g, b: bl, a: alpha, clipped: lin.some((v) => v < -1e-4 || v > 1 + 1e-4) };
}
function toOklab({ r, g, b }) {
  const [R, G, B] = [r, g, b].map(toLinear);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** Un color de CSS a sRGB: hexadecimal, `rgb(r g b / a%)` u `oklch(L C H / a%)`. */
function parse(str) {
  if (str.startsWith("#")) {
    const n = str.slice(1).match(/../g).map((h) => r5(parseInt(h, 16) / 255));
    return { r: n[0], g: n[1], b: n[2], a: 1 };
  }
  const [, fn, body] = str.match(/^(rgb|oklch)\((.+)\)$/) ?? [];
  if (!fn) throw new Error("no sé leer el color " + str);
  const [value, a] = body.split("/").map((s) => s.trim());
  const n = value.split(/\s+/).map(Number);
  const alpha = a ? parseFloat(a) / (a.endsWith("%") ? 100 : 1) : 1;
  if (fn === "rgb") return { r: r5(n[0] / 255), g: r5(n[1] / 255), b: r5(n[2] / 255), a: alpha };
  const h = (n[2] * Math.PI) / 180;
  return fromOklab([n[0], n[1] * Math.cos(h), n[1] * Math.sin(h)], alpha);
}
/** Lo que vale un token en un tema, siguiendo los `var()`. */
function valueOf(theme, name) {
  const raw = theme[name];
  if (!raw) throw new Error("no existe --" + name);
  const ref = raw.match(/^var\(--([\w-]+)\)$/);
  return ref ? valueOf(theme, ref[1]) : parse(raw);
}
const rgba = ({ r, g, b, a }) => ({ r, g, b, a });

// Scopes sacados del recuento de uso por prefijo (bg/text/border/ring/fill/stroke).
const S = {
  surface: ["FRAME_FILL", "SHAPE_FILL"],
  surfaceRing: ["FRAME_FILL", "SHAPE_FILL", "STROKE_COLOR", "EFFECT_COLOR"],
  onColor: ["TEXT_FILL", "SHAPE_FILL", "STROKE_COLOR"],
  status: ["FRAME_FILL", "SHAPE_FILL", "TEXT_FILL", "STROKE_COLOR", "EFFECT_COLOR"],
  line: ["STROKE_COLOR", "FRAME_FILL", "SHAPE_FILL"],
  ring: ["STROKE_COLOR", "EFFECT_COLOR"],
  graphic: ["FRAME_FILL", "SHAPE_FILL", "STROKE_COLOR"],
  textOnly: ["TEXT_FILL"],
};
const scopes = {
  background: S.surfaceRing, card: S.surfaceRing, popover: S.surface, secondary: S.surface,
  muted: S.surface, accent: S.surface, sidebar: S.surface, "sidebar-accent": S.surface,
  foreground: ["TEXT_FILL", "SHAPE_FILL", "STROKE_COLOR", "FRAME_FILL", "EFFECT_COLOR"],
  "muted-foreground": ["TEXT_FILL", "SHAPE_FILL", "STROKE_COLOR", "FRAME_FILL"],
  primary: S.status, destructive: S.status, success: S.status, warning: S.status,
  border: S.line, input: S.line, "input-border": ["STROKE_COLOR"],
  "sidebar-border": ["STROKE_COLOR", "FRAME_FILL", "SHAPE_FILL", "EFFECT_COLOR"],
  ring: S.ring, "sidebar-ring": S.ring,
  "chart-1": S.graphic, "chart-2": S.graphic, "chart-3": S.graphic, "chart-4": S.graphic, "chart-5": S.graphic,
  price: S.textOnly,
  "n-ink": S.status, "n-glass": S.surface, "n-liquid": S.graphic,
  "n-liquid-soon": S.graphic, "n-liquid-expired": S.graphic, "n-sunk": S.graphic,
  "n-on-liquid": S.onColor, "n-jar": S.surface, "n-on-jar": S.status, "n-hairline": S.line,
};
const notes = {
  "chart-3": "Acento cálido de precios para gráficas e iconos (3:1). Como TEXTO usa price: por eso no tiene scope de texto.",
  price: "El acento de precios cuando es TEXTO (AA). Solo scope de texto.",
  success: "ok / en stock. Es la misma berenjena que primary: que haya es lo normal, y el color se guarda para lo que corre prisa.",
  warning: "caduca pronto",
  destructive: "caducado / eliminar",
  input: "El relleno de los campos en oscuro (bg-input/30) y el interruptor apagado.",
  "input-border": "El borde de campos, casillas e interruptores apagados (border-input). Es lo único que dice dónde están, y por eso va a 3:1.",
  border: "Bordes y separadores (también como relleno). Por fuera, las tarjetas no lo llevan: se separan del fondo por el color.",
  "n-ink": "La tinta: el contorno de los dibujos y de las casillas. Clase text-ink / border-ink.",
  "n-glass": "El vidrio: el hueco de un recipiente sin llenar.",
  "n-liquid": "El líquido. Es amarillo cuando todo va bien. Nunca es color de texto: sobre blanco no llega a 2:1.",
  "n-liquid-soon": "El líquido de lo que caduca pronto.",
  "n-liquid-expired": "El líquido de lo que ya ha caducado.",
  "n-sunk": "Los detalles de un dibujo que quedan por debajo de la línea del líquido.",
  "n-on-liquid": "Texto e iconos encima del líquido, salvo del rojo, que lo lleva blanco.",
  "n-jar": "La jarra de las cabeceras: berenjena en los dos temas.",
  "n-on-jar": "Texto e iconos encima de la jarra.",
  "n-hairline": "Los separadores de dentro de una tarjeta.",
};
/**
 * `n-ink` se guarda en la carpeta `brand/`; lo demás se llama como en el código. En el
 * archivo no sale «Nivel»: es como llamamos nosotros a la identidad, y quien lo abre no
 * lo conoce.
 */
const figmaName = (token) => token.replace(/^n-/, "brand/");

const isColor = (v) => /^(#|oklch\(|rgb\()/.test(v) || /^var\(--[\w-]+\)$/.test(v);
const order = Object.keys(light).filter((k) => isColor(light[k]) && !k.startsWith("font-"));
const colors = order.map((token) => {
  const L = valueOf(light, token), D = valueOf(dark, token);
  const sc = scopes[token] ?? (token.endsWith("foreground") ? S.onColor : null);
  if (!sc) throw new Error("sin scope: " + token);
  const alias = light[token].match(/^var\(--([\w-]+)\)$/)?.[1];
  const gam = [L.clipped && "claro", D.clipped && "oscuro"].filter(Boolean);
  const desc = [
    notes[token],
    `Código: --${token}`,
    `Light ${light[token]} · Dark ${dark[token]}`,
    gam.length ? `Fuera de sRGB en ${gam.join(" y ")}: valor recortado (ΔE OKLab < 0,02, imperceptible).` : null,
  ].filter(Boolean).join("\n");
  return {
    name: figmaName(token), token, light: rgba(L), dark: rgba(D),
    ...(alias ? { alias: figmaName(alias) } : {}),
    scopes: sc, web: `var(--${token})`, desc,
  };
});

// ai-fill: dos paradas por tema, del degradado de --ai-fill
const stops = (v) => [...v.matchAll(/#[0-9a-f]{6}|oklch\([^)]*\)/gi)].map((m) => m[0]);
const [lf, lt] = stops(light["ai-fill"]), [df, dt] = stops(dark["ai-fill"]);
colors.push(
  { name: "ai-fill/from", light: rgba(parse(lf)), dark: rgba(parse(df)), scopes: S.surface, web: "var(--ai-fill)", desc: `Parada inicial del degradado --ai-fill (115deg). Light ${lf} · Dark ${df}\nArranca en el color exacto de --primary.` },
  { name: "ai-fill/to", light: rgba(parse(lt)), dark: rgba(parse(dt)), scopes: S.surface, web: "var(--ai-fill)", desc: `Parada final del degradado --ai-fill (115deg). Light ${lt} · Dark ${dt}\nLleva texto encima, así que no puede aclararse hasta el amarillo del líquido.` },
);

// ── Variables de componente ─────────────────────────────────────────────────
// No existen como token en el código: son la traducción del `dark:` de una clase, que
// cambia de color con el tema, y de los color-mix que Tailwind calcula al vuelo.

const T = (theme, name) => valueOf(theme, name.replace(/^brand\//, "n-"));
/** `input/30`: el token a ese porcentaje. A secas, el token (enlazado). */
function shade(theme, spec) {
  if (spec === "transparent") return { r: 1, g: 1, b: 1, a: 0 };
  if (spec.startsWith("black/")) return { r: 0, g: 0, b: 0, a: +spec.slice(6) / 100 };
  if (spec.startsWith("mix:")) {
    const [, space, a, b, pct] = spec.split(":");
    const A = toOklab(T(theme, a)), B = toOklab(T(theme, b)), k = +pct / 100;
    if (space === "oklab") return rgba(fromOklab(A.map((v, i) => v + (B[i] - v) * k)));
    // en oklch el tono gira por el camino corto
    const lch = ([L, x, y]) => [L, Math.hypot(x, y), Math.atan2(y, x)];
    const [p, q] = [lch(A), lch(B)];
    let turn = q[2] - p[2];
    if (turn > Math.PI) turn -= 2 * Math.PI;
    if (turn < -Math.PI) turn += 2 * Math.PI;
    const [L, C, H] = [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + turn * k];
    return rgba(fromOklab([L, C * Math.cos(H), C * Math.sin(H)]));
  }
  const [name, pct] = spec.split("/");
  const base = T(theme, name);
  return pct ? { ...rgba(base), a: +(base.a * (+pct / 100)).toFixed(4) } : { alias: name };
}
const component = [
  ["effect/ring-50", "ring/50", "ring/50", ["EFFECT_COLOR", "STROKE_COLOR"], "color-mix(in oklab, var(--ring) 50%, transparent)", "ring-ring/50: el anillo de foco."],
  ["effect/destructive-ring", "destructive/20", "destructive/40", ["EFFECT_COLOR", "STROKE_COLOR"], "color-mix(in oklab, var(--destructive) 20%, transparent)", "ring-destructive/20 dark:ring-destructive/40: el anillo de un campo con error."],
  ["component/button/outline-bg", "background", "input/30", S.surface, "bg-background dark:bg-input/30", "Fondo del botón outline."],
  ["component/button/outline-bg-hover", "muted", "input/50", S.surface, "hover:bg-muted dark:hover:bg-input/50", "Fondo del botón outline con el ratón encima."],
  ["component/button/outline-border", "border", "input", ["STROKE_COLOR"], "border-border dark:border-(--input)", "Borde del botón outline. En oscuro es el suave (--input), no el de los campos."],
  ["component/button/secondary-bg-hover", "mix:oklch:secondary:foreground:5", "mix:oklch:secondary:foreground:5", S.surface, "color-mix(in oklch, var(--secondary), var(--foreground) 5%)", "Fondo del botón secondary con el ratón encima."],
  ["component/button/ghost-bg-hover", "muted", "muted/50", S.surface, "hover:bg-muted dark:hover:bg-muted/50", "Fondo del botón ghost con el ratón encima."],
  ["component/destructive/bg", "destructive/10", "destructive/15", S.surface, "bg-destructive/10 dark:bg-destructive/15", "Tinte de Button y Badge destructive."],
  ["component/destructive/bg-hover", "destructive/20", "destructive/25", S.surface, "hover:bg-destructive/20 dark:hover:bg-destructive/25", "El mismo tinte con el ratón encima."],
  ["component/destructive/text-hover", "mix:oklab:destructive:foreground:20", "mix:oklab:destructive:foreground:20", S.onColor, "color-mix(in oklab, var(--destructive), var(--foreground) 20%)", "Texto del botón destructive con el ratón encima: se refuerza para no bajar de 4,5:1."],
  ["component/input/bg", "transparent", "input/30", S.surface, "bg-transparent dark:bg-input/30", "Relleno de campos y casillas."],
  ["component/input/bg-hover", "transparent", "input/50", S.surface, "dark:hover:bg-input/50", "Relleno del desplegable con el ratón encima."],
  ["component/input/bg-disabled", "input/50", "input/80", S.surface, "disabled:bg-input/50 dark:disabled:bg-input/80", "Relleno de un campo desactivado."],
  ["component/input/border-invalid", "destructive", "destructive/50", ["STROKE_COLOR"], "aria-invalid:border-destructive dark:aria-invalid:border-destructive/50", "Borde de un campo con error."],
  ["component/switch/track-off", "input", "input/80", S.surface, "data-unchecked:bg-input dark:data-unchecked:bg-input/80", "Carril del interruptor apagado."],
  ["component/switch/thumb-on", "background", "primary-foreground", S.surface, "bg-background dark:data-checked:bg-primary-foreground", "Bolita del interruptor encendido."],
  ["component/switch/thumb-off", "background", "foreground", S.surface, "bg-background dark:data-unchecked:bg-foreground", "Bolita del interruptor apagado."],
  ["component/tabs/trigger-text", "foreground/60", "muted-foreground", S.onColor, "text-foreground/60 dark:text-muted-foreground", "Texto de una pestaña sin elegir."],
  ["component/tabs/active-bg", "background", "input/30", S.surface, "data-active:bg-background dark:data-active:bg-input/30", "Fondo de la pestaña elegida."],
  ["component/tabs/active-border", "transparent", "input", ["STROKE_COLOR"], "border-transparent dark:data-active:border-(--input)", "Borde de la pestaña elegida."],
  ["component/modal/overlay", "black/10", "black/10", S.surface, "bg-black/10 backdrop-blur-xs", "El velo de detrás de un panel."],
  ["component/scanner/velo", "black/50", "black/50", S.surface, "rgb(0 0 0 / 0.5)", "El velo de la cámara, fuera del recorte del ticket."],
].map(([name, l, d, sc, web, desc]) => ({
  name, light: shade(light, l), dark: shade(dark, d), scopes: sc, web,
  desc: `${desc} NO EXISTE COMO TOKEN EN CÓDIGO: sale de la clase. Se regenera desde los tokens base.`,
}));

// ── Formas y medidas ────────────────────────────────────────────────────────

const radiusBase = parseFloat(light.radius) * 16; // 0.75rem
const radius = [
  ["sm", 0.6], ["md", 0.8], ["lg", 1], ["xl", 1.4], ["2xl", 1.8], ["3xl", 2.2], ["4xl", 2.6],
].map(([k, f]) => ({
  name: `radius/${k}`, value: +(radiusBase * f).toFixed(2), web: `var(--radius-${k})`,
  desc: k === "lg" ? "rounded-lg. Los controles no lo usan: llevan shape/control."
    : k === "xl" ? "rounded-xl. Las tarjetas no lo usan: llevan shape/card."
      : `rounded-${k} = --radius × ${f}`,
}));
radius.unshift({ name: "radius/base", value: radiusBase, web: "var(--radius)", desc: "--radius: 0.75rem. Los demás se derivan de este en código; en Figma son números: se cambia en código y se regenera." });
radius.push({ name: "radius/full", value: 9999, web: "calc(infinity * 1px)", desc: "rounded-full" });

// La forma de vaso: arriba casi recto y abajo redondo. Son dos números por forma,
// los que van a las esquinas de arriba y los que van a las de abajo.
const corners = (css, where) => {
  const m = css?.match(/(\d+)px (\d+)px (\d+)px (\d+)px/);
  if (!m || m[1] !== m[2] || m[3] !== m[4]) throw new Error("no encuentro la forma de " + where);
  return [+m[1], +m[3]];
};
const after = (text, where) => {
  const at = nivel.indexOf(text);
  if (at < 0) throw new Error("no encuentro " + text);
  return corners(nivel.slice(at, at + 400).match(/\d+px \d+px \d+px \d+px/)?.[0], where);
};
const shapes = [
  ["control", corners(look["n-round-control"], "control"), "rounded-lg y rounded-control: botones, campos, chips, avisos."],
  ["control-lg", after('&[data-size="lg"]', "control-lg"), "Button lg e icon-lg."],
  ["control-sm", after('&[data-size="xs"]', "control-sm"), "Button xs y sm, y sus iconos."],
  ["card", corners(look["n-round-card"], "card"), "rounded-xl: tarjetas, filas, paneles."],
  ["tag", after("@utility rounded-tag", "tag"), "rounded-tag: contadores y etiquetas sueltas."],
  ["badge", after('[data-slot="badge"]', "badge"), "Badge."],
  ["fab", after("@utility rounded-fab", "fab"), "rounded-fab: el botón de escanear y el flotante."],
  ["tab", after('[data-slot="tabs-trigger"]', "tab"), "La pestaña dentro de su barra."],
  ["checkbox", after('[data-slot="checkbox"]', "checkbox"), "La casilla, que es un vasito."],
  ["jar", after('[data-slot="jar"] {', "jar"), "La jarra de las cabeceras. Colgada del borde de la pantalla, arriba va a 0."],
].flatMap(([name, [top, bottom], desc]) => [
  { name: `shape/${name}/top`, value: top, web: `${top}px`, desc: `Esquinas de arriba. ${desc}` },
  { name: `shape/${name}/bottom`, value: bottom, web: `${bottom}px`, desc: `Esquinas de abajo. ${desc}` },
]);

// Pasos de Tailwind con ≥5 usos en src/ (recuento del 2026-09-28)
const steps = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 16, 20, 24, 28, 32, 40];
const spacing = steps.map((n) => ({
  name: `spacing/${String(n).replace(".", "_")}`,
  value: n * 4,
  web: n === 0 ? "0" : `calc(var(--spacing) * ${n})`,
  desc: `Tailwind ${n} = ${n * 4}px${n === 11 ? " · touch target mínimo (h-11)" : n === 12 ? " · bottom nav / Button lg (h-12)" : ""}`,
}));

// La letra de la casa. El nombre de la variable de CSS sigue siendo --font-geist-sans.
if (!look["font-geist-sans"]?.startsWith("var(--font-parkinsans)"))
  throw new Error("nivel.css ya no pone Parkinsans: revisa la familia");
const families = [{ name: "font-family/sans", value: "Parkinsans", web: "var(--font-sans)" }];

const OUT = fileURLToPath(new URL("./data/", import.meta.url));
mkdirSync(OUT, { recursive: true });
writeFileSync(
  OUT + "tokens.json",
  JSON.stringify({ colors, component, radius, shapes, spacing, families }),
);
console.log(
  `${colors.length} colores · ${component.length} de componente · ${radius.length} radios · ` +
    `${shapes.length / 2} formas · ${spacing.length} espaciados`,
);
