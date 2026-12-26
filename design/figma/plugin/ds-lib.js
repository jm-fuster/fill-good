// ds-lib.js — ayudas compartidas. `run.mjs` la pone delante de cada script, y corre
// dentro de Figma (`figma` y `ARGS` llegan como parámetros). Lo que tiene en cuenta,
// medido todo y contado en el README:
//  - la opacidad de un color enlazado va en la variable, no en la pintura
//  - foco = capa focus-ring (Figma no proyecta sombras desde un frame sin relleno)
//  - nada de valores sueltos: color, radio, padding, gap y alto van a variables
// De dónde se lee data/*.json. Lo pone `run.mjs`.
const BASE = ARGS.base || 'http://localhost:9232/';
// MEDIDO (2026-12-26): con la ventana de Figma detrás de otra, un setTimeout tarda un
// segundo aunque le pidas 0. Una petición tarda 2 ms y también le deja respirar.
const pausa = () => fetch(BASE + 'cola/estado').catch(() => {});
const __vars = await figma.variables.getLocalVariablesAsync();
// MEDIDO (2026-12-26): leer el nombre de una variable cuesta 0,1 ms, así que buscarla
// recorriéndolas todas eran 20 ms cada vez. Se apuntan una vez.
const __porNombre = new Map(__vars.map((v) => [v.name, v]));
const buscaVar = (n) => { let v = __porNombre.get(n); if (!v && __vars.length > __porNombre.size) { v = __vars.find((x) => x.name === n); if (v) __porNombre.set(n, v); } return v; };
const V = (n) => { const v = buscaVar(n); if (!v) throw new Error('Variable no encontrada: ' + n); return v; };
// Y con esto, todo lo que toca una instancia va el doble de rápido.
figma.skipInvisibleInstanceChildren = true;
const __ts = await figma.getLocalTextStylesAsync();
const TS = (n) => { const s = __ts.find((x) => x.name === n); if (!s) throw new Error('Estilo no encontrado: ' + n); return s; };
// MEDIDO (2026-12-26): las fuentes, todas en UNA espera. Con un await por fuente la
// ejecución se queda colgada sin error hacia la quinta, aunque ya estén cargadas.
const __fonts = [];
for (const style of ['Regular', 'Medium', 'SemiBold', 'Bold', 'ExtraBold']) __fonts.push({ family: 'Parkinsans', style });
for (const family of ['Geist', 'Geist Mono']) for (const style of ['Regular', 'Medium', 'SemiBold']) __fonts.push({ family, style });
await Promise.all(__fonts.map((f) => figma.loadFontAsync(f)));

// MEDIDO (2026-12-26): el fondo de una sección se pinta con el color de partida de la
// pintura aunque esté enlazada. Partiendo de negro salía negro; se parte del valor que
// tiene la variable en el tema claro.
const __inicio = new Map();
function deInicio(v) {
  if (__inicio.has(v.id)) return __inicio.get(v.id);
  let x, w = v;
  for (let i = 0; w && i < 5; i++) { const val = w.valuesByMode; x = val['4:1'] || val[Object.keys(val)[0]]; if (!x || x.type !== 'VARIABLE_ALIAS') break; w = __vars.find((y) => y.id === x.id); }
  const c = x && 'r' in x ? { r: x.r, g: x.g, b: x.b } : { r: 0, g: 0, b: 0 };
  __inicio.set(v.id, c); return c;
}
const solid = (name) => { const v = V(name); return figma.variables.setBoundVariableForPaint({ type: 'SOLID', color: deInicio(v) }, 'color', v); };
// MEDIDO (2026-09-28): con un color enlazado, Figma fija la opacidad de la pintura a
// la alfa de la variable CADA VEZ que resuelve el modo (instancias, modo explícito).
// Una opacidad puesta a mano se pierde. Por eso token/NN (bg-success/15) es una
// variable con la alfa incluida —lo mismo que emite Tailwind con color-mix— y
// border-transparent es la variable `transparent`.
const __colorCol = (await figma.variables.getLocalVariableCollectionsAsync()).find((c) => c.name === 'Color');
function alphaVar(token, opacity) {
  if (opacity === 0) {
    let t = buscaVar('transparent');
    if (!t) { t = figma.variables.createVariable('transparent', __colorCol, 'COLOR'); __vars.push(t); for (const m of ['4:1', '4:2']) t.setValueForMode(m, { r: 1, g: 1, b: 1, a: 0 }); t.scopes = ['FRAME_FILL', 'SHAPE_FILL', 'STROKE_COLOR']; t.setVariableCodeSyntax('WEB', 'transparent'); t.description = 'transparent de Tailwind (border-transparent, bg-transparent). Existe porque en Figma una opacidad 0 a mano sobre otra variable se pierde al cambiar de modo.'; }
    return t.name;
  }
  const pct = Math.round(opacity * 100);
  const name = `alpha/${token}/${pct}`;
  if (!buscaVar(name)) {
    const base = V(token);
    const v = figma.variables.createVariable(name, __colorCol, 'COLOR'); __vars.push(v);
    for (const m of ['4:1', '4:2']) { let val = base.valuesByMode[m]; if (val.type === 'VARIABLE_ALIAS') val = __vars.find((x) => x.id === val.id).valuesByMode[m]; v.setValueForMode(m, { r: val.r, g: val.g, b: val.b, a: (val.a ?? 1) * opacity }); }
    // `brand/on-jar` es `--n-on-jar` en el código y `on-jar` en la clase.
    const clase = token.replace(/^brand\//, ''), web = base.codeSyntax.WEB || `var(--${token})`;
    v.scopes = base.scopes; v.setVariableCodeSyntax('WEB', `color-mix(in oklab, ${web} ${pct}%, transparent)`);
    v.description = `${clase}/${pct} de Tailwind (p. ej. bg-${clase}/${pct}). Variable propia porque en Figma la opacidad de una pintura enlazada la dicta la alfa de la variable al resolver el modo. Se regenera desde ${clase === token ? '--' : ''}${token}.`;
  }
  return name;
}
// list: [[token, opacidad?], ...] de abajo arriba
function setPaints(node, key, list) {
  node[key] = list.map(([n, o]) => solid(o != null && o !== 1 ? alphaVar(n, o) : n));
}
// MEDIDO (2026-09-30): en un TEXTO con estilo, setBoundVariable('fontSize') no hace
// nada visible: el estilo conserva su variable y la nueva queda al lado, sin efecto
// (el titular de la landing salía a 36 en vez de 60, el Input a 16 en escritorio en vez
// del 14 de md:text-sm). Con setRangeBoundVariable sí se aplica, y el texto se desliga
// del estilo, que es lo que hace una clase de tamaño en el código. Con un tamaño de la
// escala se pone también su altura de línea: la del estilo solaparía las líneas.
const bind = (node, field, name) => {
  if (node.type === 'TEXT' && field === 'fontSize') {
    node.setRangeBoundVariable(0, node.characters.length, 'fontSize', V(name));
    const lh = __vars.find((x) => x.name === name.replace('font-size/', 'line-height/'));
    if (lh && name.startsWith('font-size/')) node.setRangeBoundVariable(0, node.characters.length, 'lineHeight', lh);
    return;
  }
  node.setBoundVariable(field, V(name));
};
// Las formas de Nivel: arriba casi recto y abajo redondo. Como en `nivel.css`,
// `rounded-lg` y `rounded-xl` la cogen solos, y el resto de radios se queda igual.
const FORMA = { 'radius/lg': 'control', 'radius/xl': 'card' };
const rad = (node, name) => {
  const f = name.startsWith('shape/') ? name.slice(6) : FORMA[name];
  for (const k of ['topLeftRadius', 'topRightRadius', 'bottomLeftRadius', 'bottomRightRadius']) bind(node, k, f ? `shape/${f}/${k.startsWith('top') ? 'top' : 'bottom'}` : name);
};
const padX = (node, name) => { bind(node, 'paddingLeft', name); bind(node, 'paddingRight', name); };
const padY = (node, name) => { bind(node, 'paddingTop', name); bind(node, 'paddingBottom', name); };

async function text(chars, style, color, parent, opts = {}) {
  const t = figma.createText();
  await t.setTextStyleIdAsync(TS(style).id);
  t.characters = chars;
  setPaints(t, 'fills', [[color, opts.opacity]]);
  if (opts.name) t.name = opts.name;
  if (parent) { parent.appendChild(t); if (opts.fill) { t.layoutSizingHorizontal = 'FILL'; t.textAutoResize = 'HEIGHT'; } }
  return t;
}
function stack(name, parent, gap = 0, dir = 'VERTICAL') {
  const f = figma.createFrame(); f.name = name; f.layoutMode = dir; f.itemSpacing = gap; f.fills = []; f.clipsContent = false;
  if (parent) { parent.appendChild(f); if (parent.layoutMode && parent.layoutMode !== 'NONE') { f.layoutSizingHorizontal = 'FILL'; f.layoutSizingVertical = 'HUG'; } }
  return f;
}

// Iconos: componentes lucide/<nombre> de la página de iconografía
const __iconPage = figma.root.children.find((p) => p.name === '06 · Iconografía');
await __iconPage.loadAsync();
const __icons = {};
function iconComp(name) {
  if (!__icons[name]) { const c = __iconPage.findOne((n) => n.type === 'COMPONENT' && n.name === 'lucide/' + name); if (!c) throw new Error('Icono no encontrado: ' + name); __icons[name] = c; }
  return __icons[name];
}
// MEDIDO (2026-09-30): en un override DENTRO de una instancia pasa lo mismo, y ahí
// solid() se queda corta: pone el color del tema claro también en una copia oscura.
// Se escribe el valor ya resuelto para ese nodo; al cambiar de modo Figma lo vuelve
// a resolver, porque sigue enlazado.
function solidFor(token, node) {
  const v = V(token); let color = { r: 0, g: 0, b: 0 };
  try { const r = v.resolveForConsumer(node); if (r && r.value && 'r' in r.value) color = { r: r.value.r, g: r.value.g, b: r.value.b }; } catch (e) {}
  return figma.variables.setBoundVariableForPaint({ type: 'SOLID', color }, 'color', v);
}
function recolor(node, token) {
  for (const v of node.findAll((n) => n.type === 'VECTOR' || n.type === 'ELLIPSE' || n.type === 'RECTANGLE' || n.type === 'LINE')) {
    if (v.strokes && v.strokes.length) v.strokes = [solidFor(token, v)];
    if (Array.isArray(v.fills) && v.fills.length) v.fills = [solidFor(token, v)];
  }
}
function icon(name, size, token, nodeName) {
  const inst = iconComp(name).createInstance();
  inst.rescale(size / 24); // escala también el trazo: 16 px → 1,33, como el SVG
  if (token) recolor(inst, token);
  inst.name = nodeName || 'icon';
  return inst;
}
// Anillo de foco (ring-3): capa hija absoluta con trazo exterior de 3 px
function focusRing(parent, token, radiusName) {
  const r = figma.createFrame(); r.name = 'focus-ring'; r.fills = []; r.resize(1, 1);
  parent.appendChild(r); r.layoutPositioning = 'ABSOLUTE';
  // el frame nace con 100 px dentro del auto-layout y el padre se queda estirado: se vuelve a ajustar
  if (parent.layoutMode && parent.layoutMode !== 'NONE') for (const k of ['primaryAxisSizingMode', 'counterAxisSizingMode']) { const m = parent[k]; if (m === 'AUTO') { parent[k] = 'FIXED'; parent[k] = 'AUTO'; } }
  r.x = 0; r.y = 0; r.resize(Math.max(1, parent.width), Math.max(1, parent.height));
  r.constraints = { horizontal: 'STRETCH', vertical: 'STRETCH' };
  r.strokes = [solid(token)]; r.strokeWeight = 3; r.strokeAlign = 'OUTSIDE';
  if (radiusName) rad(r, radiusName);
  return r;
}

// props del nombre de variante: "a=1, b=2" → {a:'1', b:'2'}
const variantProps = (name) => Object.fromEntries(name.split(', ').map((p) => p.split('=')));
