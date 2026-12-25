"use client";

import { getToken } from "@clerk/nextjs";

/** Cuánto se espera a Clerk para renovar una sesión caducada. */
const RENEW_TIMEOUT_MS = 6_000;

/**
 * La cookie de sesión dura un minuto y la renueva Clerk mientras la app está a
 * la vista. Al volver del bolsillo suele estar caducada, y entonces el servidor
 * contesta como si no hubiera nadie: se renueva y se repite, en vez de renovarla
 * antes de cada toque (que sin cobertura es esperar quince segundos).
 */
async function renewSession(): Promise<boolean> {
  const timeout = new Promise<null>((resolve) => {
    setTimeout(() => resolve(null), RENEW_TIMEOUT_MS);
  });
  try {
    const token = getToken({ skipCache: true });
    // Si gana la espera, que un fallo posterior no quede sin recoger.
    token.catch(() => {});
    return (await Promise.race([token, timeout])) !== null;
  } catch {
    return false;
  }
}

/**
 * Un `fetch` a una ruta de la propia app que pide sesión. Devuelve null si no la
 * hay y no se ha podido renovar.
 */
export async function fetchWithSession(
  path: string,
  init: RequestInit,
): Promise<Response | null> {
  const send = async () => {
    const response = await fetch(path, {
      cache: "no-store",
      credentials: "same-origin",
      // Sin sesión, el proxy manda a la página de entrar. Seguir esa redirección
      // traería su HTML con un 200.
      redirect: "manual",
      ...init,
    });
    const signedOut =
      response.type === "opaqueredirect" || response.status === 401;
    return signedOut ? null : response;
  };
  const first = await send();
  if (first) return first;
  return (await renewSession()) ? send() : null;
}
