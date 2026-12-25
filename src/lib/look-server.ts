import "server-only";

import type { Viewport } from "next";
import { cookies } from "next/headers";

import { LOOK_COOKIE, parseLook, type Look } from "@/lib/look";

/** El aspecto elegido en este dispositivo. */
export async function getLook(): Promise<Look> {
  return parseLook((await cookies()).get(LOOK_COOKIE)?.value);
}

/** Los mismos colores que `--background` y `--n-jar` en `nivel.css`. */
const GROUND = [
  { media: "(prefers-color-scheme: light)", color: "#f7f0fa" },
  { media: "(prefers-color-scheme: dark)", color: "#1a0b23" },
];
const JAR = "#4a1d63";

/**
 * El color de la barra del sistema en Nivel. Donde la pantalla empieza por la jarra
 * es el suyo, para que se junten; vacío con el aspecto de siempre, y entonces manda
 * el del layout raíz.
 */
export async function lookViewport({
  jar = false,
}: { jar?: boolean } = {}): Promise<Viewport> {
  if ((await getLook()) !== "nivel") return {};
  return { themeColor: jar ? JAR : GROUND };
}
