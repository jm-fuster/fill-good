/**
 * Pedirle a la IA los pasos de una receta que no los tiene: la ruta
 * `/api/recetas/[recipeId]/pasos` y lo que guarda (`fillRecipeDetailsAction`). Lo
 * ejecuta `npm run check:guardas`, que es quien sustituye Supabase y Clerk; la base
 * con memoria es la de `list-server.check.ts`, y por Google contesta este archivo,
 * también para `slow-ai.check.ts`.
 *
 * Aquí nadie revisa nada antes de guardarlo, y el modelo tarda hasta 45 segundos. Lo
 * que más se vigila es lo que haya pasado en ese rato: que no se pisen unos pasos
 * escritos a mano, que no se apunten dos veces los mismos ingredientes y que, si
 * algo falla, lo que se enseñe sea lo que hay guardado.
 */
import { GET, POST } from "@/app/api/recetas/[recipeId]/pasos/route";
import type { RecipeStepsState } from "@/features/recipes/actions";
import { normalizeName } from "@/lib/normalize";
import { enMemoria, uuid, type Fila } from "./list-server.check";

type Check = (nombre: string, condicion: boolean, extra?: unknown) => void;

const MERLUZA = uuid(31);
const AJENA = uuid(32);
const PATATAS = uuid(21);
const PASOS = ["Pela las patatas.", "Hornéalo todo 25 minutos."];

/** Lo que contesta el modelo. */
const RECETA = {
  prep_minutes: 40,
  ingredients: [
    { name: "Merluza", quantity: 400, unit: "g" },
    { name: "Patatas", quantity: 500, unit: "g" },
    { name: "Aceite de oliva", quantity: 30, unit: "ml" },
  ],
  steps: PASOS,
};

const receta = (id: string, columnas: Fila = {}): Fila => ({
  id,
  household_id: "h1",
  name: "Merluza al horno",
  normalized_name: normalizeName("Merluza al horno"),
  description: null,
  servings: 2,
  prep_minutes: null,
  meal_types: ["dinner"],
  is_saved: false,
  source: "ai",
  steps: [],
  steps_source: "manual",
  ...columnas,
});

const ingrediente = (n: number, name: string, columnas: Fila = {}): Fila => ({
  id: uuid(n),
  household_id: "h1",
  recipe_id: MERLUZA,
  product_id: null,
  name,
  quantity: null,
  unit: null,
  optional: false,
  position: n,
  ...columnas,
});

/** Una casa con una merluza que inventó la IA: ingredientes sí, pasos no. */
function casa(recetas: Fila[] = [receta(MERLUZA)]) {
  let cuota = 0;
  const base = enMemoria(
    {
      household_members: [
        {
          user_id: "u1",
          role: "owner",
          joined_at: "2026-01-01T00:00:00Z",
          household: { id: "h1", name: "Casa", invite_code: "A", created_at: "2026-01-01T00:00:00Z" },
        },
      ],
      products: [
        { id: PATATAS, household_id: "h1", name: "Patatas", normalized_name: "patatas" },
      ],
      recipes: recetas,
      recipe_ingredients: [
        ingrediente(41, "Merluza"),
        // Con su cantidad y su vínculo puestos por la casa: no se tocan.
        ingrediente(42, "Patatas", { quantity: 2, unit: "ud", product_id: PATATAS }),
      ],
    },
    { record_ai_usage: () => void (cuota += 1) },
  );
  return { ...base, cuota: () => cuota };
}

/**
 * Google contesta `contesta` cuando acabe `mientras`, que recibe lo que se le ha
 * preguntado; un número es un error HTTP. Devuelve las llamadas.
 */
export function google(contesta: unknown, mientras?: (pregunta: string) => unknown) {
  let llamadas = 0;
  globalThis.fetch = (async (a: unknown, b?: RequestInit) => {
    // La cuota que se devuelve cuando Google no ha podido va a la base.
    if (!String(a).includes("googleapis")) return new Response(null, { status: 204 });
    llamadas += 1;
    await mientras?.(String(b?.body ?? ""));
    if (typeof contesta === "number") {
      return Response.json(
        { error: { code: contesta, message: "no", status: "NO" } },
        // Sin esto el SDK espera segundos de verdad entre reintentos.
        { status: contesta, headers: { "retry-after-ms": "1" } },
      );
    }
    return Response.json({
      candidates: [
        {
          content: { role: "model", parts: [{ text: JSON.stringify(contesta) }] },
          finishReason: "STOP",
        },
      ],
      usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1, totalTokenCount: 2 },
    });
  }) as typeof fetch;
  return () => llamadas;
}

/** Lo que hay que poner para llamar a Google, y devolver al acabar. */
export async function conClaveDeGoogle(casos: () => Promise<void>): Promise<void> {
  const fetchReal = globalThis.fetch;
  const claveReal = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  process.env.GOOGLE_GENERATIVE_AI_API_KEY = "clave-de-prueba";
  try {
    await casos();
  } finally {
    globalThis.fetch = fetchReal;
    if (claveReal === undefined) delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    else process.env.GOOGLE_GENERATIVE_AI_API_KEY = claveReal;
  }
}

export const checkWriteSteps = (check: Check) => conClaveDeGoogle(() => casos(check));

async function casos(check: Check): Promise<void> {
  const ruta = (id: string, desde = "same-origin") =>
    POST(
      new Request(`http://app.prueba/api/recetas/${id}/pasos`, {
        method: "POST",
        headers: { "sec-fetch-site": desde },
      }),
      { params: Promise.resolve({ recipeId: id }) },
    );

  /** Lo que contesta el GET: si ya están. */
  const mira = async (id = MERLUZA) => {
    const respuesta = await GET(new Request("http://app.prueba"), {
      params: Promise.resolve({ recipeId: id }),
    });
    return (await respuesta.json()) as { done?: RecipeStepsState };
  };

  async function pide(
    id = MERLUZA,
    {
      contesta = RECETA,
      mientras,
      desde,
    }: { contesta?: unknown; mientras?: () => unknown; desde?: string } = {},
  ) {
    const llamadas = google(contesta, mientras);
    const respuesta = await ruta(id, desde);
    const r = (await respuesta.json()) as RecipeStepsState;
    return { r, llamadas: llamadas(), status: respuesta.status };
  }

  console.log("\nPedirle a la IA los pasos de un plato");
  {
    const { tablas, cuota } = casa();
    const { r } = await pide();
    const [fila] = tablas.recipes;
    const ings = tablas.recipe_ingredients;
    check("los pasos quedan guardados y marcados como de la IA", !r.error && JSON.stringify(fila.steps) === JSON.stringify(PASOS) && fila.steps_source === "ai", { r, fila });
    check("y vuelven con la respuesta, tal como están guardados", JSON.stringify(r.recipe?.steps) === JSON.stringify(PASOS) && r.recipe?.stepsFromAi === true && r.recipe.prepMinutes === 40, r);
    check("a un ingrediente sin cantidad se le pone", ings[0].quantity === 400 && ings[0].unit === "g", ings);
    check("el que ya la tenía se queda como estaba", ings[1].quantity === 2 && ings[1].unit === "ud" && ings[1].product_id === PATATAS, ings);
    check("y lo que faltaba se añade detrás", ings.length === 3 && ings[2].name === "Aceite de oliva" && ings[2].position === 2, ings);
    check("gasta una sola petición de la cuota", cuota() === 1, cuota());
    const { done } = await mira();
    check("y a quien pregunte después se le dan, sin volver a pedirlos", JSON.stringify(done?.recipe?.steps) === JSON.stringify(PASOS) && cuota() === 1, done);
  }
  {
    casa();
    check("a quien pregunta antes de que estén no se le da nada", !(await mira()).done);
    casa([receta(AJENA, { household_id: "h2", steps: PASOS })]);
    check("ni a quien pregunta por la receta de otra casa", !(await mira(AJENA)).done);
  }
  {
    const suyos = ["Como la hace mi madre."];
    const { tablas, cuota } = casa([receta(MERLUZA, { steps: suyos })]);
    const { r, llamadas } = await pide();
    check("si ya tenía pasos no se toca, y se enseñan los suyos", r.already === true && !r.error && JSON.stringify(r.recipe?.steps) === JSON.stringify(suyos) && tablas.recipes[0].steps_source === "manual", r);
    check("sin llamar a la IA ni gastar cuota", llamadas === 0 && cuota() === 0, { llamadas, cuota: cuota() });
  }
  {
    // La otra persona los escribe mientras el modelo piensa.
    const { tablas } = casa();
    const { r } = await pide(MERLUZA, {
      mientras: () => Object.assign(tablas.recipes[0], { steps: ["A la plancha."], steps_source: "manual" }),
    });
    check("lo escrito a mano mientras tanto no se pisa", JSON.stringify(tablas.recipes[0].steps) === '["A la plancha."]' && tablas.recipes[0].steps_source === "manual", tablas.recipes[0]);
    check("ni se le cambian los ingredientes", tablas.recipe_ingredients.length === 2 && tablas.recipe_ingredients[0].quantity === null, tablas.recipe_ingredients);
    check("y se enseña lo suyo", r.already === true && r.recipe?.steps[0] === "A la plancha.", r);
  }
  {
    const { tablas } = casa();
    const [a, b] = await Promise.all([pide(), pide()]);
    const aceites = tablas.recipe_ingredients.filter((i) => i.name === "Aceite de oliva").length;
    check("pedidos a la vez desde dos móviles, no se apunta nada dos veces", aceites === 1 && [a.r, b.r].filter((r) => r.already).length === 1, { a: a.r, b: b.r, aceites });
  }
  {
    const { tablas } = casa();
    const { r } = await pide(MERLUZA, { contesta: { ...RECETA, steps: [] } });
    check("si no los sabe escribir, lo dice y no guarda nada", (r.error ?? "").includes("«Merluza al horno»") && r.recipe?.steps.length === 0 && tablas.recipe_ingredients.length === 2, { r, ings: tablas.recipe_ingredients });
    check("a una del menú no la manda a «Mis recetas», donde no está", !(r.error ?? "").includes("en «Mis recetas»"), r.error);
  }
  {
    casa();
    const { r } = await pide(MERLUZA, { contesta: { prep_minutes: null, ingredients: [], steps: [] } });
    check("si no conoce el plato, no pide cambiarle un nombre que ahí no se cambia", (r.error ?? "").includes("«Merluza al horno»") && (r.error ?? "").includes("a mano") && !(r.error ?? "").includes("nombre"), r.error);
  }
  {
    casa([receta(MERLUZA, { is_saved: true })]);
    const { r } = await pide(MERLUZA, { contesta: { ...RECETA, steps: [] } });
    check("a una del recetario, sí", (r.error ?? "").includes("en «Mis recetas»"), r.error);
  }
  {
    // El móvil se bloquea, o cambia de wifi, con el modelo todavía pensando.
    const { tablas } = casa();
    const guardados = () => (tablas.recipes[0].steps as string[]).length;
    let acaba = () => {};
    const pensando = new Promise<void>((ok) => {
      acaba = ok;
    });
    const tope = setTimeout(acaba, 2000);
    google(RECETA, () => pensando);
    const lector = (await ruta(MERLUZA)).body!.getReader();
    const { value } = await lector.read();
    check("dice que le ha llegado sin esperar al modelo", new TextDecoder().decode(value).trim() === "" && guardados() === 0, { value, guardados: guardados() });
    await lector.cancel();
    acaba();
    clearTimeout(tope);
    for (let i = 0; i < 100 && guardados() === 0; i += 1) {
      await new Promise((ok) => setTimeout(ok, 5));
    }
    check("y si la conexión se corta ahí, los pasos se guardan igual", guardados() === 2, tablas.recipes[0]);
  }
  {
    // Los pasos entran y los ingredientes nuevos no.
    const { averia } = casa();
    averia.tabla = "recipe_ingredients";
    averia.op = "insert";
    const { r } = await pide();
    check("un fallo a medias se cuenta, y los pasos que sí entraron se ven", (r.error ?? "").startsWith("Se guardaron los pasos") && r.recipe?.steps.length === 2, r);
  }
  {
    const { tablas, cuota } = casa([receta(MERLUZA), receta(AJENA, { household_id: "h2" })]);
    const { r, llamadas } = await pide(AJENA);
    check("la receta de otra casa ni se lee ni se escribe", (r.error ?? "").startsWith("No se encontró") && !r.recipe && llamadas === 0 && cuota() === 0 && JSON.stringify(tablas.recipes[1].steps) === "[]", r);
  }
  {
    const { tablas } = casa();
    const { r } = await pide(MERLUZA, { mientras: () => tablas.recipes.splice(0) });
    check("si la borran mientras tanto, se dice", (r.error ?? "").startsWith("No se encontró") && !r.recipe, r);
  }
  {
    const { tablas, cuota } = casa();
    const g = globalThis as { __checkSinPermisoIA?: boolean };
    g.__checkSinPermisoIA = true;
    const { r, llamadas } = await pide();
    check("sin permiso de IA no se manda nada: se pide el permiso", r.needsAiConsent === true && llamadas === 0 && cuota() === 0 && JSON.stringify(tablas.recipes[0].steps) === "[]", r);
    tablas.recipes[0].steps = PASOS;
    const ya = await pide();
    check("y no se pide si los pasos ya estaban", !ya.r.needsAiConsent && ya.r.already === true, ya.r);
    g.__checkSinPermisoIA = undefined;
  }
  {
    const { tablas, cuota } = casa();
    const { status, llamadas } = await pide(MERLUZA, { desde: "cross-site" });
    check("desde otra web no se puede gastar la cuota de nadie", status === 403 && llamadas === 0 && cuota() === 0 && JSON.stringify(tablas.recipes[0].steps) === "[]", status);
  }
}
