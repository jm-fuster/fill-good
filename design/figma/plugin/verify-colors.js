// verify-colors.js — comprueba, sin escribir nada, que las variables de Figma
// coinciden con data/tokens.json (globals.css y nivel.css pasados a sRGB): colores,
// variables de componente, formas y medidas, y que cada alpha/<token>/<n> sigue siendo
// su base a ese porcentaje. Tolerancia: medio escalón de 8 bits. Es la condición de
// salida de cualquier cambio de tokens.
const data = await (await fetch(BASE + 'data/tokens.json?t=' + Date.now())).json();
const cols = await figma.variables.getLocalVariableCollectionsAsync();
const scale = cols.find((c) => c.name === 'Scale'), type = cols.find((c) => c.name === 'Typography');
const MODES = [['4:1', 'light', 'claro'], ['4:2', 'dark', 'oscuro']];
const d = (a, b) => Math.max(...['r', 'g', 'b', 'a'].map((k) => Math.abs((a?.[k] ?? 1) - (b?.[k] ?? 1))));
const tol = 0.5 / 255;
const find = (name, col) => __vars.find((x) => x.name === name && x.variableCollectionId === col.id);
const resolved = (v, m) => { let x = v.valuesByMode[m]; while (x?.type === 'VARIABLE_ALIAS') x = __vars.find((y) => y.id === x.id).valuesByMode[m]; return x; };
const bad = [], missing = [];
let ok = 0;
const check = (label, diff, max = tol) => (diff <= max ? ok++ : bad.push(`${label} Δ${diff.toFixed(4)}`));
for (const t of [...data.colors, ...data.component]) {
  const v = find(t.name, __colorCol);
  if (!v) { missing.push(t.name); continue; }
  for (const [m, key, label] of MODES) { const want = t[key].alias ? resolved(find(t[key].alias, __colorCol), m) : t[key]; check(`${t.name} ${label}`, d(resolved(v, m), want)); }
}
for (const t of [...data.radius, ...data.shapes, ...data.spacing]) {
  const v = find(t.name, scale);
  if (!v) { missing.push(t.name); continue; }
  check(t.name, Math.abs(v.valuesByMode[scale.modes[0].modeId] - t.value), 0.001);
}
for (const t of data.families) check(t.name, find(t.name, type).valuesByMode[type.modes[0].modeId] === t.value ? 0 : 1);
for (const v of __vars.filter((x) => x.name.startsWith('alpha/'))) {
  const at = v.name.lastIndexOf('/'), b = find(v.name.slice(6, at), __colorCol), pct = +v.name.slice(at + 1);
  for (const [m, , label] of MODES) { const bv = resolved(b, m); check(`${v.name} ${label}`, d(v.valuesByMode[m], { ...bv, a: (bv.a ?? 1) * (pct / 100) })); }
}
const known = new Set([...data.colors, ...data.component].map((t) => t.name));
const extra = __vars.filter((x) => x.variableCollectionId === __colorCol.id && !known.has(x.name) && !x.name.startsWith('alpha/') && x.name !== 'transparent').map((x) => x.name);
return { comparados: ok + bad.length, coinciden: ok, difieren: bad, faltanEnFigma: missing, sinOrigenEnCodigo: extra };
