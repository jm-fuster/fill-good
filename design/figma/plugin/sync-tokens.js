// sync-tokens.js — lleva a Figma los valores de data/tokens.json (generado desde
// globals.css y nivel.css con `npm run figma:datos`). Actualiza por NOMBRE, no crea
// páginas ni toca componentes: los componentes están enlazados a estas variables y se
// actualizan solos. Recalcula también las alpha/* a partir de su token base.
// ARGS.dry = true informa de lo que cambiaría sin escribir.
const data = await (await fetch(BASE + 'data/tokens.json?t=' + Date.now())).json();
const cols = await figma.variables.getLocalVariableCollectionsAsync();
const scale = cols.find((c) => c.name === 'Scale'), type = cols.find((c) => c.name === 'Typography');
const MODES = [['4:1', 'light', 'claro'], ['4:2', 'dark', 'oscuro']];
const same = (a, b) => a && b && ['r', 'g', 'b', 'a'].every((k) => Math.abs((a[k] ?? 1) - (b[k] ?? 1)) < 0.5 / 255);
const changes = [];
const find = (name, col) => __vars.find((x) => x.name === name && x.variableCollectionId === col.id);
// Un valor es un color o el enlace a otra variable ({ alias: 'input' }).
const sameValue = (cur, want) => (want.alias ? cur?.type === 'VARIABLE_ALIAS' && cur.id === find(want.alias, __colorCol)?.id : cur?.type !== 'VARIABLE_ALIAS' && same(cur, want));
function upsertColor(t) {
  let v = find(t.name, __colorCol);
  const isNew = !v;
  const want = (key) => (t.alias ? { alias: t.alias } : t[key]);
  const diff = MODES.filter(([m, key]) => isNew || !sameValue(v.valuesByMode[m], want(key)));
  if (diff.length) changes.push(`${isNew ? 'nueva' : 'cambia'} ${t.name} (${diff.map((d) => d[2]).join(' y ')})`);
  if (ARGS.dry) return;
  if (isNew) { v = figma.variables.createVariable(t.name, __colorCol, 'COLOR'); __vars.push(v); }
  for (const [m, key] of diff) { const w = want(key); v.setValueForMode(m, w.alias ? { type: 'VARIABLE_ALIAS', id: V(w.alias).id } : w); }
  v.scopes = t.scopes; v.setVariableCodeSyntax('WEB', t.web); v.description = t.desc;
}
// primero los tokens y después lo que se enlaza a ellos
for (const t of data.colors.filter((c) => !c.alias)) upsertColor(t);
for (const t of [...data.colors.filter((c) => c.alias), ...data.component]) upsertColor(t);

for (const t of [...data.radius, ...data.shapes, ...data.spacing]) {
  let v = find(t.name, scale);
  const cur = v && v.valuesByMode[scale.modes[0].modeId];
  if (!v || Math.abs(cur - t.value) > 0.001) changes.push(`${v ? 'cambia' : 'nueva'} ${t.name}: ${cur ?? '—'} → ${t.value}`);
  if (ARGS.dry) continue;
  if (!v) { v = figma.variables.createVariable(t.name, scale, 'FLOAT'); __vars.push(v); }
  v.setValueForMode(scale.modes[0].modeId, t.value); v.scopes = /^(radius|shape)\//.test(t.name) ? ['CORNER_RADIUS'] : ['GAP', 'WIDTH_HEIGHT'];
  v.setVariableCodeSyntax('WEB', t.web); if (t.desc) v.description = t.desc;
}
// La familia va enlazada en todos los estilos de texto: al cambiarla aquí cambia la
// letra del archivo entero. Tiene que estar cargada antes, en sus pesos (ds-lib).
for (const t of data.families) {
  const v = find(t.name, type), mode = type.modes[0].modeId, cur = v.valuesByMode[mode];
  if (cur === t.value) continue;
  changes.push(`cambia ${t.name}: ${cur} → ${t.value}`);
  if (ARGS.dry) continue;
  // Figma repinta en ese momento todos los textos, y si alguno lleva un símbolo que
  // la letra no tiene (✓, ⌘) pide también la fuente de la que lo saca. No hay forma de
  // preguntarlo antes: lo dice el error.
  for (let i = 0; i < 12; i++) {
    try { v.setValueForMode(mode, t.value); break; } catch (e) {
      const [, family, style] = e.message.match(/family: "([^"]+)", style: "([^"]+)"/) ?? [];
      if (!family) throw e;
      await figma.loadFontAsync({ family, style });
    }
  }
}
// alpha/<token>/<n>: derivadas, se recalculan desde la base
const resolved = (v, m) => { let x = v.valuesByMode[m]; while (x?.type === 'VARIABLE_ALIAS') x = __vars.find((y) => y.id === x.id).valuesByMode[m]; return x; };
for (const v of __vars.filter((x) => x.name.startsWith('alpha/'))) {
  const base = v.name.slice(6, v.name.lastIndexOf('/')), pct = +v.name.slice(v.name.lastIndexOf('/') + 1);
  const b = find(base, __colorCol); if (!b) { changes.push('HUÉRFANA ' + v.name); continue; }
  for (const [m, , label] of MODES) {
    const bv = resolved(b, m); const want = { r: bv.r, g: bv.g, b: bv.b, a: (bv.a ?? 1) * (pct / 100) };
    if (!same(v.valuesByMode[m], want)) { changes.push(`cambia ${v.name} (${label})`); if (!ARGS.dry) v.setValueForMode(m, want); }
  }
}
return { dry: !!ARGS.dry, changes: changes.length, detail: changes.slice(0, ARGS.limit ?? 40) };
