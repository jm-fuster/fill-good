"use server";

import { cookies } from "next/headers";

import { LOOK_COOKIE, type Look } from "@/lib/look";

/**
 * Cambia el aspecto en este dispositivo (ver `lib/look.ts`).
 *
 * La cookie la escribe el servidor porque a las que pone JavaScript Safari les da una
 * semana de vida, también en la app instalada, y el aspecto se apagaría solo. La
 * respuesta trae ya la pantalla repintada: tocar una cookie en una acción la revalida.
 */
export async function setLookAction(look: Look): Promise<{ error?: string }> {
  const store = await cookies();
  if (look === "nivel") {
    store.set(LOOK_COOKIE, look, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    });
  } else {
    // Se borra en vez de guardar «clásico»: es lo que hay sin ella.
    store.delete(LOOK_COOKIE);
  }
  return {};
}
