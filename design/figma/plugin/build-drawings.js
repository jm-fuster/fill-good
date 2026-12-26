// build-drawings.js — los dibujos de Nivel como componentes con su nivel de llenado.
// Se concatena detrás de ds-lib.js. Lee data/drawings.json (gen-drawings.mjs).
// ARGS: { slugs: [...] } o { desde, cuantos }; se lanza en tandas.
//
// Cada producto es un set `product/<slug>` con la variante `nivel`. Los componentes
// que ya existían se quedan con su id (son la variante «lleno»), así que lo que los
// usaba cambia de dibujo sin tocarlo. Los trazos van convertidos en relleno para que
// una instancia se pueda estirar a cualquier tamaño, y el color sale de dos
// colecciones con modos: `Líquido` (normal, corre prisa, caducado) y `Dibujo`
// (normal, sobre la jarra, sobre el principal), que se ponen en la instancia o en
// el marco que la lleva.
const D = await (await fetch(BASE + 'data/drawings.json')).json();
const LISTA = D.secciones.flatMap((s) => s.slugs);
const slugs = ARGS.slugs || LISTA.slice(ARGS.desde || 0, (ARGS.desde || 0) + (ARGS.cuantos || 10));

// ── Las dos colecciones ─────────────────────────────────────────────────────
async function coleccion(nombre, modos, valores) {
  const todas = await figma.variables.getLocalVariableCollectionsAsync();
  let c = todas.find((x) => x.name === nombre);
  if (!c) { c = figma.variables.createVariableCollection(nombre); c.renameMode(c.modes[0].modeId, modos[0]); }
  for (const m of modos) if (!c.modes.some((x) => x.name === m)) c.addMode(m);
  for (const [n, desc, alias] of valores) {
    let v = __vars.find((x) => x.name === n);
    if (!v) { v = figma.variables.createVariable(n, c, 'COLOR'); __vars.push(v); v.scopes = ['SHAPE_FILL', 'FRAME_FILL', 'TEXT_FILL', 'STROKE_COLOR']; }
    v.description = desc;
    modos.forEach((m, i) => v.setValueForMode(c.modes.find((x) => x.name === m).modeId, { type: 'VARIABLE_ALIAS', id: V(alias[i]).id }));
  }
  return c;
}
await coleccion('Líquido', ['Normal', 'Corre prisa', 'Caducado'], [['dibujo/líquido', 'El líquido de un dibujo. Amarillo es lo normal; los otros dos modos solo avisan de la prisa.', ['brand/liquid', 'brand/liquid-soon', 'brand/liquid-expired']]]);
await coleccion('Dibujo', ['Normal', 'Sobre la jarra', 'Sobre el principal'], [
  ['dibujo/tinta', 'El contorno y los detalles de un dibujo.', ['brand/ink', 'brand/on-jar', 'primary-foreground']],
  ['dibujo/vidrio', 'El recipiente vacío, por detrás del líquido.', ['brand/glass', alphaVar('brand/on-jar', 0.14), 'primary']],
  ['dibujo/hundido', 'Los detalles que quedan por debajo de la línea del líquido.', ['brand/sunk', 'brand/jar', 'brand/sunk']],
]);
const PINTA = { tinta: solid('dibujo/tinta'), vidrio: solid('dibujo/vidrio'), liquido: solid('dibujo/líquido'), hundido: solid('dibujo/hundido') };
const CAPA = { tinta: 'tinta', vidrio: 'vidrio', liquido: 'líquido', hundido: 'tinta hundida' };
const NEGRO = [{ type: 'SOLID', color: { r: 0, g: 0, b: 0 } }];

// ── Un dibujo a un nivel ────────────────────────────────────────────────────
const taller = figma.createFrame(); __iconPage.appendChild(taller); taller.name = 'taller'; taller.resize(48, 48); taller.clipsContent = false; taller.fills = [];
taller.x = -4000; taller.y = -4000;
function vector(d) { const v = figma.createVector(); taller.appendChild(v); v.x = 0; v.y = 0; v.vectorPaths = [{ windingRule: 'NONZERO', data: d }]; v.strokes = []; v.fills = NEGRO; return v; }
/** Lo que queda de una pieza entre dos alturas, o null si no queda nada. */
function recorta(v, y0, y1) {
  const a = v.y, b = v.y + v.height;
  if (b <= y0 + 0.02 || a >= y1 - 0.02) { v.remove(); return null; }
  if (a >= y0 - 0.02 && b <= y1 + 0.02) return v;
  const r = figma.createRectangle(); taller.appendChild(r); r.x = -10; r.y = y0; r.resize(68, y1 - y0); r.fills = NEGRO;
  // Una línea fina puede rozar la franja con su caja y no tener nada dentro: en ese
  // caso `flatten` no devuelve algo vacío, falla.
  const corte = figma.intersect([v, r], taller);
  try { return figma.flatten([corte], taller); } catch (e) { if (!corte.removed) corte.remove(); return null; }
}
function dibuja(dib, nivel) {
  for (const k of [...taller.children]) k.remove();
  const y = dib.base - nivel * dib.alto, lotes = [];
  const mete = (color, v) => { if (!v) return; const u = lotes[lotes.length - 1]; if (u && u.color === color) u.vs.push(v); else lotes.push({ color, vs: [v] }); };
  for (const p of dib.piezas) {
    const entre = (v) => (p.sube ? recorta(v, y, 60) : p.fin !== undefined ? recorta(v, y, p.fin) : v);
    if ((p.sube || p.fin !== undefined) && nivel === 0) continue;
    if (p.f) mete(p.f, entre(vector(p.d)));
    if (p.s) {
      const v = vector(p.d); v.fills = []; v.strokes = NEGRO; v.strokeWeight = p.g; v.strokeAlign = 'CENTER'; v.strokeCap = 'ROUND'; v.strokeJoin = 'ROUND';
      const t = v.outlineStroke(); v.remove(); taller.appendChild(t); mete(p.s, entre(t));
    }
  }
  const capas = [];
  for (const { color, vs } of lotes) {
    const v = vs.length > 1 ? figma.flatten([figma.union(vs, taller)], taller) : vs[0];
    v.name = CAPA[color]; v.fills = [PINTA[color]]; v.strokes = []; v.constraints = { horizontal: 'SCALE', vertical: 'SCALE' };
    capas.push(v);
  }
  // `flatten` deja lo suyo encima: se vuelve a poner el orden del dibujo
  for (const v of capas) taller.appendChild(v);
  return capas;
}
/** Las letras de un envase, en el hueco de su etiqueta. */
function etiqueta(c, e) {
  const r = figma.createRectangle(); c.appendChild(r); r.name = 'etiqueta'; r.x = e.x; r.y = e.y; r.resize(e.w, e.h); r.cornerRadius = e.rx; r.fills = [PINTA.vidrio]; r.strokes = [PINTA.tinta]; r.strokeWeight = 2.7; r.strokeAlign = 'CENTER'; r.constraints = { horizontal: 'SCALE', vertical: 'SCALE' };
  const t = figma.createText(); c.appendChild(t); t.name = 'letras'; t.fontName = { family: 'Parkinsans', style: 'Bold' }; t.fontSize = 11; t.lineHeight = { value: e.h, unit: 'PIXELS' }; t.characters = 'Sk'; t.textAlignHorizontal = 'CENTER'; t.textAlignVertical = 'CENTER'; t.textAutoResize = 'NONE'; t.resize(e.w, e.h); t.x = e.x; t.y = e.y; t.fills = [PINTA.tinta]; t.constraints = { horizontal: 'SCALE', vertical: 'SCALE' };
  return t;
}

// ── Los sets ────────────────────────────────────────────────────────────────
const pagina = __iconPage;
let banco = pagina.children.find((n) => n.name === 'dibujos (en obras)');
if (!banco) { banco = figma.createFrame(); banco.name = 'dibujos (en obras)'; banco.fills = []; banco.clipsContent = false; pagina.appendChild(banco); banco.x = 0; banco.y = -14000; banco.resize(1648, 100); }
// Sin auto layout mientras se construye: con él, cada pieza nueva recoloca las demás.
if (banco.layoutMode !== 'NONE') banco.layoutMode = 'NONE';
const hechos = [], nuevos = [];
const sets = {}; for (const n of pagina.findAllWithCriteria({ types: ['COMPONENT_SET', 'COMPONENT'] })) if (n.name.startsWith('product/')) sets[n.name] = n;
for (const slug of slugs) {
  const dib = D.dibujos[slug], nombre = 'product/' + slug;
  let set = sets[nombre];
  const variantes = {};
  if (set && set.type === 'COMPONENT_SET') for (const v of set.children) variantes[variantProps(v.name).nivel] = v;
  else if (set) { variantes.lleno = set; set = null; }
  const comps = [];
  for (const [n, nivel] of D.niveles) {
    let c = variantes[n];
    const capas = dibuja(dib, nivel);
    if (!c) { c = figma.createComponent(); banco.appendChild(c); c.fills = []; c.clipsContent = false; c.resize(48, 48); }
    else { for (const k of [...c.children]) k.remove(); if (c.layoutMode !== 'NONE') c.layoutMode = 'NONE'; c.resize(48, 48); c.fills = []; c.clipsContent = false; }
    for (const v of capas) { const x = v.x, y = v.y; c.appendChild(v); v.x = x; v.y = y; }
    if (dib.etiqueta) etiqueta(c, dib.etiqueta);
    c.name = 'nivel=' + n;
    comps.push(c);
  }
  if (!set) { set = figma.combineAsVariants(comps, banco); set.name = nombre; }
  else for (const c of comps) if (c.parent !== set) set.appendChild(c);
  comps.forEach((c, i) => set.insertChild(i, c));
  set.layoutMode = 'HORIZONTAL'; set.itemSpacing = 16; set.paddingLeft = set.paddingRight = set.paddingTop = set.paddingBottom = 16; set.primaryAxisSizingMode = 'AUTO'; set.counterAxisSizingMode = 'AUTO';
  set.strokes = []; setPaints(set, 'fills', [['card']]); rad(set, 'shape/card'); set.clipsContent = false;
  set.description = `${D.nombres[slug]}. El nivel del líquido dice cuánto queda.`;
  if (dib.etiqueta) {
    // Por debajo de 40 px las letras no se leen, y por debajo de 28 no cabe ni su hueco.
    // La app no los pinta (nivel-icon.tsx); en una copia pequeña se apagan con estas dos.
    const prop = (n, tipo, valor) => Object.keys(set.componentPropertyDefinitions).find((k) => k.startsWith(n + '#')) || set.addComponentProperty(n, tipo, valor);
    const texto = prop('letras', 'TEXT', 'Sk'), conLetras = prop('con letras', 'BOOLEAN', true), conHueco = prop('con etiqueta', 'BOOLEAN', true);
    for (const c of comps) {
      c.findChild((n) => n.name === 'letras').componentPropertyReferences = { characters: texto, visible: conLetras };
      c.findChild((n) => n.name === 'etiqueta').componentPropertyReferences = { visible: conHueco };
    }
    set.description += ' Lleva las dos primeras letras del nombre cuando la app no sabe qué producto es. Por debajo de 40 px va sin letras, y por debajo de 28, sin su etiqueta.';
  }
  // Lo que ya tiene su sitio en la página se queda en él. Lo nuevo espera en el banco a que se lo hagas.
  if (set.parent === banco) { const i = LISTA.indexOf(slug); set.x = (i % 4) * 412; set.y = Math.floor(i / 4) * 120; nuevos.push(slug); }
  hechos.push(slug);
}
taller.remove(); if (!banco.children.length) banco.remove();
return { hechos: hechos.length, ultimo: hechos[hechos.length - 1], total: LISTA.length, porColocar: nuevos };
