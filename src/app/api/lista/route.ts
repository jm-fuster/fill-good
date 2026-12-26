import type { NextRequest } from "next/server";

import { syncList } from "@/features/shopping-list/sync-server";
import { logFailure } from "@/lib/failure-log";

/*
  Por aquí guarda y relee la lista de la compra cada móvil
  (`features/shopping-list/sync-client.ts`). Es una ruta y no una Server Action
  porque tiene que funcionar con mala cobertura, y ahí una Server Action falla de
  tres formas: Next las pone en COLA, así que una que no contesta retiene a todas
  las demás; no se les puede poner un límite de tiempo; y su id cambia con cada
  despliegue, así que lo apuntado antes de uno no se podría enviar después.

  Qué se guarda y qué se contesta está en `sync-server.ts`. Sin sesión no se llega
  aquí: la ruta no está en `isPublicRoute` y el proxy manda a entrar.
*/
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Cincuenta cambios con el nombre más largo ocupan menos de la mitad. */
const MAX_BODY_BYTES = 64 * 1024;

const answer = (status: number, body: unknown) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });

export async function POST(request: NextRequest): Promise<Response> {
  // Solo desde la propia app, como en `/api/usage`.
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return answer(403, { error: "foreign" });

  const declared = Number(request.headers.get("content-length") ?? "0");
  const text = declared > MAX_BODY_BYTES ? "" : await request.text();
  let payload: unknown;
  try {
    payload = text.length > MAX_BODY_BYTES ? null : JSON.parse(text);
  } catch {
    payload = null;
  }

  try {
    const { status, body } = await syncList(payload);
    return answer(status, body);
  } catch (err) {
    // El móvil lo cuenta como «no se ha podido llegar» y lo reintenta.
    logFailure("No se pudo sincronizar la lista", err);
    return answer(500, { error: "failed" });
  }
}
