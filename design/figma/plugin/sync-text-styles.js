// sync-text-styles.js — pone los estilos de texto como están en la app.
// Se concatena detrás de ds-lib.js. ARGS.estilos: [[nombre, tamaño, línea, grosor,
// espaciado en %, descripción, mono, tachado]], tal cual en data/text-styles.json.
// El tachado va en un estilo aparte porque, puesto a mano, se comparte entre las
// variantes en cuanto su texto se enlaza a la misma propiedad.
// El estilo que ya existe se queda con su id: solo cambia lo que mide.
const PESO = { 400: 'Regular', 500: 'Medium', 600: 'SemiBold', 700: 'Bold', 800: 'ExtraBold' };
const valor = (v) => { const x = v.valuesByMode[Object.keys(v.valuesByMode)[0]]; return typeof x === 'number' ? x : null; };
const deTamano = __vars.filter((v) => v.name.startsWith('font-size/'));
const estilos = ARGS.estilos || (await (await fetch(BASE + 'data/text-styles.json')).json()).estilos;
const nuevos = [], cambiados = [];
for (const [nombre, fs, lh, fw, ls, desc, mono, tacha] of estilos) {
  let s = __ts.find((x) => x.name === nombre); const antes = s && [s.fontName.style, s.fontSize, s.lineHeight.value, s.letterSpacing.value].join(' ');
  if (!s) { s = figma.createTextStyle(); s.name = nombre; __ts.push(s); nuevos.push(nombre); }
  // Lo enlazado se suelta antes de cambiarlo: si no, manda la variable de antes.
  for (const k of ['fontSize', 'lineHeight', 'letterSpacing', 'fontStyle', 'fontWeight']) if (s.boundVariables && s.boundVariables[k]) s.setBoundVariable(k, null);
  s.fontName = { family: mono ? 'Geist Mono' : 'Parkinsans', style: PESO[fw] };
  s.fontSize = fs; s.lineHeight = { value: lh, unit: 'PIXELS' }; s.letterSpacing = { value: ls, unit: 'PERCENT' }; s.textDecoration = tacha ? 'STRIKETHROUGH' : 'NONE'; s.description = desc;
  s.setBoundVariable('fontFamily', V(mono ? 'font-family/mono' : /^(Title|Display|Landing)/.test(nombre) ? 'font-family/heading' : 'font-family/sans'));
  const v = deTamano.find((x) => valor(x) === fs);
  if (v) { s.setBoundVariable('fontSize', v); const l = __vars.find((x) => x.name === v.name.replace('font-size/', 'line-height/')); if (l && valor(l) === lh) s.setBoundVariable('lineHeight', l); }
  const ahora = [s.fontName.style, s.fontSize, s.lineHeight.value, s.letterSpacing.value].join(' '); if (antes && antes !== ahora) cambiados.push(nombre + ': ' + antes + ' → ' + ahora);
}
return { nuevos, cambiados, sobran: __ts.filter((x) => !estilos.some((e) => e[0] === x.name)).map((x) => x.name) };
