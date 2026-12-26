import "server-only";

import type { Viewport } from "next";
import { cookies } from "next/headers";

import { JAR, LOOK_COOKIE, parseLook, type Look } from "@/lib/look";

/** El aspecto elegido en este dispositivo. */
export async function getLook(): Promise<Look> {
  return parseLook((await cookies()).get(LOOK_COOKIE)?.value);
}

/** El fondo del aspecto anterior: `--background` en `globals.css`. */
const CLASSIC = [
  { media: "(prefers-color-scheme: light)", color: "#f7faf8" },
  { media: "(prefers-color-scheme: dark)", color: "#151e19" },
];

/**
 * El color de la barra del sistema. Donde la pantalla empieza por la jarra es el
 * suyo, para que se junten; si no, vale el del layout raíz.
 */
export async function lookViewport({
  jar = false,
}: { jar?: boolean } = {}): Promise<Viewport> {
  if ((await getLook()) === "classic") return { themeColor: CLASSIC };
  return jar ? { themeColor: JAR } : {};
}
