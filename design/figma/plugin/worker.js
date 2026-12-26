// worker.js — se queda dentro de Figma recogiendo los encargos de `run.mjs`.
// Se lanza una vez por sesión con figma_execute (el cargador está en el README) y
// desde ahí todo va por la terminal. Los corre de uno en uno.
// Si uno pasa de su tiempo se devuelve el error y se sigue con el siguiente, pero lo
// que estaba haciendo no se para: puede dejar algo a medias.
const W = String(Date.now());
const BASE = ARGS.base;
const AsyncFn = Object.getPrototypeOf(async function () {}).constructor;
await fetch(BASE + 'cola/alta?w=' + W);

const corre = async (e) => {
  let reloj;
  try {
    const v = await Promise.race([
      new AsyncFn('figma', 'ARGS', e.src)(figma, e.args),
      new Promise((_, mal) => { reloj = setTimeout(() => mal(new Error(`Más de ${e.tope / 1000} s sin acabar`)), e.tope); }),
    ]);
    return { v };
  } catch (x) {
    return { error: String((x && x.message) || x), pila: String((x && x.stack) || '').slice(0, 600) };
  } finally {
    clearTimeout(reloj);
  }
};

// Sin esperar a que acabe: si no, figma_execute se quedaría abierto.
(async () => {
  let fallos = 0;
  while (fallos < 40) {
    let e;
    try {
      e = await (await fetch(BASE + 'cola/siguiente?w=' + W)).json();
      fallos = 0;
    } catch {
      fallos++;
      await new Promise((r) => setTimeout(r, 1500));
      continue;
    }
    if (e.fin) return;
    if (e.nada) continue;
    const o = await corre(e);
    await fetch(BASE + 'cola/hecho/' + e.id, { method: 'POST', body: JSON.stringify(o) }).catch(() => {});
  }
})();
return 'trabajando';
