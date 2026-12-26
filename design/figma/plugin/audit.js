// audit.js — repasa el archivo sin escribir nada y cuenta, página por página, lo que se
// estropea sin avisar: copias que han perdido su componente, colores escritos a mano,
// textos sin estilo o en otra letra, capas con el nombre que les pone Figma y colores
// que están enlazados pero se siguen viendo como antes de enlazarlos.
// ARGS.p = ids de página. Sin decirlo, todas menos «Archivo», que guarda cosas de fuera.
// ARGS.s = nombres de sección, para mirar solo esas: ◆ PANTALLAS entera pasa de los
// cuatro minutos.
const paginas = figma.root.children.filter((p) => (ARGS.p ? ARGS.p.includes(p.id) : p.name !== 'Archivo' && !p.isPageDivider));
const hex = (c) => '#' + [c.r, c.g, c.b].map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join('');
const dondeEsta = (n) => { let p = n; while (p.parent && p.parent.type !== 'PAGE') p = p.parent; return p.name.slice(0, 24) + ' / ' + n.name.slice(0, 26); };
const suma = (o, k, n) => { (o[k] = o[k] || { veces: 0, donde: dondeEsta(n) }).veces++; };
const vivos = new Map(); // componente → si sigue en el archivo
const variable = new Map(__vars.map((v) => [v.id, v]));
const lejos = (a, b) => Math.max(Math.abs(a.r - b.r), Math.abs(a.g - b.g), Math.abs(a.b - b.b)) > 0.02;
const informe = {};

for (const pagina of paginas) {
  await pagina.loadAsync();
  const o = { capas: 0, copias: 0, copiasRotas: {}, coloresSueltos: {}, otraLetra: {}, textosSinEstilo: {}, sinNombre: {}, coloresViejos: {} };
  const copias = [];
  const mira = (n) => {
    o.capas++;
    if (n.type === 'INSTANCE') copias.push(n);
    for (const k of ['fills', 'strokes']) for (const p of Array.isArray(n[k]) ? n[k] : []) {
      if (p.type !== 'SOLID' || p.visible === false || n.type === 'SECTION') continue;
      const v = variable.get(p.boundVariables?.color?.id);
      if (!v) suma(o.coloresSueltos, `${k} ${hex(p.color)}`, n);
      else if (lejos(p.color, v.resolveForConsumer(n).value)) suma(o.coloresViejos, `${k} ${v.name} se ve ${hex(p.color)}`, n);
    }
    if (n.type === 'TEXT') for (const s of n.getStyledTextSegments(['fontName', 'textStyleId'])) {
      if (!['Parkinsans', 'Geist Mono'].includes(s.fontName.family)) suma(o.otraLetra, s.fontName.family, n);
      if (!s.textStyleId) suma(o.textosSinEstilo, `${s.fontName.family} ${s.fontName.style}`, n);
    }
    if (/^(Frame|Group|Rectangle|Vector|Ellipse|Text|Component|Instance) \d+$/.test(n.name)) suma(o.sinNombre, n.name.replace(/ \d+$/, ''), n);
    // Lo que una copia tiene oculto se ve en `children` y falla al leerlo.
    for (const h of n.children || []) try { mira(h); } catch (e) { o.ocultas = (o.ocultas || 0) + 1; }
  };
  for (const n of pagina.children.filter((x) => !ARGS.s || ARGS.s.includes(x.name))) {
    try { mira(n); } catch (e) { o.ocultas = (o.ocultas || 0) + 1; }
    await pausa();
  }
  o.copias = copias.length;
  for (const i of copias) {
    let m;
    try { m = await i.getMainComponentAsync(); } catch (e) { continue; }
    if (m && !vivos.has(m.id)) { let p = m; while (p.parent) p = p.parent; vivos.set(m.id, p.type === 'DOCUMENT' && !m.remote); }
    if (!m || !vivos.get(m.id)) suma(o.copiasRotas, i.name.slice(0, 30), i);
  }
  for (const k of Object.keys(o)) if (typeof o[k] === 'object' && !Object.keys(o[k]).length) delete o[k];
  informe[pagina.name] = o;
}
return informe;
