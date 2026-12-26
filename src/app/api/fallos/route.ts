import type { NextRequest } from "next/server";
import { z } from "zod";

import { reportKnownFailure } from "@/lib/failure-log";
import { screenFailure } from "@/lib/failure-shape";

/*
  Una pantalla que se ha roto en el móvil de alguien (`report-screen-failure.ts`).

  La ruta no está en `isPublicRoute`: sin sesión, el proxy la corta antes. Aun así,
  lo que llega lo escribe un navegador, o quien quiera hacerse pasar por uno, y
  acaba en un correo: por eso el sitio y el tipo salen de listas cerradas
  (`screenFailure`) y solo la frase es libre, ya tapada. Siempre responde 204.
*/
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 2 * 1024;
const done = () => new Response(null, { status: 204 });

const bodySchema = z.object({
  name: z.string().max(60),
  message: z.string().max(500),
  path: z.string().max(200),
});

export async function POST(request: NextRequest): Promise<Response> {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return done();
  if (Number(request.headers.get("content-length") ?? "0") > MAX_BODY_BYTES) {
    return done();
  }
  const text = await request.text().catch(() => "");
  if (!text || text.length > MAX_BODY_BYTES) return done();

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return done();
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return done();

  const { place, kind, detail } = screenFailure(parsed.data);
  reportKnownFailure(place, kind, detail);
  return done();
}
