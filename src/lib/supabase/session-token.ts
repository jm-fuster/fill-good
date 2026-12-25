import "server-only";

import { auth, clerkClient } from "@clerk/nextjs/server";

/** La base admite uno caducado hasta 30 s después. Se cambia antes de apurarlos. */
const STILL_GOOD_MS = 10_000;
/** Uno nuevo dura un minuto. */
const REUSE_MS = 50_000;

const renewed = new Map<string, { token: Promise<string | null>; until: number }>();

/**
 * El token con el que se entra en la base: el de la sesión de Clerk.
 *
 * Dura un minuto y es el que trajo la petición, porque en el servidor `getToken()` no
 * lo renueva. A casi todo le sobra, pero la IA puede tardar eso mismo en leer un
 * ticket o en montar la semana, y lo que se guardaba al acabar iba con uno caducado:
 * la base lo rechazaba y el trabajo se perdía cuando ya estaba hecho. Entonces, y
 * solo entonces, se le pide otro a Clerk.
 */
export async function sessionToken(): Promise<string | null> {
  const { getToken, sessionClaims, sessionId } = await auth();
  const expiresAt = sessionClaims?.exp ? sessionClaims.exp * 1000 : Infinity;
  const now = Date.now();
  if (!sessionId || now < expiresAt + STILL_GOOD_MS) return getToken();

  let current = renewed.get(sessionId);
  if (!current || current.until < now) {
    for (const [id, { until }] of renewed) if (until < now) renewed.delete(id);
    current = { token: renew(sessionId), until: now + REUSE_MS };
    renewed.set(sessionId, current);
  }
  return (await current.token) ?? getToken();
}

async function renew(sessionId: string): Promise<string | null> {
  try {
    const { sessions } = await clerkClient();
    return (await sessions.getToken(sessionId)).jwt;
  } catch (err) {
    console.warn("[Fill Good] No se pudo renovar la sesión a medias:", err);
    renewed.delete(sessionId);
    return null;
  }
}
