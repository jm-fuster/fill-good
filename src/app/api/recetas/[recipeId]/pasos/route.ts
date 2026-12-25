import { after } from "next/server";

import { fillRecipeDetailsAction } from "@/features/recipes/actions";

/*
  Pedirle a la IA los pasos de una receta que no los tiene. Es una ruta y no una
  Server Action porque el modelo tarda hasta 45 s y Next pone en COLA las Server
  Actions de cada navegador: mientras escribía, el resto de botones de la app
  («Apuntar lo que falta», «Cocinado») se quedaban esperando a que acabara.

  Contesta en dos veces: al recibir la petición y al acabar. La primera es un
  espacio, que a un JSON no le estorba, y es lo que le dice al móvil que aquí se
  está escribiendo aunque la conexión se corte después (`requestSteps`).

  Sin sesión no se llega aquí: la ruta no está en `isPublicRoute`.
*/
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** Los 45 s del modelo, y las lecturas y escrituras de alrededor. */
export const maxDuration = 60;

const HEADERS = {
  "content-type": "application/json",
  "cache-control": "no-store",
};

export async function POST(
  request: Request,
  { params }: { params: Promise<{ recipeId: string }> },
): Promise<Response> {
  // Solo desde la propia app, como en `/api/lista`.
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") {
    return Response.json({ error: "foreign" }, { status: 403, headers: HEADERS });
  }

  const { recipeId } = await params;
  const written = fillRecipeDetailsAction(recipeId);
  // Que se guarde aunque ya no haya nadie esperando la respuesta.
  after(() => written);

  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      controller.enqueue(encoder.encode(" "));
      controller.enqueue(encoder.encode(JSON.stringify(await written)));
      controller.close();
    },
  });
  return new Response(body, { headers: HEADERS });
}
