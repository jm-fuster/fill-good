/**
 * El aspecto de la app: «Nivel», o el anterior para quien lo haya vuelto a poner en
 * Ajustes. Solo cambia el dispositivo donde se elige, y solo dentro de la app: la
 * portada y el resto de páginas públicas van siempre en Nivel.
 *
 * Nació para probar Nivel con la despensa de verdad sin cambiarle la app a nadie más,
 * y desde el 25-dic-2026 es el de todos. El anterior se queda un tiempo por si algo
 * falla en un móvil que no se ha probado. Lo que sobra al quitarlo se encuentra siguiendo
 * los usos de `useLook` y `getLook`, que es donde se elige pieza, y los de la variante
 * `nivel:`, donde solo cambia una clase. Los colores están en `nivel.css` y los dibujos,
 * en `assets/nivel`.
 *
 * Va en una cookie y no en `localStorage` porque el servidor tiene que saberlo al
 * pintar: elegido en el navegador, la página llegaría con un aspecto y cambiaría al
 * otro al hidratar.
 */
export type Look = "classic" | "nivel";

/** Dura un año, y se borra al volver a Nivel. */
export const LOOK_COOKIE = "look";

export const parseLook = (value: string | undefined): Look =>
  value === "classic" ? "classic" : "nivel";

/** La jarra, `--n-jar` en `nivel.css`, para donde el CSS no llega. */
export const JAR = "#4a1d63";
