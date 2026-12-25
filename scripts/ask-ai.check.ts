/**
 * Lo que hace el móvil cuando le pide algo a la IA y la conexión no aguanta el minuto
 * que tarda: `lib/ask-ai.ts` y `lib/ai-requests.ts`. Lo ejecuta
 * `npm run check:guardas`. La otra mitad, lo que contestan las rutas, está en
 * `slow-ai.check.ts`.
 *
 * El reloj es falso y solo avanza cuando se le dice, así que los minutos pasan al
 * momento y se puede exigir CUÁNDO se rinde: hacerlo antes de tiempo da por perdido un
 * ticket que está leído, y hacerlo tarde deja a alguien sin cobertura mirando un botón
 * que gira. También es falsa la red. Lo que no se cubre es lo que se pinta con ello.
 */
import { createAiRequests } from "@/lib/ai-requests";
import { askAi, waitForAi, type AiLook } from "@/lib/ask-ai";

type Check = (nombre: string, condicion: boolean, extra?: unknown) => void;
type Respuesta = { ok?: boolean; error?: string; working?: boolean };

const HECHO: Respuesta = { ok: true };
const RUTA = "/api/prueba/1";
const NUNCA = Infinity;

/** Un reloj que solo avanza con `pasa`. */
function reloj() {
  const real = {
    setTimeout: globalThis.setTimeout,
    clearTimeout: globalThis.clearTimeout,
    now: Date.now,
    timeout: AbortSignal.timeout,
  };
  let ahora = 1_800_000_000_000;
  let n = 0;
  const pendientes = new Map<number, { cuando: number; hace: () => void }>();
  globalThis.setTimeout = ((hace: () => void, ms = 0) => {
    n += 1;
    pendientes.set(n, { cuando: ahora + ms, hace });
    return n;
  }) as unknown as typeof setTimeout;
  globalThis.clearTimeout = ((id: number) => {
    pendientes.delete(id);
  }) as unknown as typeof clearTimeout;
  Date.now = () => ahora;
  AbortSignal.timeout = (ms) => {
    const corte = new AbortController();
    setTimeout(() => corte.abort(new DOMException("tarde", "TimeoutError")), ms);
    return corte.signal;
  };
  /** Deja acabar lo que no depende del reloj. */
  const asienta = async () => {
    for (let i = 0; i < 5; i += 1) await new Promise((ok) => setImmediate(ok));
  };
  return {
    async pasa(ms: number) {
      const fin = ahora + ms;
      await asienta();
      for (;;) {
        const [primero] = [...pendientes].sort(([, a], [, b]) => a.cuando - b.cuando);
        if (!primero || primero[1].cuando > fin) break;
        const [id, { cuando, hace }] = primero;
        ahora = cuando;
        pendientes.delete(id);
        hace();
        await asienta();
      }
      ahora = fin;
    },
    quita() {
      globalThis.setTimeout = real.setTimeout;
      globalThis.clearTimeout = real.clearTimeout;
      Date.now = real.now;
      AbortSignal.timeout = real.timeout;
    },
  };
}

type Red = {
  /** Lo que pasa con el POST. */
  post?: (signal: AbortSignal) => Promise<Response>;
  /** Lo que se contesta al preguntar cómo va, según los segundos que lleve. */
  mira?: (s: number) => AiLook<Respuesta> | "caida" | "callada";
};

const texto = (t: string) => new TextEncoder().encode(t);

/** Un POST que se queda sin contestar hasta que se cansa quien espera. */
const callado = (signal: AbortSignal) =>
  new Promise<never>((_, no) => {
    signal.addEventListener("abort", () => no(signal.reason));
  });

/** Contesta como `answerWhenDone`: avisa de que le ha llegado y, al rato, lo demás. */
const enDosVeces = (segundos: number, final?: Respuesta) => async (signal: AbortSignal) =>
  new Response(
    new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(texto(" "));
        signal.addEventListener("abort", () => c.error(signal.reason));
        setTimeout(() => {
          if (!final) return c.error(new TypeError("se cortó"));
          c.enqueue(texto(JSON.stringify(final)));
          c.close();
        }, segundos * 1000);
      },
    }),
  );

const sinRed = async () => {
  throw new TypeError("Failed to fetch");
};

/** Monta la red, la pantalla y el reloj; `caso` pide lo que sea y mira qué pasa. */
async function con<T>(
  { post = sinRed, mira = () => ({}) }: Red,
  caso: (m: {
    pasa: (segundos: number) => Promise<void>;
    /** Segundos desde el principio. */
    lleva: () => number;
    posts: () => number;
    /** En qué segundos se ha preguntado cómo va. */
    miradas: number[];
    /** Se vuelve a la app, o se deja en segundo plano. */
    pantalla: (como: "visible" | "hidden") => void;
    /** Cuántos siguen pendientes de si se vuelve. */
    atentos: () => number;
  }) => Promise<T>,
): Promise<T> {
  const g = globalThis as { document?: unknown };
  const antes = { document: g.document, fetch: globalThis.fetch };
  const r = reloj();
  const inicio = Date.now();
  const lleva = () => (Date.now() - inicio) / 1000;
  const oyentes = new Set<() => void>();
  const documento = {
    visibilityState: "visible",
    addEventListener: (_: string, o: () => void) => void oyentes.add(o),
    removeEventListener: (_: string, o: () => void) => void oyentes.delete(o),
  };
  let posts = 0;
  const miradas: number[] = [];
  g.document = documento;
  globalThis.fetch = (async (_ruta: unknown, init: RequestInit) => {
    const signal = init.signal!;
    signal.throwIfAborted();
    if (init.method === "POST") {
      posts += 1;
      return post(signal);
    }
    miradas.push(lleva());
    const visto = mira(lleva());
    if (visto === "caida") return sinRed();
    return visto === "callada" ? callado(signal) : Response.json(visto);
  }) as typeof fetch;
  try {
    return await caso({
      pasa: (s) => r.pasa(s * 1000),
      lleva,
      posts: () => posts,
      miradas,
      pantalla: (como) => {
        documento.visibilityState = como;
        for (const o of [...oyentes]) o();
      },
      atentos: () => oyentes.size,
    });
  } finally {
    r.quita();
    g.document = antes.document;
    globalThis.fetch = antes.fetch;
  }
}

type Fin = { r?: Respuesta; error?: string; en: number };

/** Pide algo y lo sigue hasta que se resuelve: qué, y a los cuántos segundos. */
async function pide(red: Red, { hace }: { hace?: [segundo: number, que: "visible" | "hidden"] } = {}) {
  return con(red, async (m) => {
    let fin: Fin | null = null;
    let llegadas = 0;
    askAi<Respuesta>(RUTA, { patienceMs: 75_000, onReceived: () => (llegadas += 1) }).then(
      (r) => (fin = { r, en: m.lleva() }),
      (error: unknown) => (fin = { error: String(error), en: m.lleva() }),
    );
    for (let s = 0; s < 300 && !fin; s += 1) {
      if (hace?.[0] === s) m.pantalla(hace[1]);
      await m.pasa(1);
    }
    const miradas = [...m.miradas];
    await m.pasa(60);
    return {
      ...((fin ?? { en: NUNCA }) as Fin),
      llegadas,
      miradas,
      posts: m.posts(),
      quieto: m.miradas.length === miradas.length && m.atentos() === 0,
    };
  });
}

export async function checkAskAi(check: Check): Promise<void> {
  console.log("\nPedirle algo a la IA con mala conexión");
  {
    const c = await pide({ post: enDosVeces(20, HECHO) });
    check("si la conexión aguanta, contesta ella y no se pregunta nada", c.r?.ok === true && c.en <= 21 && c.miradas.length === 0, c);
    check("se sabe que le ha llegado, y una sola vez", c.llegadas === 1, c);
    check("al acabar no queda nadie preguntando", c.quieto, c);
  }
  {
    const c = await pide({ post: enDosVeces(5), mira: (s) => (s < 30 ? {} : { done: HECHO }) });
    check("si se corta, se va preguntando hasta que está", c.r?.ok === true && c.en >= 30 && c.en <= 34, c);
    check("sin volver a pedirlo", c.posts === 1, c);
    check("y después no se pregunta más", c.quieto, c);
  }
  {
    const c = await pide({ post: enDosVeces(5) });
    check("si no llega nunca, se rinde cuando el servidor ya habría acabado", !!c.error && c.en >= 70 && c.en <= 80, c);
    check("y cuenta el corte, que es lo que ha pasado", c.error?.includes("se cortó") === true, c);
  }
  {
    const c = await pide({ post: enDosVeces(5), mira: () => ({ working: false }) });
    check("si el servidor dice dos veces que ahí no hay nadie, no se espera más", !!c.error && c.miradas.length === 2 && c.en <= 10, c);
  }
  {
    let n = 0;
    const dice: AiLook<Respuesta>[] = [{ working: false }, { working: true }, { working: false }, { done: HECHO }];
    const c = await pide({ post: enDosVeces(5), mira: () => dice[Math.min(n++, 3)] });
    check("pero una vez suelta puede ser que aún no lo hubiera apuntado", c.r?.ok === true, c);
  }
  {
    const c = await pide({ post: enDosVeces(5), mira: (s) => (s < 120 ? { working: true } : { done: HECHO }) });
    check("mientras diga que sigue en ello no se le mete prisa", c.r?.ok === true && c.en >= 120, c);
  }
  {
    let n = 0;
    const c = await pide({ post: enDosVeces(5), mira: () => (n++ === 0 ? "callada" : { done: HECHO }) });
    check("una pregunta que se queda colgada no bloquea las demás", c.r?.ok === true && c.en >= 13 && c.en <= 20, c);
  }
  {
    const c = await pide({ post: sinRed, mira: () => "caida" });
    check("sin cobertura desde el principio se dice enseguida", !!c.error && c.en < 4 && c.posts === 1, c);
  }
  {
    // Tarda en decirlo: una foto grande con mala cobertura.
    const no = async () => {
      await new Promise<void>((ok) => {
        setTimeout(ok, 6000);
      });
      return new Response(null, { status: 500 });
    };
    const c = await pide({ post: no });
    check("si el servidor dice que no, se dice al momento", !!c.error && c.en <= 7 && c.miradas.length === 1, c);
    const d = await pide({ post: no, mira: () => ({ done: HECHO }) });
    check("salvo que ya estuviera hecho", d.r?.ok === true, d);
  }
  {
    const c = await pide({ post: callado });
    check("si no dice ni que le ha llegado, no se espera el minuto entero", !!c.error && c.en >= 28 && c.en <= 36 && c.llegadas === 0, c);
    const d = await pide({ post: callado, mira: (s) => (s < 60 ? { working: true } : { done: HECHO }) });
    check("y si al preguntar resulta que sí le llegó, se le espera", d.r?.ok === true && d.llegadas === 1, d);
  }
  {
    // Al bloquear el móvil hay conexiones que mueren sin avisar.
    const c = await pide({ post: enDosVeces(NUNCA), mira: () => ({ done: HECHO }) }, { hace: [40, "visible"] });
    check("al volver a la app se pregunta, aunque nadie haya dicho que se cortara", c.r?.ok === true && c.en <= 41, c);
    const e = await pide({ post: enDosVeces(NUNCA) });
    check("y sin irse tampoco se espera para siempre", !!e.error && e.en >= 75 && e.en <= 90, e);
    const d = await pide({ post: enDosVeces(50, HECHO), mira: () => ({}) }, { hace: [10, "hidden"] });
    check("en segundo plano no", d.r?.ok === true && d.miradas.length === 0, d);
  }
  {
    const c = await pide({
      post: enDosVeces(1, { working: true }),
      mira: (s) => (s < 15 ? { working: true } : { done: HECHO }),
    });
    check("si le había llegado dos veces, se espera a la primera", c.r?.ok === true && !c.r.working && c.en >= 15, c);
  }

  /** Vuelve a esperar algo que se pidió antes de recargar. */
  const vuelve = (mira: Red["mira"]) =>
    con({ mira }, async (m) => {
      let fin: Fin | null = null;
      waitForAi<Respuesta>(RUTA).then(
        (r) => (fin = { r, en: m.lleva() }),
        (error: unknown) => (fin = { error: String(error), en: m.lleva() }),
      );
      for (let s = 0; s < 300 && !fin; s += 1) await m.pasa(1);
      return { ...((fin ?? { en: NUNCA }) as Fin), posts: m.posts() };
    });
  {
    const c = await vuelve((s) => (s < 40 ? { working: true } : { done: HECHO }));
    check("tras recargar la página se sigue esperando, sin volver a pedirlo", c.r?.ok === true && c.en >= 40 && c.posts === 0, c);
    const d = await vuelve(() => ({ working: false }));
    check("y si ya no lo está haciendo nadie, se acaba", !!d.error && d.en <= 5, d);
  }

  console.log("\nQué se le está pidiendo a la IA");
  const perdido = (err: unknown): Respuesta => ({ error: String(err) });
  const opciones = { patienceMs: 75_000, lost: perdido };
  await con({ post: enDosVeces(10, HECHO) }, async (m) => {
    const { ask } = createAiRequests<Respuesta>();
    const primera = ask("a", RUTA, opciones);
    const repetida = ask("a", RUTA, opciones);
    const otra = ask("b", RUTA, opciones);
    await m.pasa(11);
    check("lo que ya está pedido no se pide otra vez", (await repetida) === null && (await primera)?.answer.ok === true, m.posts());
    check("lo de al lado sí", (await otra)?.answer.ok === true && m.posts() === 2, m.posts());
    const luego = ask("a", RUTA, opciones);
    await m.pasa(11);
    check("y al acabar se puede volver a pedir", (await luego)?.answer.ok === true, m.posts());
  });
  await con({ post: enDosVeces(10, HECHO) }, async (m) => {
    const { ask } = createAiRequests<Respuesta>();
    const primera = ask("a", RUTA, opciones);
    void ask("b", RUTA, { ...opciones, after: Promise.allSettled([primera]) });
    const repetida = ask("b", RUTA, opciones);
    await m.pasa(5);
    const mientras = m.posts();
    await m.pasa(6);
    check("lo que espera turno no se manda hasta que acaba lo de delante", mientras === 1 && m.posts() === 2, { mientras, luego: m.posts() });
    await m.pasa(20);
    check("aunque ya cuenta como pedido", (await repetida) === null && m.posts() === 2, m.posts());
  });
  await con({ post: sinRed, mira: () => "caida" }, async (m) => {
    const { ask, resume } = createAiRequests<Respuesta>();
    const pedida = ask("a", RUTA, opciones);
    const recargada = resume("a", RUTA, perdido);
    await m.pasa(20);
    const fin = await pedida;
    check("si no se llega a saber nada, se contesta lo que diga quien lo pidió", fin?.answer.error?.includes("Failed to fetch") === true && fin.onScreen === false, fin);
    check("y no se espera dos veces a la misma", (await recargada) === null);
  });
}
