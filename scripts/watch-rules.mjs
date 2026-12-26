/**
 * Qué se avisa cuando algo falla en Fill Good, y qué se calla.
 *
 * Cada aviso es una incidencia en un repositorio privado de GitHub, y GitHub manda
 * el correo: así no hace falta contratar nada, queda el historial y se cierra al
 * arreglarlo. Lo que decide este archivo es lo difícil de un aviso, que no es
 * enviarlo sino que se siga leyendo: el mismo fallo no abre dos, uno que se repite
 * escribe como mucho una vez al día, y lo que se cura solo se cierra solo.
 *
 * Lógica pura: las preguntas las hace `watch.mjs` y esto lo fija
 * `npm run check:fallos`.
 */

/** El plan gratuito de Supabase. Al pasarse, la base queda en solo lectura. */
const FREE_BYTES = 500 * 1024 * 1024;
const FULL_FROM = 0.8;
/** La copia es diaria. GitHub se retrasa a ratos, y una perdida no es una alarma. */
const BACKUP_HOURS = 50;
/** Un fallo que sigue pasando vuelve a escribir, pero no cada tres horas. */
const TELL_AGAIN_HOURS = 20;

/*
  Los fallos de Google en el plan gratuito: vienen y se van, y no los arregla nadie
  de aquí. Uno suelto no se cuenta; cinco en un día ya es que la IA no está dando
  servicio.
*/
const COMES_AND_GOES = new Set(["IA saturada", "IA lenta", "ChunkLoadError"]);
const COMES_AND_GOES_FROM = 5;

const TZ = "Europe/Madrid";
const day = (at) =>
  new Date(at).toLocaleDateString("es-ES", { day: "numeric", month: "long", timeZone: TZ });
const time = (at) =>
  new Date(at).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit", timeZone: TZ });
const hoursBetween = (a, b) => (new Date(b) - new Date(a)) / 3_600_000;
const veces = (n) => (n === 1 ? "1 vez" : `${n} veces`);
/** En una tabla de Markdown, una barra o un salto rompen la fila. */
const cell = (text) => String(text ?? "—").replace(/\|/g, "\\|").replace(/\s+/g, " ");

/**
 * Lo que va mal ahora mismo.
 *
 * `state: true` es algo que está o no está (la web caída): se cierra solo cuando se
 * pasa. Un fallo apuntado no: que no se repita en tres horas no quiere decir que
 * esté arreglado, y eso lo decide quien lo mira.
 */
export function problemsFound({ web, database, failures, lastBackup, now }) {
  const problems = [];

  const down = web.filter((page) => !page.ok);
  if (down.length > 0) {
    problems.push({
      key: "web",
      state: true,
      title: "La web no responde",
      body: `He probado dos veces, con medio minuto entre una y otra:

${down.map((page) => `- \`${page.path}\`: ${page.what}`).join("\n")}

Mira si Vercel tiene una avería (https://www.vercel-status.com) y si el último despliegue acabó bien. Si no es eso, pásale este aviso a Claude.`,
    });
  }

  if (!database.ok) {
    problems.push({
      key: "base",
      state: true,
      title: "La base de datos no responde",
      body: `Supabase contesta: ${database.what}.

Puede ser una avería suya (https://status.supabase.com) o que el proyecto esté en pausa: el plan gratuito lo pausa tras una semana sin uso, y se reactiva desde su panel. Mientras tanto la app abre, pero no carga nada de nadie.`,
    });
  } else if (database.bytes > FREE_BYTES * FULL_FROM) {
    const percent = Math.round((database.bytes / FREE_BYTES) * 100);
    problems.push({
      key: "espacio",
      state: true,
      title: `La base va por el ${percent} % del espacio gratuito`,
      body: `Ocupa ${Math.round(database.bytes / 1024 / 1024)} de 500 MB. Al llegar al tope, Supabase la deja en solo lectura: la app abriría, pero no guardaría nada.

Pásale este aviso a Claude para ver qué ocupa y qué se puede borrar.`,
    });
  }

  const age = lastBackup ? hoursBetween(lastBackup, now) : Infinity;
  if (age > BACKUP_HOURS) {
    problems.push({
      key: "copia",
      state: true,
      title: lastBackup
        ? `No hay copia de la base desde el ${day(lastBackup)}`
        : "La base no tiene ninguna copia",
      body: `La copia se hace sola cada noche y se guarda treinta días. Si esto sigue así, llegará un momento en que no quede ninguna.

En la pestaña «Actions» de este repositorio, «Copia diaria» dice por qué ha fallado.`,
    });
  }

  for (const f of failures) {
    if (COMES_AND_GOES.has(f.kind) && f.times < COMES_AND_GOES_FROM) continue;
    problems.push({
      key: `fallo ${f.place} ${f.kind}`,
      state: false,
      at: f.last_at,
      title: `Algo falla: ${f.place} (${f.kind})`,
      body: `Ha pasado **${veces(f.times)}** el ${day(f.last_at)}, la última a las ${time(f.last_at)}.

| | |
|---|---|
| Dónde | ${cell(f.place)} |
| Tipo | ${cell(f.kind)} |
| Qué dice | ${cell(f.detail)} |
| Versión publicada | ${cell(f.version)} |
| Referencia | ${cell(f.digest)} |

Pásale este aviso a Claude para que lo mire. Cuando esté arreglado, ciérralo: si vuelve a pasar, te llega otro.`,
    });
  }
  return problems;
}

/** Lo que el vigilante recuerda de un aviso va escondido al final de su texto. */
const MARK = /\n*<!-- fill-good (\{.*\}) -->\s*$/;

function withMark(body, mark) {
  // Un «-->» dentro cerraría el comentario antes de tiempo.
  return `${body}\n\n<!-- fill-good ${JSON.stringify(mark).replace(/--/g, "-\\u002d")} -->`;
}

export function readMark(body) {
  const m = (body ?? "").match(MARK);
  if (!m) return null;
  try {
    return JSON.parse(m[1]);
  } catch {
    return null;
  }
}

/**
 * Qué hay que hacer con los avisos, comparando lo que va mal con los que ya hay.
 *
 * `issues` son los de este repositorio, abiertos y cerrados, el más nuevo primero.
 */
export function plan(problems, issues, now) {
  const known = issues
    .map((issue) => ({ issue, mark: readMark(issue.body) }))
    .filter(({ mark }) => mark !== null);
  const actions = [];

  for (const p of problems) {
    const open = known.find(({ issue, mark }) => mark.key === p.key && issue.state === "open");
    if (open) {
      // Ya está dicho. De lo que se repite se pone al día el texto, y de vez en
      // cuando se vuelve a escribir: un comentario es otro correo.
      if (p.state || p.at <= open.mark.at) continue;
      const again = hoursBetween(open.mark.told, now) >= TELL_AGAIN_HOURS;
      actions.push({
        do: "update",
        number: open.issue.number,
        title: p.title,
        body: withMark(p.body, { key: p.key, at: p.at, told: again ? now : open.mark.told }),
        ...(again ? { comment: `Sigue pasando.\n\n${p.body}` } : {}),
      });
      continue;
    }
    // Si se cerró después de la última vez que pasó, es que ya se miró.
    const closed = known.find(({ issue, mark }) => mark.key === p.key && issue.state !== "open");
    if (!p.state && closed && p.at <= closed.issue.closed_at) continue;
    actions.push({
      do: "open",
      title: p.title,
      body: withMark(p.body, { key: p.key, at: p.at ?? now, told: now, state: p.state }),
    });
  }

  for (const { issue, mark } of known) {
    if (issue.state !== "open" || !mark.state) continue;
    if (problems.some((p) => p.key === mark.key)) continue;
    actions.push({
      do: "close",
      number: issue.number,
      title: issue.title,
      comment: `Ya va bien. Lo he comprobado el ${day(now)} a las ${time(now)}.`,
    });
  }
  return actions;
}
