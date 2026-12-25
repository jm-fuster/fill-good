import "server-only";

import { after } from "next/server";

/*
  Lo común a las rutas que le piden algo a la IA: leer un ticket, montar la semana,
  pensar un plato, escribir unos pasos. Son rutas y no Server Actions porque el
  modelo tarda hasta un minuto y Next pone en COLA las Server Actions de cada
  navegador: mientras trabajaba, el resto de botones de la app se quedaban esperando
  a que acabara.

  Cada una tiene un POST, que lo pide, y un GET en la misma dirección, que dice cómo
  va. Con lo segundo se entera el móvil cuando la conexión se corta a medias
  (`lib/ask-ai.ts`). Sin sesión no se llega a ninguna: no están en `isPublicRoute`.
*/

const HEADERS = {
  "content-type": "application/json",
  "cache-control": "no-store",
};

export function answer(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: HEADERS });
}

/** La negativa a quien no llama desde la propia app, como en `/api/lista`. */
export function refuseForeign(request: Request): Response | null {
  const site = request.headers.get("sec-fetch-site");
  return site && site !== "same-origin" ? answer({ error: "foreign" }, 403) : null;
}

/**
 * Contesta en dos veces: al recibir la petición y al acabar. La primera es un
 * espacio, que a un JSON no le estorba, y es lo que le dice al móvil que aquí se
 * está trabajando aunque la conexión se corte después.
 */
export function answerWhenDone(work: Promise<unknown>): Response {
  // Que se guarde aunque ya no haya nadie esperando la respuesta.
  after(() => work);

  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      controller.enqueue(encoder.encode(" "));
      controller.enqueue(encoder.encode(JSON.stringify(await work)));
      controller.close();
    },
  });
  return new Response(body, { headers: HEADERS });
}
