import "server-only";

import { cache } from "react";

import { clerkApiOrigin } from "./clerk-api";

/** Los modos de registro de Clerk en los que alguien nuevo no puede crear cuenta. */
const CLOSED = ["restricted", "waitlist"];

/**
 * El modo de registro que hay puesto en el panel de Clerk, o null si no se sabe.
 *
 * Clerk no da una función para esto. El dato sale de la petición pública con la que
 * arranca su propio cliente en cada carga, y se guarda cinco minutos para no hacer
 * esperar a quien entra.
 */
export const signUpMode = cache(async (): Promise<string | null> => {
  const origin = clerkApiOrigin();
  if (!origin) return null;
  try {
    const response = await fetch(`${origin}/v1/environment`, {
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(2_000),
    });
    const env: { user_settings?: { sign_up?: { mode?: string } } } =
      await response.json();
    const mode = env.user_settings?.sign_up?.mode;
    if (!mode) throw new Error(`sin modo de registro (HTTP ${response.status})`);
    return mode;
  } catch (error) {
    console.warn("[registro] Clerk no dice si está abierto:", error);
    return null;
  }
});

/**
 * ¿Puede crearse una cuenta alguien nuevo? Lo decide el panel de Clerk y no el código,
 * así que hay que preguntárselo antes de ofrecer una: estuvo meses cerrado con la
 * portada invitando a crearla. Al abrirlo allí, los botones vuelven solos.
 *
 * Si Clerk no contesta, o contesta algo que no se entiende, se da por ABIERTO. Al
 * revés, el fallo no lo vería nadie: una portada sin «Crear cuenta» es igual con el
 * registro cerrado que con esto roto, y rota dejaría fuera a todo el mundo. Un botón de
 * más, en cambio, lleva a una página de Clerk que ya dice que está cerrado
 * (`clerk-config.ts`).
 */
export const isSignUpOpen = async (): Promise<boolean> =>
  !CLOSED.includes((await signUpMode()) ?? "");

/** Con el registro cerrado, ¿se puede al menos dejar el correo (`/lista-de-espera`)? */
export const hasWaitlist = async (): Promise<boolean> =>
  (await signUpMode()) === "waitlist";
