// contrast.js — busca textos y dibujos que no se leen sobre lo que tienen detrás. Hace
// falta porque en claro hay colores que valen lo mismo (`card` y `brand/on-jar`,
// `foreground` y `brand/on-liquid`): enlazar el que no es no se nota hasta que la
// pantalla pasa a oscuro.
// ARGS: { modo: 'Dark' | 'Light', min: 3, piezas: false, desde: 0, segundos: 100 }
//   piezas = mira los componentes en vez de las pantallas
//   desde  = por dónde seguir, si la vez anterior devolvió `sigue`
//   s      = nombres de sección de ◆ PANTALLAS, para mirar solo esas
// No escribe nada: poner cada pantalla en oscuro para mirarla tuvo Figma parado más de
// media hora, así que el valor de cada variable en ese modo se resuelve aquí.
// Siempre sale algo que está bien: lo desactivado (se dice con cuánta opacidad va) y lo
// que va encima de una jarra, porque el fondo se busca en las capas que contienen a cada
// texto y la jarra está al lado.
const inicio = Date.now(), tope = (ARGS.segundos || 100) * 1000, min = ARGS.min || 3;
const colecciones = await figma.variables.getLocalVariableCollectionsAsync();
const coleccion = new Map(colecciones.map((c) => [c.id, c])), variable = new Map(__vars.map((v) => [v.id, v]));
// Lo que rellena un dibujo por dentro. Lo que tiene que leerse es su contorno.
const RELLENO = new Set(['dibujo/líquido', 'dibujo/vidrio', 'dibujo/hundido', 'brand/liquid']);
const modo = __colorCol.modes.find((m) => m.name === (ARGS.modo || 'Dark')).modeId;
const valorDe = (v, nodo) => {
  for (let i = 0; v && i < 8; i++) {
    const c = coleccion.get(v.variableCollectionId);
    // Por el id: cada vez que se piden las colecciones, Figma da objetos nuevos.
    const m = c.id === __colorCol.id ? modo : (nodo.resolvedVariableModes || {})[c.id] || c.defaultModeId;
    const x = v.valuesByMode[m] ?? v.valuesByMode[c.defaultModeId];
    if (x?.type !== 'VARIABLE_ALIAS') return x;
    v = variable.get(x.id);
  }
};
const memo = new Map();
const color = (p, nodo) => {
  const v = variable.get(p.boundVariables?.color?.id);
  if (!v) return { ...p.color, a: p.opacity ?? 1, nombre: 'suelto' };
  if (!memo.has(v)) { const x = valorDe(v, nodo); if (v.variableCollectionId !== __colorCol.id) return { ...x, a: x.a ?? 1, nombre: v.name }; memo.set(v, { ...x, a: x.a ?? 1, nombre: v.name }); }
  return memo.get(v);
};
const canal = (x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
const luz = (c) => 0.2126 * canal(c.r) + 0.7152 * canal(c.g) + 0.0722 * canal(c.b);
const contraste = (a, b) => { const [x, y] = [luz(a), luz(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const encima = (f, b) => ({ r: f.r * f.a + b.r * (1 - f.a), g: f.g * f.a + b.g * (1 - f.a), b: f.b * f.a + b.b * (1 - f.a), a: 1 });
const visibles = (l) => (Array.isArray(l) ? l.filter((p) => p.visible !== false) : []);
const tintas = (n) => {
  if (n.type === 'TEXT') return n.getStyledTextSegments(['fills']).flatMap((s) => visibles(s.fills));
  const t = visibles(n.strokes);
  return t.length ? t : visibles(n.fills);
};

const DIBUJO = ['VECTOR', 'BOOLEAN_OPERATION', 'STAR', 'POLYGON'];
const raices = [];
for (const p of figma.root.children.filter((x) => (ARGS.piezas ? /^0\d · (Acciones|Formularios|Navegación|Overlays|Contenido|Datos)$|PATRONES/.test(x.name) : x.name.includes('PANTALLAS')))) {
  await p.loadAsync();
  raices.push(...(ARGS.piezas ? p.findAllWithCriteria({ types: ['COMPONENT'] }) : p.children.filter((s) => s.type === 'SECTION' && (!ARGS.s || ARGS.s.includes(s.name))).flatMap((s) => s.children.filter((n) => n.getPluginData('pantalla')))));
}
const malos = {};
let mirados = 0, i = ARGS.desde || 0;
// `fondo` va bajando con cada capa que pinta algo; con una imagen o un degradado detrás
// no se sabe qué hay, y esa parte se salta.
const mira = (n, fondo, nombre, opacidad, raiz) => {
  if (n.visible === false) return;
  const o = opacidad * (n.opacity ?? 1);
  if (n.type === 'TEXT' || DIBUJO.includes(n.type)) {
    for (const p of fondo ? tintas(n) : []) {
      if (p.type !== 'SOLID') continue;
      const c = color(p, n);
      if (c.a < 0.05 || (n.type !== 'TEXT' && RELLENO.has(c.nombre))) continue;
      mirados++;
      const k = contraste(encima({ ...c, a: c.a * o }, fondo), fondo);
      if (k >= min) continue;
      const g = `${c.nombre}${o < 1 ? ` al ${Math.round(o * 100)} %` : ''} sobre ${nombre} = ${k.toFixed(2)} (${n.type === 'TEXT' ? 'texto' : 'dibujo'})`;
      (malos[g] = malos[g] || { veces: 0, donde: new Set() }).veces++;
      if (malos[g].donde.size < 5) malos[g].donde.add(raiz + (n.type === 'TEXT' ? ` «${n.characters.slice(0, 20)}»` : ''));
    }
    return;
  }
  for (const p of visibles(n.fills)) {
    if (p.type !== 'SOLID') { fondo = null; nombre = '?'; continue; }
    const c = color(p, n);
    if (c.a < 0.02) continue;
    if (c.a > 0.99) { fondo = c; nombre = c.nombre; } else if (fondo) { fondo = encima(c, fondo); nombre += ' + ' + c.nombre; }
  }
  for (const h of n.children || []) try { mira(h, fondo, nombre, o, raiz); } catch (e) {}
};
const pagina = { ...valorDe(V('background'), figma.root), a: 1 };
for (; i < raices.length && Date.now() - inicio < tope; i++) {
  const n = raices[i];
  mira(n, pagina, 'la página', 1, n.getPluginData('pantalla') || (n.parent.type === 'COMPONENT_SET' ? n.parent.name + ' · ' : '') + n.name);
  await pausa();
}
return {
  mirados, total: raices.length, sigue: i < raices.length ? i : null,
  malos: Object.entries(malos).sort((a, b) => b[1].veces - a[1].veces).map(([g, m]) => `${m.veces}× ${g} → ${[...m.donde].join(' | ')}`),
};
