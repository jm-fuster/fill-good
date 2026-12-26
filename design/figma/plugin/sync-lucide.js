// sync-lucide.js — pone los iconos de Lucide como los dibuja la versión que usa la app.
// Se concatena detrás de ds-lib.js. Lee data/icons-lucide.json (lo escribe gen-icons.mjs).
// Lucide redibuja iconos sin cambiarles el nombre: aquí se compara el trazo, no el rótulo.
// Al que ha cambiado se le cambia lo de dentro y se queda con su id, así que las copias
// siguen siendo suyas. El que falta sale en la rejilla, en su sitio por orden alfabético.
// Los que la app ya no usa se quedan, y se dicen en `sobran`.
// ARGS.solo_mira: solo dice cuáles son.
const glifos = await (await fetch(BASE + 'data/icons-lucide.json?t=' + Date.now())).json();
const comps = {};
for (const c of __iconPage.findAllWithCriteria({ types: ['COMPONENT'] })) if (c.name.startsWith('lucide/')) comps[c.name] = c;

const TRAZOS = { types: ['VECTOR', 'ELLIPSE', 'RECTANGLE', 'LINE'] };
const huella = (n) => {
  const b = n.absoluteTransform;
  const linea = (v) => {
    const m = v.absoluteTransform;
    return [m[0][2] - b[0][2], m[1][2] - b[1][2], v.width, v.height, v.type === 'VECTOR' ? v.vectorNetwork.vertices.length : 0].map((x) => Math.round(x * 20) / 20).join(' ');
  };
  return n.findAllWithCriteria(TRAZOS).map(linea).sort().join('|');
};
function rellena(c, svg) {
  for (const h of [...c.children]) h.remove();
  for (const h of [...svg.children]) { const x = h.x, y = h.y; c.appendChild(h); h.x = x; h.y = y; }
  for (const v of c.findAllWithCriteria(TRAZOS)) {
    v.constraints = { horizontal: 'SCALE', vertical: 'SCALE' };
    if (v.strokes.length) v.strokes = [solidFor('foreground', v)];
    if (v.fills.length) v.fills = [solidFor('foreground', v)];
  }
}
/** Una casilla nueva, copiada de otra: el icono y debajo su nombre. */
function creaCasilla(nombre) {
  const modelo = Object.values(comps)[0].parent, rejilla = modelo.parent;
  const casilla = modelo.clone();
  const i = rejilla.children.findIndex((x) => x.name.localeCompare(nombre) > 0);
  rejilla.insertChild(i < 0 ? rejilla.children.length : i, casilla);
  casilla.name = nombre;
  for (const h of [...casilla.children]) if (h.type !== 'TEXT') h.remove();
  casilla.children[0].name = nombre;
  casilla.children[0].characters = nombre;
  const c = figma.createComponent();
  casilla.insertChild(0, c);
  c.name = 'lucide/' + nombre;
  c.fills = [];
  c.clipsContent = false;
  c.resize(24, 24);
  return c;
}

const out = { cambian: [], nuevos: [], sobran: Object.keys(comps).filter((n) => !glifos.some((g) => 'lucide/' + g.name === n)) };
for (const g of glifos) {
  const nombre = 'lucide/' + g.name, svg = figma.createNodeFromSvg(g.svg);
  let c = comps[nombre];
  if (!c) {
    out.nuevos.push(nombre);
    if (!ARGS.solo_mira) rellena((c = comps[nombre] = creaCasilla(g.name)), svg);
  } else if (huella(svg) !== huella(c)) {
    out.cambian.push(nombre);
    if (!ARGS.solo_mira) rellena(c, svg);
  }
  svg.remove();
  const desc = `Lucide «${g.name}». En código: ${g.exports.join(', ')}. El color se cambia en cada copia.`;
  if (c && !ARGS.solo_mira && c.description !== desc) c.description = desc;
}
if (out.nuevos.length && !ARGS.solo_mira) {
  const seccion = Object.values(comps)[0].parent.parent.parent, titulo = `Lucide · ${Object.keys(comps).length}`;
  seccion.name = titulo;
  const t = seccion.findAllWithCriteria({ types: ['TEXT'] }).find((x) => /^Lucide · \d+$/.test(x.characters));
  if (t) t.characters = titulo;
}
return out;
